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

declare global {
  interface Window {
    adbBridge: IAdbBridgeAPI;
    processMonitor: IProcessMonitorAPI;
  }
}

export {};
