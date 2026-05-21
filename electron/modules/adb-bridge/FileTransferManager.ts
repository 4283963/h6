import * as fs from 'fs';
import * as path from 'path';
import { ChildProcess } from 'child_process';
import { EventEmitter } from 'events';
import { PushScriptOptions, StreamError } from './types';
import { StreamHandler } from './StreamHandler';

export interface TransferProgress {
  filePath: string;
  transferred: number;
  total: number;
  percentage: number;
  speed: number;
}

export interface TransferResult {
  success: boolean;
  localPath: string;
  remotePath: string;
  totalBytes: number;
  duration: number;
  error?: Error;
}

export class FileTransferManager extends EventEmitter {
  private adbPath: string;
  private activeTransfers: Map<string, ChildProcess> = new Map();
  private transferIdCounter: number = 0;

  constructor(adbPath: string = 'adb') {
    super();
    this.adbPath = adbPath;
  }

  async pushFile(
    deviceId: string,
    localPath: string,
    options: PushScriptOptions = {}
  ): Promise<TransferResult> {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      const transferId = this.generateTransferId();

      if (!fs.existsSync(localPath)) {
        reject(new Error(`File not found: ${localPath}`));
        return;
      }

      const fileStats = fs.statSync(localPath);
      const totalSize = fileStats.size;
      const fileName = path.basename(localPath);
      const remotePath = options.remotePath || `/data/local/tmp/${fileName}`;

      let transferred = 0;
      let lastProgressEmit = 0;
      const PROGRESS_EMIT_INTERVAL = 100;

      const args = ['-s', deviceId, 'push', localPath, remotePath];
      const process = this.spawnAdbProcess(args);

      this.activeTransfers.set(transferId, process);

      StreamHandler.handleProcessErrors(process, (error) => {
        console.error(`[FileTransferManager] Transfer error ${transferId}:`, error.message);
        this.cleanupTransfer(transferId);
        reject(error);
      }, `transfer-${transferId}`);

      const fileStream = fs.createReadStream(localPath, { highWaterMark: 64 * 1024 });

      fileStream.on('data', (chunk: Buffer) => {
        transferred += chunk.length;
        
        const now = Date.now();
        if (now - lastProgressEmit >= PROGRESS_EMIT_INTERVAL) {
          lastProgressEmit = now;
          const percentage = Math.min((transferred / totalSize) * 100, 100);
          const elapsed = (now - startTime) / 1000;
          const speed = elapsed > 0 ? transferred / elapsed : 0;

          const progress: TransferProgress = {
            filePath: localPath,
            transferred,
            total: totalSize,
            percentage,
            speed,
          };

          this.emit('progress', transferId, progress);
          
          if (options.onProgress) {
            try {
              options.onProgress(transferred, totalSize);
            } catch (e) {
              console.error('[FileTransferManager] Progress callback error:', e);
            }
          }
        }
      });

      fileStream.on('end', () => {
        console.log(`[FileTransferManager] File read complete: ${fileName}`);
      });

      fileStream.on('error', (error) => {
        console.error('[FileTransferManager] File read error:', error.message);
        StreamHandler.safeKill(process, 'SIGTERM');
        this.cleanupTransfer(transferId);
        reject(error);
      });

      process.stdout?.on('data', (data: Buffer) => {
        const output = data.toString('utf8');
        console.log(`[FileTransferManager][${transferId}] stdout:`, output.trim());
      });

      process.stderr?.on('data', (data: Buffer) => {
        const output = data.toString('utf8');
        console.warn(`[FileTransferManager][${transferId}] stderr:`, output.trim());
      });

      process.on('close', async (exitCode, signal) => {
        this.cleanupTransfer(transferId);
        fileStream.destroy();

        const duration = Date.now() - startTime;

        if (exitCode === 0) {
          console.log(
            `[FileTransferManager] Transfer complete: ${fileName} ` +
            `(${totalSize} bytes in ${duration}ms)`
          );

          if (options.chmod !== undefined) {
            try {
              const chmodProcess = this.spawnAdbProcess([
                '-s', deviceId,
                'shell', 'chmod',
                options.chmod.toString(8),
                remotePath,
              ]);
              
              await new Promise<void>((chmodResolve) => {
                chmodProcess.on('close', () => chmodResolve());
              });
            } catch (chmodError) {
              console.warn('[FileTransferManager] Chmod failed:', chmodError);
            }
          }

          resolve({
            success: true,
            localPath,
            remotePath,
            totalBytes: totalSize,
            duration,
          });
        } else {
          const error = new Error(
            `adb push failed with code ${exitCode}, signal: ${signal}`
          ) as StreamError;
          error.code = exitCode?.toString();
          
          resolve({
            success: false,
            localPath,
            remotePath,
            totalBytes: transferred,
            duration,
            error,
          });
        }
      });
    });
  }

  async pushBuffer(
    deviceId: string,
    buffer: Buffer,
    remotePath: string,
    options: PushScriptOptions = {}
  ): Promise<TransferResult> {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      const transferId = this.generateTransferId();
      const totalSize = buffer.length;

      const args = ['-s', deviceId, 'push', '-', remotePath];
      const process = this.spawnAdbProcess(args);

      this.activeTransfers.set(transferId, process);

      StreamHandler.handleProcessErrors(process, (error) => {
        console.error(`[FileTransferManager] Buffer transfer error ${transferId}:`, error.message);
        this.cleanupTransfer(transferId);
        reject(error);
      }, `buffer-${transferId}`);

      let transferred = 0;
      let offset = 0;
      const chunkSize = 64 * 1024;

      const writeNextChunk = () => {
        if (offset >= buffer.length) {
          StreamHandler.safeEnd(process.stdin);
          return;
        }

        const chunk = buffer.slice(offset, Math.min(offset + chunkSize, buffer.length));
        const canWrite = StreamHandler.safeWrite(process.stdin!, chunk);
        
        if (canWrite) {
          offset += chunk.length;
          transferred += chunk.length;
          
          if (options.onProgress) {
            try {
              options.onProgress(transferred, totalSize);
            } catch (e) {
              console.error('[FileTransferManager] Progress callback error:', e);
            }
          }
          
          setImmediate(writeNextChunk);
        } else {
          process.stdin?.once('drain', writeNextChunk);
        }
      };

      setImmediate(writeNextChunk);

      process.stdout?.on('data', (data: Buffer) => {
        console.log(`[FileTransferManager][${transferId}] stdout:`, data.toString().trim());
      });

      process.stderr?.on('data', (data: Buffer) => {
        console.warn(`[FileTransferManager][${transferId}] stderr:`, data.toString().trim());
      });

      process.on('close', (exitCode) => {
        this.cleanupTransfer(transferId);
        const duration = Date.now() - startTime;

        if (exitCode === 0) {
          resolve({
            success: true,
            localPath: 'buffer',
            remotePath,
            totalBytes: totalSize,
            duration,
          });
        } else {
          reject(new Error(`Buffer push failed with code ${exitCode}`));
        }
      });
    });
  }

  private spawnAdbProcess(args: string[]): ChildProcess {
    const { spawn } = require('child_process');
    return spawn(this.adbPath, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
    });
  }

  private generateTransferId(): string {
    return `transfer-${Date.now()}-${++this.transferIdCounter}`;
  }

  private cleanupTransfer(transferId: string): void {
    const process = this.activeTransfers.get(transferId);
    if (process) {
      StreamHandler.safeKill(process);
      this.activeTransfers.delete(transferId);
    }
  }

  cancelTransfer(transferId: string): boolean {
    this.cleanupTransfer(transferId);
    return true;
  }

  cancelAllForDevice(deviceId: string): void {
    console.log(`[FileTransferManager] Canceling all transfers for device: ${deviceId}`);
    for (const transferId of this.activeTransfers.keys()) {
      this.cleanupTransfer(transferId);
    }
  }

  getActiveTransferCount(): number {
    return this.activeTransfers.size;
  }

  dispose(): void {
    for (const transferId of this.activeTransfers.keys()) {
      this.cleanupTransfer(transferId);
    }
    this.removeAllListeners();
  }
}
