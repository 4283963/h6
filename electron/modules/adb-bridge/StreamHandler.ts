import { ChildProcess } from 'child_process';
import { StreamError } from './types';

export class StreamHandler {
  static handleProcessErrors(
    process: ChildProcess,
    onError: (error: StreamError) => void,
    context: string = 'unknown'
  ): void {
    process.on('error', (error: StreamError) => {
      console.error(`[StreamHandler][${context}] Process error:`, error.message);
      this.safeErrorCallback(onError, error);
    });

    if (process.stdin) {
      process.stdin.on('error', (error: StreamError) => {
        console.error(`[StreamHandler][${context}] stdin error:`, error.message);
        if (error.code === 'EPIPE') {
          console.warn(`[StreamHandler][${context}] EPIPE detected, pipe broken`);
        }
        this.safeErrorCallback(onError, error);
      });
    }

    if (process.stdout) {
      process.stdout.on('error', (error: StreamError) => {
        console.error(`[StreamHandler][${context}] stdout error:`, error.message);
        this.safeErrorCallback(onError, error);
      });
    }

    if (process.stderr) {
      process.stderr.on('error', (error: StreamError) => {
        console.error(`[StreamHandler][${context}] stderr error:`, error.message);
        this.safeErrorCallback(onError, error);
      });
    }
  }

  static safeWrite(stream: NodeJS.WritableStream | null | undefined, data: string): boolean {
    if (!stream || stream.destroyed || stream.writableEnded) {
      console.warn('[StreamHandler] Attempted to write to destroyed/ended stream');
      return false;
    }

    try {
      return stream.write(data, (error) => {
        if (error) {
          console.error('[StreamHandler] Write error:', error.message);
        }
      });
    } catch (error) {
      console.error('[StreamHandler] Write exception:', (error as Error).message);
      return false;
    }
  }

  static safeEnd(stream: NodeJS.WritableStream | null | undefined): void {
    if (!stream || stream.destroyed || stream.writableEnded) {
      return;
    }

    try {
      stream.end();
    } catch (error) {
      console.error('[StreamHandler] End exception:', (error as Error).message);
    }
  }

  static safeKill(process: ChildProcess | null | undefined, signal: string = 'SIGTERM'): void {
    if (!process || process.killed) {
      return;
    }

    try {
      process.kill(signal);
    } catch (error) {
      console.error('[StreamHandler] Kill exception:', (error as Error).message);
    }
  }

  static safeDestroy(stream: NodeJS.ReadableStream | NodeJS.WritableStream | null | undefined): void {
    if (!stream || stream.destroyed) {
      return;
    }

    try {
      stream.destroy();
    } catch (error) {
      console.error('[StreamHandler] Destroy exception:', (error as Error).message);
    }
  }

  static isRecoverableError(error: StreamError): boolean {
    const recoverableCodes = ['EPIPE', 'ECONNRESET', 'EIO', 'ENOTCONN'];
    return recoverableCodes.includes(error.code || '');
  }

  static isFatalError(error: StreamError): boolean {
    const fatalCodes = ['ENOENT', 'EACCES', 'EINVAL'];
    return fatalCodes.includes(error.code || '');
  }

  private static safeErrorCallback(
    callback: ((error: Error) => void) | undefined,
    error: Error
  ): void {
    try {
      if (callback) {
        callback(error);
      }
    } catch (e) {
      console.error('[StreamHandler] Error callback threw:', (e as Error).message);
    }
  }

  static bufferToLines(buffer: string, chunk: string): { lines: string[]; remaining: string } {
    const combined = buffer + chunk;
    const lines = combined.split(/\r?\n/);
    const remaining = lines.pop() || '';
    return { lines, remaining };
  }
}
