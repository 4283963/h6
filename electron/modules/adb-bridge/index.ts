import { EventEmitter } from 'events';
import { Device, TermuxSession, LogcatStream, PushScriptOptions } from './types';
import { StreamHandler } from './StreamHandler';
import { AsyncCommandExecutor } from './AsyncCommandExecutor';
import { DeviceHealthMonitor } from './DeviceHealthMonitor';
import { FileTransferManager } from './FileTransferManager';
import { LSPosedManager, HookLogEntry, HookModuleConfig, BroadcastResult } from '../lsposed-manager';

export class AdbBridge extends EventEmitter {
  private devices: Map<string, Device> = new Map();
  private termuxSessions: Map<string, TermuxSession> = new Map();
  private logcatStreams: Map<string, LogcatStream> = new Map();
  
  private adbPath: string = 'adb';
  private commandExecutor: AsyncCommandExecutor;
  private healthMonitor: DeviceHealthMonitor;
  private fileTransferManager: FileTransferManager;
  private lsposedManager: LSPosedManager;
  
  private devicePollingInterval: NodeJS.Timeout | null = null;
  private readonly POLL_INTERVAL = 3000;
  private readonly MAX_ERRORS_BEFORE_CLEANUP = 10;

  constructor(adbPath: string = 'adb') {
    super();
    this.adbPath = adbPath;
    
    this.commandExecutor = new AsyncCommandExecutor(adbPath);
    this.healthMonitor = new DeviceHealthMonitor(this.commandExecutor);
    this.fileTransferManager = new FileTransferManager(adbPath);
    this.lsposedManager = new LSPosedManager(this, this.fileTransferManager);
    
    this.setupHealthMonitorListeners();
    this.setupLSPosedListeners();
    this.initialize();
  }

  private setupHealthMonitorListeners(): void {
    this.healthMonitor.on('deviceDisconnected', (device: Device) => {
      this.handleDeviceDisconnection(device.id);
    });

    this.healthMonitor.on('cleanupResources', (deviceId: string) => {
      this.cleanupDeviceResources(deviceId);
    });
  }

  private setupLSPosedListeners(): void {
    this.lsposedManager.on('configWritten', (deviceId: string, config: HookModuleConfig) => {
      this.emit('lsposedConfigWritten', deviceId, config);
    });

    this.lsposedManager.on('configDeleted', (deviceId: string, packageName: string) => {
      this.emit('lsposedConfigDeleted', deviceId, packageName);
    });
  }

  private initialize(): void {
    this.startDevicePolling();
    this.healthMonitor.start();
  }

  private startDevicePolling(): void {
    this.devicePollingInterval = setInterval(async () => {
      await this.refreshDeviceList();
    }, this.POLL_INTERVAL);
    
    this.refreshDeviceList();
  }

  private async refreshDeviceList(): Promise<void> {
    try {
      const devices = await this.listConnectedDevices();
      const currentDeviceIds = new Set(devices.map(d => d.id));
      
      for (const device of devices) {
        if (!this.devices.has(device.id)) {
          const fullDevice = await this.fetchDeviceInfo(device.id);
          this.devices.set(device.id, fullDevice);
          this.healthMonitor.registerDevice(fullDevice);
          this.emit('deviceConnected', fullDevice);
        } else {
          this.healthMonitor.markDeviceSeen(device.id);
        }
      }
      
      for (const deviceId of this.devices.keys()) {
        if (!currentDeviceIds.has(deviceId)) {
          this.handleDeviceDisconnection(deviceId);
        }
      }
    } catch (error) {
      console.error('[AdbBridge] Failed to refresh device list:', (error as Error).message);
    }
  }

  private async listConnectedDevices(): Promise<Array<{ id: string; isWireless: boolean }>> {
    try {
      const result = await this.commandExecutor.execute(
        'localhost',
        'devices -l',
        { timeout: 5000 }
      );
      
      const devices: Array<{ id: string; isWireless: boolean }> = [];
      const lines = result.stdout.split('\n').slice(1);
      
      for (const line of lines) {
        const match = line.trim().match(/^(\S+)\s+device/);
        if (match) {
          const id = match[1];
          devices.push({
            id,
            isWireless: id.includes(':'),
          });
        }
      }
      
      return devices;
    } catch (error) {
      console.error('[AdbBridge] Failed to list devices:', (error as Error).message);
      return [];
    }
  }

  private async fetchDeviceInfo(deviceId: string): Promise<Device> {
    const isWireless = deviceId.includes(':');
    let host: string | undefined;
    let port: number | undefined;
    
    if (isWireless) {
      const [h, p] = deviceId.split(':');
      host = h;
      port = parseInt(p, 10);
    }

    const [model, androidVersion, isRooted, hasTermux, hasLSPosed] = await Promise.all([
      this.getDeviceProperty(deviceId, 'ro.product.model'),
      this.getDeviceProperty(deviceId, 'ro.build.version.release'),
      this.checkRoot(deviceId),
      this.checkTermuxInstalled(deviceId),
      this.checkLSPosedInstalled(deviceId),
    ]);

    return {
      id: deviceId,
      name: model || deviceId,
      model: model || 'Unknown',
      androidVersion: androidVersion || 'Unknown',
      isRooted,
      hasTermux,
      hasLSPosed,
      isWireless,
      host,
      port,
      lastSeen: Date.now(),
      health: 'healthy',
    };
  }

  private async getDeviceProperty(deviceId: string, prop: string): Promise<string> {
    try {
      const result = await this.commandExecutor.execute(
        deviceId,
        `getprop ${prop}`,
        { timeout: 3000 }
      );
      return result.stdout.trim();
    } catch {
      return '';
    }
  }

  private async checkRoot(deviceId: string): Promise<boolean> {
    try {
      const result = await this.commandExecutor.execute(
        deviceId,
        `su -c 'id'`,
        { timeout: 3000, needsRoot: false }
      );
      return result.stdout.includes('uid=0');
    } catch {
      return false;
    }
  }

  async checkTermuxInstalled(deviceId: string): Promise<boolean> {
    try {
      const result = await this.commandExecutor.execute(
        deviceId,
        `pm list packages | grep com.termux`,
        { timeout: 3000 }
      );
      return result.stdout.includes('com.termux');
    } catch {
      return false;
    }
  }

  async checkLSPosedInstalled(deviceId: string): Promise<boolean> {
    try {
      const result = await this.commandExecutor.execute(
        deviceId,
        `pm list packages | grep org.lsposed.manager`,
        { timeout: 3000 }
      );
      return result.stdout.includes('org.lsposed.manager');
    } catch {
      return false;
    }
  }

  async executeCommand(deviceId: string, command: string, options: any = {}): Promise<{ stdout: string; stderr: string }> {
    this.ensureDeviceHealthy(deviceId);
    
    const result = await this.commandExecutor.execute(deviceId, command, {
      timeout: options.timeout || 10000,
      needsRoot: options.needsRoot || false,
      onOutput: options.onOutput,
      onError: options.onError,
    });
    
    return { stdout: result.stdout, stderr: result.stderr };
  }

  async executeRootCommand(deviceId: string, command: string, options: any = {}): Promise<{ stdout: string; stderr: string }> {
    return this.executeCommand(deviceId, command, { ...options, needsRoot: true });
  }

  async listDevices(): Promise<Device[]> {
    return Array.from(this.devices.values());
  }

  async connectWireless(host: string, port: number): Promise<boolean> {
    try {
      const result = await this.commandExecutor.execute(
        'localhost',
        `connect ${host}:${port}`,
        { timeout: 10000 }
      );
      return result.stdout.includes('connected');
    } catch (error) {
      console.error('[AdbBridge] Failed to connect wireless:', error);
      return false;
    }
  }

  async disconnectDevice(deviceId: string): Promise<boolean> {
    try {
      if (deviceId.includes(':')) {
        await this.commandExecutor.execute(
          'localhost',
          `disconnect ${deviceId}`,
          { timeout: 5000 }
        );
      }
      this.handleDeviceDisconnection(deviceId);
      return true;
    } catch (error) {
      console.error('[AdbBridge] Failed to disconnect device:', error);
      return false;
    }
  }

  private handleDeviceDisconnection(deviceId: string): void {
    console.log(`[AdbBridge] Handling disconnection for device: ${deviceId}`);
    
    this.cleanupDeviceResources(deviceId);
    
    const device = this.devices.get(deviceId);
    if (device) {
      this.devices.delete(deviceId);
      this.healthMonitor.unregisterDevice(deviceId);
      this.emit('deviceDisconnected', deviceId);
    }
  }

  private cleanupDeviceResources(deviceId: string): void {
    console.log(`[AdbBridge] Cleaning up resources for device: ${deviceId}`);
    
    this.stopLogcat(deviceId);
    this.closeAllTermuxSessionsForDevice(deviceId);
    this.commandExecutor.cancelAllForDevice(deviceId);
    this.fileTransferManager.cancelAllForDevice(deviceId);
  }

  private closeAllTermuxSessionsForDevice(deviceId: string): void {
    for (const [sessionId, session] of this.termuxSessions.entries()) {
      if (session.deviceId === deviceId) {
        this.safeCloseTermuxSession(sessionId);
      }
    }
  }

  async startLogcat(deviceId: string, filters: string[] = []): Promise<void> {
    this.ensureDeviceHealthy(deviceId);
    
    if (this.logcatStreams.has(deviceId)) {
      return;
    }

    const args = ['-s', deviceId, 'logcat', '-v', 'time', ...filters];
    const process = this.commandExecutor.spawnRaw(args);

    const stream: LogcatStream = {
      deviceId,
      process,
      isActive: true,
      filters,
      lineBuffer: '',
      retryCount: 0,
    };

    StreamHandler.handleProcessErrors(process, (error) => {
      console.error(`[AdbBridge] Logcat error for ${deviceId}:`, error.message);
      
      if (StreamHandler.isRecoverableError(error)) {
        this.handleLogcatError(deviceId, stream);
      } else {
        this.stopLogcat(deviceId);
      }
    }, `logcat-${deviceId}`);

    process.stdout?.on('data', (data: Buffer) => {
      const { lines, remaining } = StreamHandler.bufferToLines(
        stream.lineBuffer,
        data.toString('utf8')
      );
      
      stream.lineBuffer = remaining;
      
      for (const line of lines) {
        if (line.trim()) {
          this.emit('logcatOutput', deviceId, line);
          
          const hookEntry = this.lsposedManager.parseXposedLogLine(line);
          if (hookEntry) {
            this.emit('hookLogEntry', deviceId, hookEntry);
          }
        }
      }
    });

    process.stderr?.on('data', (data: Buffer) => {
      console.warn(`[AdbBridge] Logcat stderr for ${deviceId}:`, data.toString().trim());
    });

    process.on('close', (code) => {
      console.log(`[AdbBridge] Logcat process exited with code ${code} for ${deviceId}`);
      if (stream.isActive && stream.retryCount < 3) {
        stream.retryCount++;
        console.log(`[AdbBridge] Restarting logcat for ${deviceId} (attempt ${stream.retryCount})`);
        setTimeout(() => {
          if (this.healthMonitor.isDeviceHealthy(deviceId)) {
            this.stopLogcat(deviceId);
            this.startLogcat(deviceId, filters);
          }
        }, 1000);
      } else {
        this.logcatStreams.delete(deviceId);
      }
    });

    this.logcatStreams.set(deviceId, stream);
  }

  private handleLogcatError(deviceId: string, stream: LogcatStream): void {
    if (stream.retryCount < 3) {
      stream.retryCount++;
      setTimeout(() => {
        if (this.healthMonitor.isDeviceHealthy(deviceId)) {
          this.stopLogcat(deviceId);
          this.startLogcat(deviceId, stream.filters);
        }
      }, 2000);
    } else {
      this.stopLogcat(deviceId);
    }
  }

  async stopLogcat(deviceId: string): Promise<void> {
    const stream = this.logcatStreams.get(deviceId);
    if (stream) {
      stream.isActive = false;
      StreamHandler.safeKill(stream.process);
      StreamHandler.safeDestroy(stream.process?.stdout);
      StreamHandler.safeDestroy(stream.process?.stderr);
      StreamHandler.safeDestroy(stream.process?.stdin);
      this.logcatStreams.delete(deviceId);
    }
  }

  async createTermuxSession(deviceId: string): Promise<TermuxSession> {
    this.ensureDeviceHealthy(deviceId);
    
    const sessionId = `termux-${deviceId}-${Date.now()}`;
    
    const process = this.commandExecutor.spawnInteractive(
      deviceId,
      '/data/data/com.termux/files/usr/bin/bash',
      { needsRoot: true, args: ['-l'] }
    );

    const session: TermuxSession = {
      sessionId,
      deviceId,
      process,
      isActive: true,
      createdAt: new Date(),
      lastActivity: Date.now(),
      errorCount: 0,
    };

    StreamHandler.handleProcessErrors(process, (error) => {
      console.error(`[AdbBridge] Termux session error ${sessionId}:`, error.message);
      
      session.errorCount++;
      
      if (session.errorCount >= this.MAX_ERRORS_BEFORE_CLEANUP) {
        console.error(`[AdbBridge] Too many errors for session ${sessionId}, closing`);
        this.safeCloseTermuxSession(sessionId);
      } else if (StreamHandler.isRecoverableError(error)) {
        this.emit('termuxOutput', sessionId, `\r\n\x1b[33m[Connection interrupted, attempting to recover...]\x1b[0m\r\n`);
      }
    }, `termux-${sessionId}`);

    process.stdout?.on('data', (data: Buffer) => {
      session.lastActivity = Date.now();
      this.emit('termuxOutput', sessionId, data.toString('utf8'));
    });

    process.stderr?.on('data', (data: Buffer) => {
      session.lastActivity = Date.now();
      this.emit('termuxOutput', sessionId, data.toString('utf8'));
    });

    process.on('close', (code) => {
      console.log(`[AdbBridge] Termux session ${sessionId} closed with code ${code}`);
      session.isActive = false;
      this.emit('termuxSessionClosed', sessionId);
      this.termuxSessions.delete(sessionId);
    });

    this.termuxSessions.set(sessionId, session);
    
    return {
      sessionId: session.sessionId,
      deviceId: session.deviceId,
      isActive: session.isActive,
      createdAt: session.createdAt,
      lastActivity: session.lastActivity,
      errorCount: session.errorCount,
      process: null as any,
    };
  }

  async closeTermuxSession(sessionId: string): Promise<void> {
    this.safeCloseTermuxSession(sessionId);
  }

  private safeCloseTermuxSession(sessionId: string): void {
    const session = this.termuxSessions.get(sessionId);
    if (!session) return;

    try {
      session.isActive = false;
      
      if (session.process && !session.process.killed) {
        StreamHandler.safeWrite(session.process.stdin, 'exit\n');
        
        setTimeout(() => {
          StreamHandler.safeKill(session.process, 'SIGTERM');
          setTimeout(() => {
            if (!session.process.killed) {
              StreamHandler.safeKill(session.process, 'SIGKILL');
            }
          }, 500);
        }, 500);
      }
      
      StreamHandler.safeDestroy(session.process?.stdout);
      StreamHandler.safeDestroy(session.process?.stderr);
      StreamHandler.safeDestroy(session.process?.stdin);
      
    } catch (error) {
      console.error(`[AdbBridge] Error closing termux session ${sessionId}:`, error);
    }
    
    this.termuxSessions.delete(sessionId);
  }

  async sendToTermux(sessionId: string, data: string): Promise<void> {
    const session = this.termuxSessions.get(sessionId);
    if (!session) {
      throw new Error(`Termux session not found: ${sessionId}`);
    }
    
    if (!session.isActive || !session.process || session.process.killed) {
      throw new Error('Termux session is not active');
    }

    const success = StreamHandler.safeWrite(session.process.stdin, data);
    if (!success) {
      session.errorCount++;
      throw new Error('Failed to write to termux session');
    }
    
    session.lastActivity = Date.now();
  }

  async pushScript(deviceId: string, localFilePath: string, options: PushScriptOptions = {}): Promise<string> {
    this.ensureDeviceHealthy(deviceId);
    
    const result = await this.fileTransferManager.pushFile(
      deviceId,
      localFilePath,
      {
        ...options,
        chmod: options.chmod || 0o755,
      }
    );
    
    if (!result.success) {
      throw result.error || new Error('File transfer failed');
    }
    
    return result.remotePath;
  }

  async executeScript(deviceId: string, remotePath: string): Promise<void> {
    this.ensureDeviceHealthy(deviceId);
    
    await this.executeRootCommand(deviceId, `sh ${remotePath}`, {
      timeout: 300000,
    });
  }

  async writeLSPosedConfig(deviceId: string, config: HookModuleConfig): Promise<boolean> {
    this.ensureDeviceHealthy(deviceId);
    return this.lsposedManager.writeModuleConfig(deviceId, config);
  }

  async readLSPosedConfig(deviceId: string, packageName: string): Promise<HookModuleConfig | null> {
    this.ensureDeviceHealthy(deviceId);
    return this.lsposedManager.readModuleConfig(deviceId, packageName);
  }

  async sendLSPosedBroadcast(
    deviceId: string,
    targetPackage: string,
    action: string,
    extras?: Record<string, string>
  ): Promise<BroadcastResult> {
    this.ensureDeviceHealthy(deviceId);
    return this.lsposedManager.sendBroadcast(deviceId, targetPackage, action, extras);
  }

  async restartApp(deviceId: string, packageName: string): Promise<boolean> {
    this.ensureDeviceHealthy(deviceId);
    return this.lsposedManager.restartApp(deviceId, packageName);
  }

  async applyModuleAndRestart(
    deviceId: string,
    config: HookModuleConfig,
    targetApp: string
  ): Promise<{ configWritten: boolean; broadcastSent: boolean; appRestarted: boolean }> {
    this.ensureDeviceHealthy(deviceId);
    return this.lsposedManager.applyModuleAndRestart(deviceId, config, targetApp);
  }

  private ensureDeviceHealthy(deviceId: string): void {
    if (!this.healthMonitor.isDeviceHealthy(deviceId)) {
      throw new Error(`Device ${deviceId} is not healthy or disconnected`);
    }
  }

  getDeviceHealth(deviceId: string): string | undefined {
    return this.healthMonitor.getDeviceHealth(deviceId);
  }

  getActiveTermuxSessions(): TermuxSession[] {
    return Array.from(this.termuxSessions.values()).map(s => ({
      ...s,
      process: null as any,
    }));
  }

  getActiveLogcatStreams(): string[] {
    return Array.from(this.logcatStreams.keys());
  }

  getLSPosedManager(): LSPosedManager {
    return this.lsposedManager;
  }

  dispose(): void {
    console.log('[AdbBridge] Disposing...');
    
    if (this.devicePollingInterval) {
      clearInterval(this.devicePollingInterval);
    }

    for (const deviceId of this.logcatStreams.keys()) {
      this.stopLogcat(deviceId);
    }

    for (const sessionId of this.termuxSessions.keys()) {
      this.safeCloseTermuxSession(sessionId);
    }

    this.healthMonitor.dispose();
    this.commandExecutor.dispose();
    this.fileTransferManager.dispose();
    this.lsposedManager.dispose();
    
    this.devices.clear();
    this.termuxSessions.clear();
    this.logcatStreams.clear();
    
    this.removeAllListeners();
    
    console.log('[AdbBridge] Disposed');
  }
}
