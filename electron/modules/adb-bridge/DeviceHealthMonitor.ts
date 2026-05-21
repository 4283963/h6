import { EventEmitter } from 'events';
import { Device, DeviceHealth } from './types';
import { AsyncCommandExecutor } from './AsyncCommandExecutor';

export class DeviceHealthMonitor extends EventEmitter {
  private devices: Map<string, Device> = new Map();
  private commandExecutor: AsyncCommandExecutor;
  private healthCheckInterval: NodeJS.Timeout | null = null;
  private consecutiveFailures: Map<string, number> = new Map();
  private readonly MAX_FAILURES = 3;
  private readonly HEALTH_CHECK_INTERVAL = 5000;

  constructor(commandExecutor: AsyncCommandExecutor) {
    super();
    this.commandExecutor = commandExecutor;
  }

  start(): void {
    if (this.healthCheckInterval) return;
    
    this.healthCheckInterval = setInterval(() => {
      this.performHealthChecks();
    }, this.HEALTH_CHECK_INTERVAL);
    
    console.log('[DeviceHealthMonitor] Started');
  }

  stop(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
    }
    console.log('[DeviceHealthMonitor] Stopped');
  }

  registerDevice(device: Device): void {
    this.devices.set(device.id, {
      ...device,
      health: 'healthy',
      lastSeen: Date.now(),
    });
    this.consecutiveFailures.set(device.id, 0);
  }

  unregisterDevice(deviceId: string): void {
    this.devices.delete(deviceId);
    this.consecutiveFailures.delete(deviceId);
  }

  updateDevice(deviceId: string, updates: Partial<Device>): void {
    const device = this.devices.get(deviceId);
    if (device) {
      this.devices.set(deviceId, { ...device, ...updates, lastSeen: Date.now() });
    }
  }

  getDevice(deviceId: string): Device | undefined {
    return this.devices.get(deviceId);
  }

  getAllDevices(): Device[] {
    return Array.from(this.devices.values());
  }

  markDeviceSeen(deviceId: string): void {
    const device = this.devices.get(deviceId);
    if (device) {
      device.lastSeen = Date.now();
      device.health = 'healthy';
      this.consecutiveFailures.set(deviceId, 0);
    }
  }

  private async performHealthChecks(): Promise<void> {
    const devices = Array.from(this.devices.values());
    
    for (const device of devices) {
      if (device.health === 'disconnected') continue;
      
      await this.checkDeviceHealth(device);
    }
  }

  private async checkDeviceHealth(device: Device): Promise<void> {
    try {
      const result = await this.commandExecutor.execute(
        device.id,
        'echo "ping"',
        { timeout: 3000 }
      );

      if (result.stdout.includes('ping')) {
        this.markDeviceSeen(device.id);
        if (device.health !== 'healthy') {
          this.emit('deviceRecovered', device);
          console.log(`[DeviceHealthMonitor] Device recovered: ${device.id}`);
        }
      } else {
        this.handleHealthFailure(device);
      }
    } catch (error) {
      this.handleHealthFailure(device, error as Error);
    }
  }

  private handleHealthFailure(device: Device, error?: Error): void {
    const failures = (this.consecutiveFailures.get(device.id) || 0) + 1;
    this.consecutiveFailures.set(device.id, failures);

    console.warn(
      `[DeviceHealthMonitor] Health check failed for ${device.id} (attempt ${failures}/${this.MAX_FAILURES})`,
      error?.message
    );

    if (failures === 1) {
      this.updateDevice(device.id, { health: 'unhealthy' });
      this.emit('deviceUnhealthy', device, error);
    } else if (failures >= this.MAX_FAILURES) {
      this.handleDeviceDisconnect(device);
    }
  }

  private handleDeviceDisconnect(device: Device): void {
    console.error(`[DeviceHealthMonitor] Device disconnected: ${device.id}`);
    
    this.updateDevice(device.id, { health: 'disconnected' });
    this.commandExecutor.cancelAllForDevice(device.id);
    
    this.emit('deviceDisconnected', device);
    this.cleanupDeviceResources(device.id);
  }

  private cleanupDeviceResources(deviceId: string): void {
    this.commandExecutor.cancelAllForDevice(deviceId);
    this.emit('cleanupResources', deviceId);
  }

  isDeviceHealthy(deviceId: string): boolean {
    const device = this.devices.get(deviceId);
    return device?.health === 'healthy';
  }

  getDeviceHealth(deviceId: string): DeviceHealth | undefined {
    return this.devices.get(deviceId)?.health;
  }

  dispose(): void {
    this.stop();
    this.devices.clear();
    this.consecutiveFailures.clear();
    this.removeAllListeners();
  }
}
