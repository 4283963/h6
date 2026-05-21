import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'path';
import { AdbBridge } from './modules/adb-bridge';
import { ProcessMonitor } from './modules/process-monitor';
import { registerIpcHandlers } from './ipc-handlers';

let mainWindow: BrowserWindow | null = null;
let adbBridge: AdbBridge | null = null;
let processMonitor: ProcessMonitor | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1200,
    minHeight: 700,
    backgroundColor: '#1a1a2e',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    frame: true,
    titleBarStyle: 'default',
    show: false,
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  adbBridge = new AdbBridge();
  processMonitor = new ProcessMonitor(adbBridge);
  
  registerIpcHandlers(adbBridge, processMonitor);
  
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (adbBridge) {
    adbBridge.dispose();
  }
  if (processMonitor) {
    processMonitor.stop();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (adbBridge) {
    adbBridge.dispose();
  }
  if (processMonitor) {
    processMonitor.stop();
  }
});
