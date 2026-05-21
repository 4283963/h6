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

export interface HideMyApplistDetection {
  detected: boolean;
  hiddenApps: string[];
  method: string;
  confidence: number;
}

export interface ProcessMonitorOptions {
  pollIntervalMs: number;
  enableHideDetection: boolean;
}
