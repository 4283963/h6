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
  lastSeen: number;
  health: 'healthy' | 'unhealthy' | 'disconnected';
}

export interface TermuxSession {
  sessionId: string;
  deviceId: string;
  process: any;
  isActive: boolean;
  createdAt: Date;
  lastActivity: number;
  errorCount: number;
}

export interface LogcatStream {
  deviceId: string;
  process: any;
  isActive: boolean;
  filters: string[];
  lineBuffer: string;
  retryCount: number;
}

export interface CommandExecution {
  commandId: string;
  deviceId: string;
  process: any;
  isRunning: boolean;
  startTime: number;
  timeout?: NodeJS.Timeout;
  onData?: (data: string) => void;
  onError?: (error: Error) => void;
  onComplete?: (exitCode: number | null) => void;
}

export interface AdbCommandOptions {
  timeout?: number;
  encoding?: BufferEncoding;
  onOutput?: (data: string) => void;
  onError?: (data: string) => void;
  onComplete?: (exitCode: number | null) => void;
  needsRoot?: boolean;
  shell?: string;
  maxBuffer?: number;
}

export interface PushScriptOptions {
  remotePath?: string;
  chmod?: number;
  onProgress?: (transferred: number, total: number) => void;
}

export interface StreamError extends Error {
  code?: string;
  errno?: number;
  syscall?: string;
}

export type DeviceHealth = 'healthy' | 'unhealthy' | 'disconnected';
