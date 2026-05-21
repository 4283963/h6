export interface HookModuleConfig {
  packageName: string;
  moduleName: string;
  enabled: boolean;
  targetApps: string[];
  config: Record<string, any>;
}

export interface HookLogEntry {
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

export interface BroadcastResult {
  success: boolean;
  output: string;
  error?: string;
}
