import React, { useEffect, useRef, useState } from 'react';
import { Button, Input, Select, Empty } from 'antd';
import { PlayCircleOutlined, StopOutlined, ClearOutlined, FilterOutlined } from '@ant-design/icons';
import { useAppStore } from '../store/appStore';
import { LogcatLine } from '../types';

interface LogcatViewerProps {
  deviceId: string;
}

const LogcatViewer: React.FC<LogcatViewerProps> = ({ deviceId }) => {
  const { logcatLines, addLogcatLine, clearLogcat, isLogcatRunning, setLogcatRunning } = useAppStore();
  const [filterText, setFilterText] = useState('');
  const [filterLevel, setFilterLevel] = useState<string>('V');
  const logContainerRef = useRef<HTMLDivElement>(null);
  const autoScrollRef = useRef(true);

  useEffect(() => {
    if (isLogcatRunning) {
      window.adbBridge.onLogcatOutput(handleLogcatOutput);
    }
    return () => {
      window.adbBridge.offLogcatOutput(handleLogcatOutput);
      if (isLogcatRunning) {
        stopLogcat();
      }
    };
  }, [isLogcatRunning, deviceId]);

  useEffect(() => {
    if (autoScrollRef.current && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logcatLines]);

  const parseLogcatLine = (rawLine: string): LogcatLine | null => {
    const regex = /^(\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}\.\d{3})\s+(\d+)\s+\d+\s+([VDIWEF])\s+([^:]+):\s+(.*)$/;
    const match = rawLine.match(regex);
    
    if (match) {
      return {
        timestamp: match[1],
        level: match[3] as LogcatLine['level'],
        pid: parseInt(match[2], 10),
        tag: match[4].trim(),
        message: match[5],
      };
    }
    return null;
  };

  const handleLogcatOutput = (_deviceId: string, line: string) => {
    if (_deviceId === deviceId) {
      const parsed = parseLogcatLine(line);
      if (parsed) {
        addLogcatLine(parsed);
      }
    }
  };

  const startLogcat = async () => {
    try {
      await window.adbBridge.startLogcat(deviceId);
      setLogcatRunning(true);
    } catch (error) {
      console.error('Failed to start logcat:', error);
    }
  };

  const stopLogcat = async () => {
    try {
      await window.adbBridge.stopLogcat(deviceId);
      setLogcatRunning(false);
    } catch (error) {
      console.error('Failed to stop logcat:', error);
    }
  };

  const getLevelClass = (level: string): string => {
    switch (level) {
      case 'V': return 'verbose';
      case 'D': return 'debug';
      case 'I': return 'info';
      case 'W': return 'warn';
      case 'E': return 'error';
      case 'F': return 'fatal';
      default: return 'verbose';
    }
  };

  const levelOrder = ['V', 'D', 'I', 'W', 'E', 'F'];
  
  const shouldShowLine = (line: LogcatLine): boolean => {
    const levelMatch = levelOrder.indexOf(line.level) >= levelOrder.indexOf(filterLevel);
    const textMatch = !filterText || 
      line.tag.toLowerCase().includes(filterText.toLowerCase()) ||
      line.message.toLowerCase().includes(filterText.toLowerCase());
    return levelMatch && textMatch;
  };

  const filteredLines = logcatLines.filter(shouldShowLine);

  return (
    <div className="logcat-container">
      <div className="logcat-filters">
        {!isLogcatRunning ? (
          <Button
            type="primary"
            icon={<PlayCircleOutlined />}
            onClick={startLogcat}
            size="small"
          >
            开始捕获
          </Button>
        ) : (
          <Button
            danger
            icon={<StopOutlined />}
            onClick={stopLogcat}
            size="small"
          >
            停止捕获
          </Button>
        )}
        <Button
          icon={<ClearOutlined />}
          onClick={clearLogcat}
          size="small"
        >
          清空
        </Button>
        <Select
          value={filterLevel}
          onChange={setFilterLevel}
          size="small"
          style={{ width: 100 }}
          options={[
            { value: 'V', label: 'Verbose' },
            { value: 'D', label: 'Debug' },
            { value: 'I', label: 'Info' },
            { value: 'W', label: 'Warn' },
            { value: 'E', label: 'Error' },
            { value: 'F', label: 'Fatal' },
          ]}
        />
        <Input
          placeholder="过滤标签或消息..."
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          size="small"
          style={{ width: 200 }}
          prefix={<FilterOutlined />}
        />
        <div style={{ marginLeft: 'auto', color: '#a0a0b0', fontSize: '12px' }}>
          {filteredLines.length} 行日志
        </div>
      </div>
      <div
        className="logcat-output"
        ref={logContainerRef}
        onScroll={() => {
          if (logContainerRef.current) {
            const { scrollTop, scrollHeight, clientHeight } = logContainerRef.current;
            autoScrollRef.current = scrollTop + clientHeight >= scrollHeight - 50;
          }
        }}
      >
        {filteredLines.length === 0 ? (
          <Empty
            description={isLogcatRunning ? '等待日志输出...' : '点击开始捕获按钮'}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            style={{ paddingTop: '60px' }}
          />
        ) : (
          filteredLines.map((line, index) => (
            <div key={index} className={`logcat-line ${getLevelClass(line.level)}`}>
              <span style={{ color: '#6a6a8a' }}>{line.timestamp}</span>
              <span style={{ color: '#4caf50', marginLeft: '8px' }}>{line.level}</span>
              <span style={{ color: '#ff9800', marginLeft: '8px' }}>[{line.tag}]</span>
              <span style={{ marginLeft: '8px' }}>{line.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default LogcatViewer;
