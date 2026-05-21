import { contextBridge, ipcRenderer } from 'electron';

export interface IDevice {
  id: string;
  name: string;
  model: string;
  androidVersion: string;
  isRooted: boolean;
  hasTermux: boolean;
  hasLSPosed: boolean;
  isWireless: boolean;
  host?: string;
  port?: number;
}

export interface IProcess {
  pid: number;
  uid: string;
  name: string;
  memory: number;
  cpu: number;
  isHidden: boolean;
}

export interface ILSPosedModule {
  name: string;
  packageName: string;
  version: string;
  enabled: boolean;
  description: string;
}

export interface ITermuxSession {
  sessionId: string;
  deviceId: string;
  isActive: boolean;
}

export interface IHookLogEntry {
  timestamp: string;
  level: 'V' | 'D' | 'I' | 'W' | 'E' | 'F';
  tag: string;
  pid: number;
  packageName?: string;
  className?: string;
  methodName?: string;
  hookType?: 'before' | 'after' | 'replace';
  isSuccess: boolean;
  message: string;
  rawLine: string;
}

export interface IHookModuleConfig {
  packageName: string;
  moduleName: string;
  enabled: boolean;
  targetApps: string[];
  config: Record<string, any>;
}

export interface IBroadcastResult {
  success: boolean;
  output: string;
  error?: string;
}

export interface IAdbBridgeAPI {
  listDevices: () => Promise<IDevice[]>;
  connectWireless: (host: string, port: number) => Promise<boolean>;
  disconnectDevice: (deviceId: string) => Promise<boolean>;
  isRooted: (deviceId: string) => Promise<boolean>;
  checkTermuxInstalled: (deviceId: string) => Promise<boolean>;
  checkLSPosedInstalled: (deviceId: string) => Promise<boolean>;
  
  startLogcat: (deviceId: string) => Promise<void>;
  stopLogcat: (deviceId: string) => Promise<void>;
  onLogcatOutput: (callback: (deviceId: string, line: string) => void) => void;
  offLogcatOutput: (callback: (deviceId: string, line: string) => void) => void;
  
  createTermuxSession: (deviceId: string) => Promise<ITermuxSession>;
  closeTermuxSession: (sessionId: string) => Promise<void>;
  sendToTermux: (sessionId: string, data: string) => Promise<void>;
  onTermuxOutput: (callback: (sessionId: string, data: string) => void) => void;
  offTermuxOutput: (callback: (sessionId: string, data: string) => void) => void;
  
  pushScript: (deviceId: string, filePath: string, remotePath?: string) => Promise<string>;
  executeScript: (deviceId: string, remotePath: string) => Promise<void>;
  
  writeLSPosedConfig: (deviceId: string, config: IHookModuleConfig) => Promise<boolean>;
  readLSPosedConfig: (deviceId: string, packageName: string) => Promise<IHookModuleConfig | null>;
  sendLSPosedBroadcast: (deviceId: string, targetPackage: string, action: string, extras?: Record<string, string>) => Promise<IBroadcastResult>;
  restartApp: (deviceId: string, packageName: string) => Promise<boolean>;
  applyModuleAndRestart: (deviceId: string, config: IHookModuleConfig, targetApp: string) => Promise<{
    configWritten: boolean;
    broadcastSent: boolean;
    appRestarted: boolean;
  }>;
  
  onHookLogEntry: (callback: (deviceId: string, entry: IHookLogEntry) => void) => void;
  offHookLogEntry: (callback: (deviceId: string, entry: IHookLogEntry) => void) => void;
  
  onDeviceConnected: (callback: (device: IDevice) => void) => void;
  offDeviceConnected: (callback: (device: IDevice) => void) => void;
  onDeviceDisconnected: (callback: (deviceId: string) => void) => void;
  offDeviceDisconnected: (callback: (deviceId: string) => void) => void;
}

export interface IProcessMonitorAPI {
  getProcessList: (deviceId: string) => Promise<IProcess[]>;
  startMonitoring: (deviceId: string, intervalMs?: number) => Promise<void>;
  stopMonitoring: (deviceId: string) => Promise<void>;
  detectHideMyApplist: (deviceId: string) => Promise<{
    detected: boolean;
    hiddenApps: string[];
    method: string;
    confidence: number;
  }>;
  getLSPosedModules: (deviceId: string) => Promise<ILSPosedModule[]>;
  toggleLSPosedModule: (deviceId: string, packageName: string, enabled: boolean) => Promise<boolean>;
  onProcessListUpdate: (callback: (deviceId: string, processes: IProcess[]) => void) => void;
  offProcessListUpdate: (callback: (deviceId: string, processes: IProcess[]) => void) => void;
}

const adbBridgeAPI: IAdbBridgeAPI = {
  listDevices: () => ipcRenderer.invoke('adb:listDevices'),
  connectWireless: (host, port) => ipcRenderer.invoke('adb:connectWireless', host, port),
  disconnectDevice: (deviceId) => ipcRenderer.invoke('adb:disconnectDevice', deviceId),
  isRooted: (deviceId) => ipcRenderer.invoke('adb:isRooted', deviceId),
  checkTermuxInstalled: (deviceId) => ipcRenderer.invoke('adb:checkTermuxInstalled', deviceId),
  checkLSPosedInstalled: (deviceId) => ipcRenderer.invoke('adb:checkLSPosedInstalled', deviceId),
  
  startLogcat: (deviceId) => ipcRenderer.invoke('adb:startLogcat', deviceId),
  stopLogcat: (deviceId) => ipcRenderer.invoke('adb:stopLogcat', deviceId),
  onLogcatOutput: (callback) => ipcRenderer.on('adb:logcatOutput', (_e, deviceId, line) => callback(deviceId, line)),
  offLogcatOutput: (callback) => ipcRenderer.off('adb:logcatOutput', (_e, deviceId, line) => callback(deviceId, line)),
  
  createTermuxSession: (deviceId) => ipcRenderer.invoke('adb:createTermuxSession', deviceId),
  closeTermuxSession: (sessionId) => ipcRenderer.invoke('adb:closeTermuxSession', sessionId),
  sendToTermux: (sessionId, data) => ipcRenderer.invoke('adb:sendToTermux', sessionId, data),
  onTermuxOutput: (callback) => ipcRenderer.on('adb:termuxOutput', (_e, sessionId, data) => callback(sessionId, data)),
  offTermuxOutput: (callback) => ipcRenderer.off('adb:termuxOutput', (_e, sessionId, data) => callback(sessionId, data)),
  
  pushScript: (deviceId, filePath, remotePath) => ipcRenderer.invoke('adb:pushScript', deviceId, filePath, remotePath),
  executeScript: (deviceId, remotePath) => ipcRenderer.invoke('adb:executeScript', deviceId, remotePath),
  
  writeLSPosedConfig: (deviceId, config) => ipcRenderer.invoke('adb:writeLSPosedConfig', deviceId, config),
  readLSPosedConfig: (deviceId, packageName) => ipcRenderer.invoke('adb:readLSPosedConfig', deviceId, packageName),
  sendLSPosedBroadcast: (deviceId, targetPackage, action, extras) => 
    ipcRenderer.invoke('adb:sendLSPosedBroadcast', deviceId, targetPackage, action, extras),
  restartApp: (deviceId, packageName) => ipcRenderer.invoke('adb:restartApp', deviceId, packageName),
  applyModuleAndRestart: (deviceId, config, targetApp) => 
    ipcRenderer.invoke('adb:applyModuleAndRestart', deviceId, config, targetApp),
  
  onHookLogEntry: (callback) => ipcRenderer.on('adb:hookLogEntry', (_e, deviceId, entry) => callback(deviceId, entry)),
  offHookLogEntry: (callback) => ipcRenderer.off('adb:hookLogEntry', (_e, deviceId, entry) => callback(deviceId, entry)),
  
  onDeviceConnected: (callback) => ipcRenderer.on('adb:deviceConnected', (_e, device) => callback(device)),
  offDeviceConnected: (callback) => ipcRenderer.off('adb:deviceConnected', (_e, device) => callback(device)),
  onDeviceDisconnected: (callback) => ipcRenderer.on('adb:deviceDisconnected', (_e, deviceId) => callback(deviceId)),
  offDeviceDisconnected: (callback) => ipcRenderer.off('adb:deviceDisconnected', (_e, deviceId) => callback(deviceId)),
};

const processMonitorAPI: IProcessMonitorAPI = {
  getProcessList: (deviceId) => ipcRenderer.invoke('monitor:getProcessList', deviceId),
  startMonitoring: (deviceId, intervalMs) => ipcRenderer.invoke('monitor:startMonitoring', deviceId, intervalMs),
  stopMonitoring: (deviceId) => ipcRenderer.invoke('monitor:stopMonitoring', deviceId),
  detectHideMyApplist: (deviceId) => ipcRenderer.invoke('monitor:detectHideMyApplist', deviceId),
  getLSPosedModules: (deviceId) => ipcRenderer.invoke('monitor:getLSPosedModules', deviceId),
  toggleLSPosedModule: (deviceId, packageName, enabled) => ipcRenderer.invoke('monitor:toggleLSPosedModule', deviceId, packageName, enabled),
  onProcessListUpdate: (callback) => ipcRenderer.on('monitor:processListUpdate', (_e, deviceId, processes) => callback(deviceId, processes)),
  offProcessListUpdate: (callback) => ipcRenderer.off('monitor:processListUpdate', (_e, deviceId, processes) => callback(deviceId, processes)),
};

contextBridge.exposeInMainWorld('adbBridge', adbBridgeAPI);
contextBridge.exposeInMainWorld('processMonitor', processMonitorAPI);

declare global {
  interface Window {
    adbBridge: IAdbBridgeAPI;
    processMonitor: IProcessMonitorAPI;
  }
}
