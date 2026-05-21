import { ipcMain, BrowserWindow } from 'electron';
import { AdbBridge } from './modules/adb-bridge';
import { ProcessMonitor } from './modules/process-monitor';
import { HookLogEntry, HookModuleConfig } from './modules/lsposed-manager';

function broadcastToWindows(channel: string, ...args: any[]): void {
  const windows = BrowserWindow.getAllWindows();
  for (const win of windows) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, ...args);
    }
  }
}

export function registerIpcHandlers(adbBridge: AdbBridge, processMonitor: ProcessMonitor): void {
  ipcMain.handle('adb:listDevices', async () => {
    return adbBridge.listDevices();
  });

  ipcMain.handle('adb:connectWireless', async (_e, host: string, port: number) => {
    return adbBridge.connectWireless(host, port);
  });

  ipcMain.handle('adb:disconnectDevice', async (_e, deviceId: string) => {
    return adbBridge.disconnectDevice(deviceId);
  });

  ipcMain.handle('adb:isRooted', async (_e, deviceId: string) => {
    return adbBridge.executeRootCommand(deviceId, 'id').then(r => r.stdout.includes('uid=0')).catch(() => false);
  });

  ipcMain.handle('adb:checkTermuxInstalled', async (_e, deviceId: string) => {
    return adbBridge.checkTermuxInstalled(deviceId);
  });

  ipcMain.handle('adb:checkLSPosedInstalled', async (_e, deviceId: string) => {
    return adbBridge.checkLSPosedInstalled(deviceId);
  });

  ipcMain.handle('adb:startLogcat', async (_e, deviceId: string) => {
    return adbBridge.startLogcat(deviceId);
  });

  ipcMain.handle('adb:stopLogcat', async (_e, deviceId: string) => {
    return adbBridge.stopLogcat(deviceId);
  });

  ipcMain.handle('adb:createTermuxSession', async (_e, deviceId: string) => {
    const session = await adbBridge.createTermuxSession(deviceId);
    return {
      sessionId: session.sessionId,
      deviceId: session.deviceId,
      isActive: session.isActive,
    };
  });

  ipcMain.handle('adb:closeTermuxSession', async (_e, sessionId: string) => {
    return adbBridge.closeTermuxSession(sessionId);
  });

  ipcMain.handle('adb:sendToTermux', async (_e, sessionId: string, data: string) => {
    return adbBridge.sendToTermux(sessionId, data);
  });

  ipcMain.handle('adb:pushScript', async (_e, deviceId: string, filePath: string, remotePath?: string) => {
    return adbBridge.pushScript(deviceId, filePath, { remotePath, chmod: 0o755 });
  });

  ipcMain.handle('adb:executeScript', async (_e, deviceId: string, remotePath: string) => {
    return adbBridge.executeScript(deviceId, remotePath);
  });

  ipcMain.handle('adb:writeLSPosedConfig', async (_e, deviceId: string, config: HookModuleConfig) => {
    return adbBridge.writeLSPosedConfig(deviceId, config);
  });

  ipcMain.handle('adb:readLSPosedConfig', async (_e, deviceId: string, packageName: string) => {
    return adbBridge.readLSPosedConfig(deviceId, packageName);
  });

  ipcMain.handle('adb:sendLSPosedBroadcast', async (_e, deviceId: string, targetPackage: string, action: string, extras?: Record<string, string>) => {
    return adbBridge.sendLSPosedBroadcast(deviceId, targetPackage, action, extras);
  });

  ipcMain.handle('adb:restartApp', async (_e, deviceId: string, packageName: string) => {
    return adbBridge.restartApp(deviceId, packageName);
  });

  ipcMain.handle('adb:applyModuleAndRestart', async (_e, deviceId: string, config: HookModuleConfig, targetApp: string) => {
    return adbBridge.applyModuleAndRestart(deviceId, config, targetApp);
  });

  ipcMain.handle('monitor:getProcessList', async (_e, deviceId: string) => {
    return processMonitor.getProcessList(deviceId);
  });

  ipcMain.handle('monitor:startMonitoring', async (_e, deviceId: string, intervalMs?: number) => {
    return processMonitor.startMonitoring(deviceId, intervalMs);
  });

  ipcMain.handle('monitor:stopMonitoring', async (_e, deviceId: string) => {
    return processMonitor.stopMonitoring(deviceId);
  });

  ipcMain.handle('monitor:detectHideMyApplist', async (_e, deviceId: string) => {
    return processMonitor.detectHideMyApplist(deviceId);
  });

  ipcMain.handle('monitor:getLSPosedModules', async (_e, deviceId: string) => {
    return processMonitor.getLSPosedModules(deviceId);
  });

  ipcMain.handle('monitor:toggleLSPosedModule', async (_e, deviceId: string, packageName: string, enabled: boolean) => {
    return processMonitor.toggleLSPosedModule(deviceId, packageName, enabled);
  });

  adbBridge.on('logcatOutput', (deviceId: string, line: string) => {
    broadcastToWindows('adb:logcatOutput', deviceId, line);
  });

  adbBridge.on('termuxOutput', (sessionId: string, data: string) => {
    broadcastToWindows('adb:termuxOutput', sessionId, data);
  });

  adbBridge.on('deviceConnected', (device) => {
    broadcastToWindows('adb:deviceConnected', device);
  });

  adbBridge.on('deviceDisconnected', (deviceId) => {
    broadcastToWindows('adb:deviceDisconnected', deviceId);
  });

  adbBridge.on('hookLogEntry', (deviceId: string, entry: HookLogEntry) => {
    broadcastToWindows('adb:hookLogEntry', deviceId, entry);
  });

  adbBridge.on('lsposedConfigWritten', (deviceId: string, config: HookModuleConfig) => {
    broadcastToWindows('adb:lsposedConfigWritten', deviceId, config);
  });

  adbBridge.on('lsposedConfigDeleted', (deviceId: string, packageName: string) => {
    broadcastToWindows('adb:lsposedConfigDeleted', deviceId, packageName);
  });

  processMonitor.on('processListUpdate', (deviceId, processes) => {
    broadcastToWindows('monitor:processListUpdate', deviceId, processes);
  });
}
