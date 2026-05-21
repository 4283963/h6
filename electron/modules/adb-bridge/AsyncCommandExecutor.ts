import { spawn, ChildProcess } from 'child_process';
import { EventEmitter } from 'events';
import { AdbCommandOptions, CommandExecution, StreamError } from './types';
import { StreamHandler } from './StreamHandler';

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
}

export class AsyncCommandExecutor extends EventEmitter {
  private adbPath: string;
  private runningCommands: Map<string, CommandExecution> = new Map();
  private commandIdCounter: number = 0;

  constructor(adbPath: string = 'adb') {
    super();
    this.adbPath = adbPath;
  }

  async execute(
    deviceId: string,
    command: string,
    options: AdbCommandOptions = {}
  ): Promise<CommandResult> {
    return new Promise((resolve, reject) => {
      const {
        timeout = 30000,
        needsRoot = false,
        onOutput,
        onError,
        onComplete,
      } = options;

      const args = this.buildCommandArgs(deviceId, command, needsRoot);
      const process = spawn(this.adbPath, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false,
      });

      const commandId = this.generateCommandId();
      let stdout = '';
      let stderr = '';

      const execution: CommandExecution = {
        commandId,
        deviceId,
        process,
        isRunning: true,
        startTime: Date.now(),
      };

      if (timeout > 0) {
        execution.timeout = setTimeout(() => {
          console.warn(`[AsyncCommandExecutor] Command timeout after ${timeout}ms: ${commandId}`);
          this.cleanupCommand(commandId, 'SIGKILL');
          reject(new Error(`Command timeout after ${timeout}ms`));
        }, timeout);
      }

      this.runningCommands.set(commandId, execution);

      StreamHandler.handleProcessErrors(process, (error) => {
        console.error(`[AsyncCommandExecutor] Command error ${commandId}:`, error.message);
        this.cleanupCommand(commandId);
        reject(error);
      }, `cmd-${commandId}`);

      process.stdout?.on('data', (data: Buffer) => {
        const str = data.toString('utf8');
        stdout += str;
        if (onOutput) {
          try {
            onOutput(str);
          } catch (e) {
            console.error('[AsyncCommandExecutor] onOutput callback error:', e);
          }
        }
      });

      process.stderr?.on('data', (data: Buffer) => {
        const str = data.toString('utf8');
        stderr += str;
        if (onError) {
          try {
            onError(str);
          } catch (e) {
            console.error('[AsyncCommandExecutor] onError callback error:', e);
          }
        }
      });

      process.on('close', (exitCode, signal) => {
        this.cleanupCommand(commandId);
        
        const result: CommandResult = {
          stdout: stdout.trim(),
          stderr: stderr.trim(),
          exitCode,
          signal,
        };

        try {
          if (onComplete) {
            onComplete(exitCode);
          }
        } catch (e) {
          console.error('[AsyncCommandExecutor] onComplete callback error:', e);
        }

        if (exitCode === 0) {
          resolve(result);
        } else {
          const error = new Error(`Command failed with code ${exitCode}: ${stderr || stdout}`) as StreamError;
          error.code = exitCode?.toString();
          reject(error);
        }
      });

      process.on('exit', (exitCode) => {
        execution.isRunning = false;
      });
    });
  }

  spawnInteractive(
    deviceId: string,
    command: string,
    options: { needsRoot?: boolean; args?: string[] } = {}
  ): ChildProcess {
    const { needsRoot = false, args: extraArgs = [] } = options;
    
    let args: string[];
    if (needsRoot) {
      args = [
        '-s', deviceId,
        'shell', 'su', '-c',
        `'${command} ${extraArgs.join(' ')}'`
      ];
    } else {
      args = ['-s', deviceId, 'shell', command, ...extraArgs];
    }

    const process = spawn(this.adbPath, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
    });

    StreamHandler.handleProcessErrors(process, (error) => {
      console.error('[AsyncCommandExecutor] Interactive process error:', error.message);
    }, 'interactive');

    return process;
  }

  spawnRaw(args: string[]): ChildProcess {
    const process = spawn(this.adbPath, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
    });

    StreamHandler.handleProcessErrors(process, (error) => {
      console.error('[AsyncCommandExecutor] Raw process error:', error.message);
    }, 'raw');

    return process;
  }

  private buildCommandArgs(deviceId: string, command: string, needsRoot: boolean): string[] {
    if (needsRoot) {
      return [
        '-s', deviceId,
        'shell', 'su', '-c',
        `'${command}'`
      ];
    }
    return ['-s', deviceId, 'shell', command];
  }

  private generateCommandId(): string {
    return `cmd-${Date.now()}-${++this.commandIdCounter}`;
  }

  private cleanupCommand(commandId: string, signal: string = 'SIGTERM'): void {
    const execution = this.runningCommands.get(commandId);
    if (!execution) return;

    if (execution.timeout) {
      clearTimeout(execution.timeout);
    }

    StreamHandler.safeKill(execution.process, signal);
    this.runningCommands.delete(commandId);
  }

  cancelCommand(commandId: string): boolean {
    const execution = this.runningCommands.get(commandId);
    if (!execution) return false;
    
    this.cleanupCommand(commandId);
    return true;
  }

  cancelAllForDevice(deviceId: string): void {
    for (const [commandId, execution] of this.runningCommands.entries()) {
      if (execution.deviceId === deviceId) {
        this.cleanupCommand(commandId);
      }
    }
  }

  cancelAll(): void {
    for (const commandId of this.runningCommands.keys()) {
      this.cleanupCommand(commandId);
    }
  }

  getRunningCount(): number {
    return this.runningCommands.size;
  }

  dispose(): void {
    this.cancelAll();
    this.removeAllListeners();
  }
}
