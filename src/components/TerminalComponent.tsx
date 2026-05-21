import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import 'xterm/css/xterm.css';
import { Button, Tooltip, message, Empty, Alert } from 'antd';
import { PlayCircleOutlined, StopOutlined, ReloadOutlined, WarningOutlined } from '@ant-design/icons';
import { useAppStore } from '../store/appStore';

interface TerminalComponentProps {
  deviceId: string;
}

const TerminalComponent: React.FC<TerminalComponentProps> = ({ deviceId }) => {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'idle' | 'connecting' | 'connected' | 'error' | 'disconnected'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const consecutiveErrorsRef = useRef(0);
  const isDestroyedRef = useRef(false);
  const { addTermuxSession, removeTermuxSession } = useAppStore();

  const handleTermuxOutput = useCallback((sessId: string, data: string) => {
    if (sessId === sessionId && xtermRef.current && !isDestroyedRef.current) {
      try {
        xtermRef.current.write(data);
        consecutiveErrorsRef.current = 0;
      } catch (e) {
        console.error('Terminal write error:', e);
        consecutiveErrorsRef.current++;
        
        if (consecutiveErrorsRef.current > 10) {
          console.error('Too many terminal errors, forcing disconnect');
          handleForcedDisconnect('Terminal write failure');
        }
      }
    }
  }, [sessionId]);

  const handleSessionClosed = useCallback((sessId: string) => {
    if (sessId === sessionId) {
      setConnectionStatus('disconnected');
      setIsConnected(false);
      setErrorMessage('Session was closed by remote');
    }
  }, [sessionId]);

  useEffect(() => {
    if (terminalRef.current && !xtermRef.current) {
      initTerminal();
    }
    return () => {
      isDestroyedRef.current = true;
      cleanupSession();
      if (xtermRef.current) {
        xtermRef.current.dispose();
        xtermRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const handleResize = () => {
      if (fitAddonRef.current && isConnected) {
        try {
          fitAddonRef.current.fit();
        } catch (e) {
          console.error('Fit error:', e);
        }
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isConnected]);

  useEffect(() => {
    if (isConnected && sessionId) {
      window.adbBridge.onTermuxOutput(handleTermuxOutput);
    }
    return () => {
      window.adbBridge.offTermuxOutput(handleTermuxOutput);
    };
  }, [isConnected, sessionId, handleTermuxOutput]);

  const initTerminal = () => {
    if (!terminalRef.current) return;

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 14,
      fontFamily: '"SF Mono", "Monaco", "Inconsolata", "Fira Mono", monospace',
      theme: {
        background: '#000000',
        foreground: '#e0e0e0',
        cursor: '#ffffff',
        selectionBackground: '#444477',
        black: '#000000',
        red: '#e06c75',
        green: '#98c379',
        yellow: '#d19a66',
        blue: '#61afef',
        magenta: '#c678dd',
        cyan: '#56b6c2',
        white: '#d0d0d0',
        brightBlack: '#808080',
        brightRed: '#ff6b6b',
        brightGreen: '#51cf66',
        brightYellow: '#ffd43b',
        brightBlue: '#74c0fc',
        brightMagenta: '#da77f2',
        brightCyan: '#63e6be',
        brightWhite: '#ffffff',
      },
      allowTransparency: true,
      convertEol: true,
      scrollback: 5000,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    
    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    term.open(terminalRef.current);
    
    term.onData((data) => {
      if (sessionId && isConnected && !isDestroyedRef.current) {
        try {
          window.adbBridge.sendToTermux(sessionId, data);
        } catch (e) {
          console.error('Send to termux error:', e);
          handleWriteError(e as Error);
        }
      }
    });

    term.onTitleChange((title) => {
      if (!isDestroyedRef.current) {
        console.log('Terminal title:', title);
      }
    });

    setTimeout(() => {
      if (fitAddonRef.current && !isDestroyedRef.current) {
        try {
          fitAddonRef.current.fit();
        } catch (e) {
          console.error('Initial fit error:', e);
        }
      }
    }, 100);
  };

  const handleWriteError = (error: Error) => {
    consecutiveErrorsRef.current++;
    console.error(`Write error ${consecutiveErrorsRef.current}:`, error.message);

    if (error.message.includes('EPIPE') || error.message.includes('not active')) {
      handleForcedDisconnect('Pipe broken (EPIPE)');
    } else if (consecutiveErrorsRef.current > 5) {
      handleForcedDisconnect('Too many consecutive errors');
    }
  };

  const handleForcedDisconnect = (reason: string) => {
    if (isDestroyedRef.current) return;
    
    console.warn(`Forced disconnect: ${reason}`);
    setConnectionStatus('error');
    setErrorMessage(reason);
    setIsConnected(false);
    
    if (xtermRef.current) {
      xtermRef.current.writeln(`\r\n\x1b[31m[ERROR] ${reason}\x1b[0m`);
      xtermRef.current.writeln('\x1b[33m[Connection lost. Please reconnect.]\x1b[0m');
    }

    cleanupSession();
  };

  const startSession = async () => {
    if (isDestroyedRef.current) return;
    
    setConnectionStatus('connecting');
    setErrorMessage(null);
    consecutiveErrorsRef.current = 0;

    if (xtermRef.current) {
      xtermRef.current.clear();
      xtermRef.current.writeln('\x1b[33m[Connecting to Termux...]\x1b[0m');
    }

    try {
      const session = await window.adbBridge.createTermuxSession(deviceId);
      
      if (isDestroyedRef.current) {
        window.adbBridge.closeTermuxSession(session.sessionId);
        return;
      }

      setSessionId(session.sessionId);
      setIsConnected(true);
      setConnectionStatus('connected');
      addTermuxSession(session);
      
      if (xtermRef.current) {
        xtermRef.current.writeln('\x1b[32m✓ Connected to Termux shell\x1b[0m');
        xtermRef.current.writeln('Type commands below...\r\n');
      }
    } catch (error) {
      if (isDestroyedRef.current) return;
      
      const errMsg = (error as Error).message;
      setConnectionStatus('error');
      setErrorMessage(errMsg);
      
      if (xtermRef.current) {
        xtermRef.current.writeln(`\r\n\x1b[31m[ERROR] ${errMsg}\x1b[0m`);
      }
      
      message.error('无法创建Termux会话，请确保设备已Root且安装了Termux');
      console.error('Session error:', error);
    }
  };

  const stopSession = async () => {
    if (sessionId) {
      try {
        await window.adbBridge.closeTermuxSession(sessionId);
      } catch (e) {
        console.error('Error closing session:', e);
      }
      
      window.adbBridge.offTermuxOutput(handleTermuxOutput);
      removeTermuxSession(sessionId);
      setSessionId(null);
      setIsConnected(false);
      setConnectionStatus('idle');
      
      if (xtermRef.current) {
        xtermRef.current.writeln('\r\n\x1b[33m[Session disconnected by user]\x1b[0m');
      }
    }
  };

  const clearTerminal = () => {
    if (xtermRef.current) {
      xtermRef.current.clear();
    }
  };

  const cleanupSession = () => {
    if (sessionId) {
      try {
        window.adbBridge.offTermuxOutput(handleTermuxOutput);
        window.adbBridge.closeTermuxSession(sessionId).catch(() => {});
        removeTermuxSession(sessionId);
      } catch (e) {
        console.error('Cleanup error:', e);
      }
    }
    setSessionId(null);
    setIsConnected(false);
  };

  const getStatusDisplay = () => {
    switch (connectionStatus) {
      case 'connected':
        return <span style={{ color: '#4caf50', fontSize: '12px' }}>● 已连接</span>;
      case 'connecting':
        return <span style={{ color: '#2196f3', fontSize: '12px' }}>● 连接中...</span>;
      case 'error':
        return <span style={{ color: '#f44336', fontSize: '12px' }}>● 错误</span>;
      case 'disconnected':
        return <span style={{ color: '#ff9800', fontSize: '12px' }}>● 已断开</span>;
      default:
        return <span style={{ color: '#a0a0b0', fontSize: '12px' }}>○ 未连接</span>;
    }
  };

  return (
    <div className="terminal-container">
      <div className="terminal-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontWeight: 600 }}>Termux 终端</span>
          {getStatusDisplay()}
        </div>
        <div>
          {!isConnected && connectionStatus !== 'connecting' ? (
            <Button
              type="primary"
              icon={<PlayCircleOutlined />}
              onClick={startSession}
              size="small"
              loading={connectionStatus === 'connecting'}
            >
              连接Termux
            </Button>
          ) : isConnected ? (
            <>
              <Tooltip title="清屏">
                <Button
                  icon={<ReloadOutlined />}
                  onClick={clearTerminal}
                  size="small"
                  style={{ marginRight: '8px' }}
                />
              </Tooltip>
              <Button
                danger
                icon={<StopOutlined />}
                onClick={stopSession}
                size="small"
              >
                断开
              </Button>
            </>
          ) : (
            <Button
              type="primary"
              icon={<PlayCircleOutlined />}
              onClick={startSession}
              size="small"
              loading
            >
              连接中...
            </Button>
          )}
        </div>
      </div>

      {errorMessage && (
        <Alert
          message="连接错误"
          description={errorMessage}
          type="error"
          showIcon
          closable
          onClose={() => setErrorMessage(null)}
          style={{ margin: '8px' }}
        />
      )}

      <div className="terminal-wrapper">
        {!isConnected && connectionStatus === 'idle' && !xtermRef.current && (
          <Empty
            description="点击上方按钮连接Termux终端"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            style={{ paddingTop: '60px', color: '#6a6a8a' }}
          />
        )}
        <div ref={terminalRef} style={{ width: '100%', height: '100%' }} />
      </div>
    </div>
  );
};

export default TerminalComponent;
