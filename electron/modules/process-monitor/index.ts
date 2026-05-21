import { EventEmitter } from 'events';
import { Process, LSPosedModule, HideMyApplistDetection, ProcessMonitorOptions } from './types';
import { AdbBridge } from '../adb-bridge';

export class ProcessMonitor extends EventEmitter {
  private adbBridge: AdbBridge;
  private monitoringDevices: Map<string, { interval: NodeJS.Timeout; retryCount: number }> = new Map();
  private options: ProcessMonitorOptions = {
    pollIntervalMs: 2000,
    enableHideDetection: true,
  };
  private consecutiveErrors: Map<string, number> = new Map();
  private readonly MAX_CONSECUTIVE_ERRORS = 5;

  constructor(adbBridge: AdbBridge, options?: Partial<ProcessMonitorOptions>) {
    super();
    this.adbBridge = adbBridge;
    if (options) {
      this.options = { ...this.options, ...options };
    }
  }

  async getProcessList(deviceId: string): Promise<Process[]> {
    try {
      const [psOutput, topOutput] = await Promise.all([
        this.adbBridge.executeRootCommand(deviceId, 'ps -A -o PID,UID,NAME,VSZ'),
        this.adbBridge.executeRootCommand(deviceId, "top -n 1 -m 100 -s cpu -q 2>/dev/null | tail -n +8"),
      ]);

      const processes: Map<number, Process> = new Map();
      
      const psLines = psOutput.stdout.split('\n').slice(1);
      for (const line of psLines) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 4) {
          const pid = parseInt(parts[0], 10);
          if (!isNaN(pid)) {
            processes.set(pid, {
              pid,
              uid: parts[1],
              name: parts[2],
              memory: parseInt(parts[3], 10) || 0,
              cpu: 0,
              isHidden: false,
            });
          }
        }
      }

      const topLines = topOutput.stdout.split('\n');
      for (const line of topLines) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 4) {
          const pid = parseInt(parts[0], 10);
          const cpu = parseFloat(parts[2]);
          if (!isNaN(pid) && !isNaN(cpu)) {
            const proc = processes.get(pid);
            if (proc) {
              proc.cpu = cpu;
            }
          }
        }
      }

      if (this.options.enableHideDetection) {
        const hiddenPids = await this.detectHiddenProcesses(deviceId);
        for (const pid of hiddenPids) {
          const proc = processes.get(pid);
          if (proc) {
            proc.isHidden = true;
          }
        }
      }

      this.consecutiveErrors.set(deviceId, 0);
      
      return Array.from(processes.values()).sort((a, b) => b.cpu - a.cpu);
    } catch (error) {
      console.error('Failed to get process list:', error);
      
      const errors = (this.consecutiveErrors.get(deviceId) || 0) + 1;
      this.consecutiveErrors.set(deviceId, errors);
      
      if (errors >= this.MAX_CONSECUTIVE_ERRORS) {
        console.warn(`Too many errors for ${deviceId}, stopping monitoring`);
        this.stopMonitoring(deviceId);
      }
      
      return [];
    }
  }

  private async detectHiddenProcesses(deviceId: string): Promise<number[]> {
    try {
      const [psOutput, procOutput] = await Promise.all([
        this.adbBridge.executeRootCommand(deviceId, 'ps -A -o PID'),
        this.adbBridge.executeRootCommand(deviceId, 'ls /proc | grep -E "^[0-9]+$'),
      ]);

      const psPids = new Set<number>();
      const procPids = new Set<number>();

      for (const line of psOutput.stdout.split('\n').slice(1)) {
        const pid = parseInt(line.trim(), 10);
        if (!isNaN(pid)) {
          psPids.add(pid);
        }
      }

      for (const line of procOutput.stdout.split('\n')) {
        const pid = parseInt(line.trim(), 10);
        if (!isNaN(pid)) {
          procPids.add(pid);
        }
      }

      const hiddenPids: number[] = [];
      for (const pid of procPids) {
        if (!psPids.has(pid)) {
          hiddenPids.push(pid);
        }
      }

      return hiddenPids;
    } catch (error) {
      console.error('Failed to detect hidden processes:', error);
      return [];
    }
  }

  async detectHideMyApplist(deviceId: string): Promise<HideMyApplistDetection> {
    const methods: string[] = [];
    const hiddenApps: string[] = [];
    let confidence = 0;

    try {
      const [pmOutput, settingsOutput, propsOutput] = await Promise.all([
        this.adbBridge.executeRootCommand(deviceId, 'pm list packages -u'),
        this.adbBridge.executeRootCommand(deviceId, 'settings list secure 2>/dev/null | grep -i hide').catch(() => ({ stdout: '', stderr: '' }),
        this.adbBridge.executeRootCommand(deviceId, 'getprop | grep -E "(hide|lsposed|xposed)"').catch(() => ({ stdout: '', stderr: '' }),
      ]);

      const allPackages = pmOutput.stdout
        .split('\n')
        .map(line => line.replace('package:', '').trim())
        .filter(p => p);

      const visiblePackages = new Set<string>();
      try {
        const visibleOutput = await this.adbBridge.executeCommand(deviceId, 'pm list packages');
        for (const line of visibleOutput.stdout.split('\n')) {
          const pkg = line.replace('package:', '').trim();
          if (pkg) visiblePackages.add(pkg);
        }
      } catch (e) {
        console.error('Failed to get visible packages:', e);
      }

      for (const pkg of allPackages) {
        if (!visiblePackages.has(pkg)) {
          hiddenApps.push(pkg);
        }
      }

      if (hiddenApps.length > 0) {
        methods.push('pm_list_diff');
        confidence += 40;
      }

      if (settingsOutput.stdout.includes('hide') || settingsOutput.stdout.includes('Hide')) {
        methods.push('settings_secure');
        confidence += 20;
      }

      if (propsOutput.stdout.includes('lsposed') || propsOutput.stdout.includes('xposed')) {
        methods.push('xposed_framework');
        confidence += 30;
      }

      try {
        const hmaCheck = await this.adbBridge.executeRootCommand(deviceId,
          "ls /data/data/ | grep -E '(hide|applist|hma)' 2>/dev/null");
        if (hmaCheck.stdout.trim().length > 0) {
          methods.push('package_detection');
          confidence += 30;
        }
      } catch (e) {
        console.error('HMA package check failed:', e);
      }

      return {
        detected: confidence >= 50,
        hiddenApps,
        method: methods.join(', ') || 'unknown',
        confidence: Math.min(confidence, 100),
      };
    } catch (error) {
      console.error('Hide My Applist detection failed:', error);
      return {
        detected: false,
        hiddenApps: [],
        method: 'error',
        confidence: 0,
      };
    }
  }

  async getLSPosedModules(deviceId: string): Promise<LSPosedModule[]> {
    try {
      const modules: LSPosedModule[] = [];
      
      const lsposedConfig = await this.adbBridge.executeRootCommand(deviceId,
        "cat /data/adb/lspd/config/modules_config.json 2>/dev/null || cat /data/adb/modules/*/module.prop 2>/dev/null");
      
      if (lsposedConfig.stdout) {
        const lines = lsposedConfig.stdout.split('\n');
        let currentModule: Partial<LSPosedModule> = {};
        
        for (const line of lines) {
          if (line.startsWith('name=')) {
            if (currentModule.packageName) {
              modules.push(currentModule as LSPosedModule);
            }
            currentModule = {
              name: line.substring(5).trim(),
              enabled: true,
              version: '',
              description: '',
              packageName: '',
            };
          } else if (line.startsWith('version=')) {
            currentModule.version = line.substring(8).trim();
          } else if (line.startsWith('description=')) {
            currentModule.description = line.substring(12).trim();
          } else if (line.startsWith('package=')) {
            currentModule.packageName = line.substring(8).trim();
          }
        }
        
        if (currentModule.packageName) {
          modules.push(currentModule as LSPosedModule);
        }
      }

      try {
        const packageList = await this.adbBridge.executeRootCommand(deviceId,
          "pm list packages -f | grep -E '(lsposed|xposed|module)'");
        
        for (const line of packageList.stdout.split('\n')) {
          const match = line.match(/package:([^=]+)=(\S+)/);
          if (match && !modules.find(m => m.packageName === match[2])) {
            modules.push({
              name: match[2],
              packageName: match[2],
              version: 'Unknown',
              enabled: true,
              description: 'Detected Xposed/LSPosed module',
            });
          }
        }
      } catch (e) {
        console.error('Additional module detection failed:', e);
      }

      return modules;
    } catch (error) {
      console.error('Failed to get LSPosed modules:', error);
      return [];
    }
  }

  async toggleLSPosedModule(deviceId: string, packageName: string, enabled: boolean): Promise<boolean> {
    try {
      const cmd = enabled
        ? `cmd lsposed enable ${packageName}`
        : `cmd lsposed disable ${packageName}`;
      
      const result = await this.adbBridge.executeRootCommand(deviceId, cmd);
      return result.stdout.includes('success') || result.stdout.includes('Success');
    } catch (error) {
      console.error('Failed to toggle LSPosed module:', error);
      return false;
    }
  }

  async startMonitoring(deviceId: string, intervalMs?: number): Promise<void> {
    if (this.monitoringDevices.has(deviceId)) {
      return;
    }

    const interval = intervalMs || this.options.pollIntervalMs;
    
    const poll = async () => {
      try {
        const processes = await this.getProcessList(deviceId);
        this.emit('processListUpdate', deviceId, processes);
      } catch (error) {
        console.error('Process monitoring error:', error);
      }
    };

    await poll();
    const intervalId = setInterval(poll, interval);
    this.monitoringDevices.set(deviceId, { interval: intervalId, retryCount: 0 });
  }

  async stopMonitoring(deviceId: string): Promise<void> {
    const monitoring = this.monitoringDevices.get(deviceId);
    if (monitoring) {
      clearInterval(monitoring.interval);
      this.monitoringDevices.delete(deviceId);
    }
  }

  stop(): void {
    for (const deviceId of this.monitoringDevices.keys()) {
      this.stopMonitoring(deviceId);
    }
    this.removeAllListeners();
  }
}
