export interface Device {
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

export interface Process {
  pid: number;
  uid: string;
  name: string;
  memory: number;
  cpu: number;
  isHidden: boolean;
}

export interface LSPosedModule {
  name: string;
  packageName: string;
  version: string;
  enabled: boolean;
  description: string;
}

export interface TermuxSession {
  sessionId: string;
  deviceId: string;
  isActive: boolean;
}

export interface HideMyApplistDetection {
  detected: boolean;
  hiddenApps: string[];
  method: string;
  confidence: number;
}

export interface LogcatLine {
  timestamp: string;
  level: 'V' | 'D' | 'I' | 'W' | 'E' | 'F';
  tag: string;
  message: string;
  pid: number;
}

export interface ScriptFile {
  name: string;
  path: string;
  size: number;
  lastModified: number;
}
