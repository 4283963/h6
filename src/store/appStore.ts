import { create } from 'zustand';
import { Device, Process, LSPosedModule, TermuxSession, HideMyApplistDetection, LogcatLine, ScriptFile } from '../types';

interface AppState {
  devices: Device[];
  selectedDeviceId: string | null;
  termuxSessions: Map<string, TermuxSession>;
  activeSessionId: string | null;
  processList: Process[];
  lsposedModules: LSPosedModule[];
  hideMyApplistDetection: HideMyApplistDetection | null;
  logcatLines: LogcatLine[];
  isLogcatRunning: boolean;
  isMonitoringProcesses: boolean;
  scripts: ScriptFile[];
  activeTab: string;
  
  setDevices: (devices: Device[]) => void;
  addDevice: (device: Device) => void;
  removeDevice: (deviceId: string) => void;
  selectDevice: (deviceId: string | null) => void;
  
  setActiveSessionId: (sessionId: string | null) => void;
  addTermuxSession: (session: TermuxSession) => void;
  removeTermuxSession: (sessionId: string) => void;
  
  setProcessList: (processes: Process[]) => void;
  setLSPosedModules: (modules: LSPosedModule[]) => void;
  setHideMyApplistDetection: (detection: HideMyApplistDetection | null) => void;
  
  addLogcatLine: (line: LogcatLine) => void;
  clearLogcat: () => void;
  setLogcatRunning: (running: boolean) => void;
  setMonitoringProcesses: (monitoring: boolean) => void;
  
  addScript: (script: ScriptFile) => void;
  removeScript: (path: string) => void;
  
  setActiveTab: (tab: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  devices: [],
  selectedDeviceId: null,
  termuxSessions: new Map(),
  activeSessionId: null,
  processList: [],
  lsposedModules: [],
  hideMyApplistDetection: null,
  logcatLines: [],
  isLogcatRunning: false,
  isMonitoringProcesses: false,
  scripts: [],
  activeTab: 'terminal',

  setDevices: (devices) => set({ devices }),
  addDevice: (device) => set((state) => ({
    devices: [...state.devices, device],
  })),
  removeDevice: (deviceId) => set((state) => ({
    devices: state.devices.filter((d) => d.id !== deviceId),
    selectedDeviceId: state.selectedDeviceId === deviceId ? null : state.selectedDeviceId,
  })),
  selectDevice: (deviceId) => set({ selectedDeviceId: deviceId }),

  setActiveSessionId: (sessionId) => set({ activeSessionId: sessionId }),
  addTermuxSession: (session) => set((state) => {
    const newSessions = new Map(state.termuxSessions);
    newSessions.set(session.sessionId, session);
    return { termuxSessions: newSessions };
  }),
  removeTermuxSession: (sessionId) => set((state) => {
    const newSessions = new Map(state.termuxSessions);
    newSessions.delete(sessionId);
    return {
      termuxSessions: newSessions,
      activeSessionId: state.activeSessionId === sessionId ? null : state.activeSessionId,
    };
  }),

  setProcessList: (processes) => set({ processList: processes }),
  setLSPosedModules: (modules) => set({ lsposedModules: modules }),
  setHideMyApplistDetection: (detection) => set({ hideMyApplistDetection: detection }),

  addLogcatLine: (line) => set((state) => ({
    logcatLines: [...state.logcatLines.slice(-5000), line],
  })),
  clearLogcat: () => set({ logcatLines: [] }),
  setLogcatRunning: (running) => set({ isLogcatRunning: running }),
  setMonitoringProcesses: (monitoring) => set({ isMonitoringProcesses: monitoring }),

  addScript: (script) => set((state) => ({
    scripts: [...state.scripts.filter((s) => s.path !== script.path), script],
  })),
  removeScript: (path) => set((state) => ({
    scripts: state.scripts.filter((s) => s.path !== path),
  })),

  setActiveTab: (tab) => set({ activeTab: tab }),
}));
