import { EventEmitter } from 'events';
import { AdbBridge } from '../adb-bridge';
import { FileTransferManager } from '../adb-bridge/FileTransferManager';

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

export class LSPosedManager extends EventEmitter {
  private adbBridge: AdbBridge;
  private fileTransferManager: FileTransferManager;
  private readonly CONFIG_PATH = '/data/local/tmp/lsposed_configs';

  constructor(adbBridge: AdbBridge, fileTransferManager: FileTransferManager) {
    super();
    this.adbBridge = adbBridge;
    this.fileTransferManager = fileTransferManager;
  }

  async writeModuleConfig(deviceId: string, config: HookModuleConfig): Promise<boolean> {
    try {
      const configFileName = `${config.packageName}.json`;
      const remotePath = `${this.CONFIG_PATH}/${configFileName}`;
      
      await this.adbBridge.executeRootCommand(deviceId, `mkdir -p ${this.CONFIG_PATH}`);
      
      const configJson = JSON.stringify(config, null, 2);
      const configBuffer = Buffer.from(configJson, 'utf8');
      
      const result = await this.fileTransferManager.pushBuffer(
        deviceId,
        configBuffer,
        remotePath,
        { chmod: 0o644 }
      );

      if (result.success) {
        console.log(`[LSPosedManager] Config written: ${remotePath}`);
        this.emit('configWritten', deviceId, config);
        return true;
      }

      return false;
    } catch (error) {
      console.error('[LSPosedManager] Failed to write config:', error);
      return false;
    }
  }

  async readModuleConfig(deviceId: string, packageName: string): Promise<HookModuleConfig | null> {
    try {
      const remotePath = `${this.CONFIG_PATH}/${packageName}.json`;
      const result = await this.adbBridge.executeRootCommand(
        deviceId,
        `cat ${remotePath} 2>/dev/null`
      );

      if (result.stdout.trim()) {
        return JSON.parse(result.stdout);
      }
      return null;
    } catch (error) {
      console.error('[LSPosedManager] Failed to read config:', error);
      return null;
    }
  }

  async deleteModuleConfig(deviceId: string, packageName: string): Promise<boolean> {
    try {
      const remotePath = `${this.CONFIG_PATH}/${packageName}.json`;
      await this.adbBridge.executeRootCommand(deviceId, `rm -f ${remotePath}`);
      this.emit('configDeleted', deviceId, packageName);
      return true;
    } catch (error) {
      console.error('[LSPosedManager] Failed to delete config:', error);
      return false;
    }
  }

  async sendBroadcast(
    deviceId: string,
    targetPackage: string,
    action: string = 'com.lsposed.action.RELOAD',
    extras: Record<string, string> = {}
  ): Promise<BroadcastResult> {
    try {
      let cmd = `am broadcast -a ${action}`;
      
      if (targetPackage) {
        cmd += ` -p ${targetPackage}`;
      }

      for (const [key, value] of Object.entries(extras)) {
        cmd += ` --es ${key} "${value}"`;
      }

      const result = await this.adbBridge.executeRootCommand(deviceId, cmd, { timeout: 15000 });

      const success = result.stdout.includes('Broadcast completed: result=0') || 
                      result.stdout.includes('Broadcasting: Intent');

      return {
        success,
        output: result.stdout,
        error: result.stderr || undefined,
      };
    } catch (error) {
      return {
        success: false,
        output: '',
        error: (error as Error).message,
      };
    }
  }

  async forceStopApp(deviceId: string, packageName: string): Promise<boolean> {
    try {
      await this.adbBridge.executeRootCommand(deviceId, `am force-stop ${packageName}`);
      return true;
    } catch (error) {
      console.error('[LSPosedManager] Failed to force stop app:', error);
      return false;
    }
  }

  async restartApp(deviceId: string, packageName: string): Promise<boolean> {
    try {
      await this.forceStopApp(deviceId, packageName);
      
      setTimeout(async () => {
        await this.adbBridge.executeRootCommand(
          deviceId,
          `monkey -p ${packageName} -c android.intent.category.LAUNCHER 1`
        );
      }, 500);

      return true;
    } catch (error) {
      console.error('[LSPosedManager] Failed to restart app:', error);
      return false;
    }
  }

  async applyModuleAndRestart(
    deviceId: string,
    config: HookModuleConfig,
    targetApp: string
  ): Promise<{ configWritten: boolean; broadcastSent: boolean; appRestarted: boolean }> {
    const configWritten = await this.writeModuleConfig(deviceId, config);
    
    const broadcastResult = await this.sendBroadcast(
      deviceId,
      targetApp,
      'com.lsposed.action.RELOAD_MODULE',
      { module: config.packageName }
    );
    
    const appRestarted = await this.restartApp(deviceId, targetApp);

    return {
      configWritten,
      broadcastSent: broadcastResult.success,
      appRestarted,
    };
  }

  parseXposedLogLine(rawLine: string): HookLogEntry | null {
    const patterns = [
      {
        regex: /^(\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}\.\d{3})\s+(\d+)\s+\d+\s+([VDIWEF])\s+(XposedBridge|LSPosed-Bridge):\s+(.*)$/i,
        type: 'standard',
      },
      {
        regex: /^(\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}\.\d{3})\s+(\d+)\s+\d+\s+([VDIWEF])\s+(\S+):\s+(.*(?:Xposed|LSPosed|Hook).*)$/i,
        type: 'related',
      },
    ];

    for (const pattern of patterns) {
      const match = rawLine.match(pattern.regex);
      if (match) {
        const [, timestamp, pid, level, tag, message] = match;
        
        const entry: HookLogEntry = {
          timestamp,
          level: level as HookLogEntry['level'],
          tag,
          pid: parseInt(pid, 10),
          isSuccess: this.isSuccessMessage(message),
          message,
          rawLine,
        };

        this.enrichHookEntry(entry, message);
        return entry;
      }
    }

    return null;
  }

  private enrichHookEntry(entry: HookLogEntry, message: string): void {
    const hookPatterns = [
      {
        regex: /Hooked\s+method\s+(\S+)\.(\S+)\s*\(/i,
        extract: (matches: RegExpMatchArray) => ({
          className: matches[1],
          methodName: matches[2],
          hookType: 'after' as const,
        }),
      },
      {
        regex: /Before\s+hook:\s+(\S+)\.(\S+)/i,
        extract: (matches: RegExpMatchArray) => ({
          className: matches[1],
          methodName: matches[2],
          hookType: 'before' as const,
        }),
      },
      {
        regex: /After\s+hook:\s+(\S+)\.(\S+)/i,
        extract: (matches: RegExpMatchArray) => ({
          className: matches[1],
          methodName: matches[2],
          hookType: 'after' as const,
        }),
      },
      {
        regex: /replaceHook\s+(\S+)\.(\S+)/i,
        extract: (matches: RegExpMatchArray) => ({
          className: matches[1],
          methodName: matches[2],
          hookType: 'replace' as const,
        }),
      },
      {
        regex: /package\s*[:=]\s*([a-z0-9_.]+)/i,
        extract: (matches: RegExpMatchArray) => ({
          packageName: matches[1],
        }),
      },
    ];

    for (const pattern of hookPatterns) {
      const match = message.match(pattern.regex);
      if (match) {
        const extracted = pattern.extract(match);
        Object.assign(entry, extracted);
      }
    }
  }

  private isSuccessMessage(message: string): boolean {
    const successKeywords = ['hooked', 'success', 'loaded', 'initialized', 'enabled', 'active'];
    const failureKeywords = ['failed', 'error', 'exception', 'crash', 'denied', 'not found'];
    
    const lowerMessage = message.toLowerCase();
    
    for (const keyword of failureKeywords) {
      if (lowerMessage.includes(keyword)) {
        return false;
      }
    }
    
    for (const keyword of successKeywords) {
      if (lowerMessage.includes(keyword)) {
        return true;
      }
    }
    
    return true;
  }

  isXposedLogLine(line: string): boolean {
    const lowerLine = line.toLowerCase();
    return lowerLine.includes('xposedbridge') || 
           lowerLine.includes('lsposed-bridge') ||
           lowerLine.includes('xposed') ||
           lowerLine.includes('lsposed');
  }

  dispose(): void {
    this.removeAllListeners();
  }
}
