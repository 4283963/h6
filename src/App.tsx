import React from 'react';
import { Layout, Tabs, Empty } from 'antd';
import {
  TerminalOutlined,
  FileTextOutlined,
  AppstoreOutlined,
  DashboardOutlined,
  BarChartOutlined,
  BugOutlined,
} from '@ant-design/icons';
import { useAppStore } from './store/appStore';
import DeviceSidebar from './components/DeviceSidebar';
import TerminalComponent from './components/TerminalComponent';
import LogcatViewer from './components/LogcatViewer';
import ProcessMonitorComponent from './components/ProcessMonitorComponent';
import ScriptUploader from './components/ScriptUploader';
import LSPosedManager from './components/LSPosedManager';
import HookMonitor from './components/HookMonitor';

const { Header, Content } = Layout;

const App: React.FC = () => {
  const { selectedDeviceId, activeTab, setActiveTab } = useAppStore();

  const tabItems = [
    {
      key: 'terminal',
      label: (
        <span>
          <TerminalOutlined />
          Termux 终端
        </span>
      ),
      children: selectedDeviceId ? (
        <TerminalComponent deviceId={selectedDeviceId} />
      ) : (
        <EmptyDevice />
      ),
    },
    {
      key: 'logcat',
      label: (
        <span>
          <FileTextOutlined />
          Logcat
        </span>
      ),
      children: selectedDeviceId ? (
        <LogcatViewer deviceId={selectedDeviceId} />
      ) : (
        <EmptyDevice />
      ),
    },
    {
      key: 'processes',
      label: (
        <span>
          <BarChartOutlined />
          进程监控
        </span>
      ),
      children: selectedDeviceId ? (
        <ProcessMonitorComponent deviceId={selectedDeviceId} />
      ) : (
        <EmptyDevice />
      ),
    },
    {
      key: 'scripts',
      label: (
        <span>
          <DashboardOutlined />
          脚本管理
        </span>
      ),
      children: selectedDeviceId ? (
        <ScriptUploader deviceId={selectedDeviceId} />
      ) : (
        <EmptyDevice />
      ),
    },
    {
      key: 'lsposed',
      label: (
        <span>
          <AppstoreOutlined />
          LSPosed 模块
        </span>
      ),
      children: selectedDeviceId ? (
        <LSPosedManager deviceId={selectedDeviceId} />
      ) : (
        <EmptyDevice />
      ),
    },
    {
      key: 'hookmonitor',
      label: (
        <span>
          <BugOutlined />
          Hook 监控
        </span>
      ),
      children: selectedDeviceId ? (
        <HookMonitor deviceId={selectedDeviceId} />
      ) : (
        <EmptyDevice />
      ),
    },
  ];

  return (
    <div className="app-container">
      <Header
        style={{
          background: '#1a1a2e',
          borderBottom: '1px solid #3d3d5c',
          padding: '0 24px',
          display: 'flex',
          alignItems: 'center',
          height: '56px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span
            style={{
              fontSize: '20px',
              fontWeight: 600,
              color: '#e0e0e0',
            }}
          >
            Android Test Workbench
          </span>
          <span
            style={{
              fontSize: '12px',
              color: '#6a6a8a',
              background: '#252542',
              padding: '2px 8px',
              borderRadius: '4px',
            }}
          >
            v1.0.0
          </span>
        </div>
        <div style={{ marginLeft: 'auto', color: '#a0a0b0', fontSize: '13px' }}>
          {selectedDeviceId ? (
            <span>
              已连接设备: <span style={{ color: '#4caf50' }}>{selectedDeviceId}</span>
            </span>
          ) : (
            <span style={{ color: '#ff9800' }}>未选择设备</span>
          )}
        </div>
      </Header>

      <div className="app-main">
        <DeviceSidebar />

        <div className="content-area">
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            items={tabItems}
            style={{ height: '100%', display: 'flex', flexDirection: 'column' }}
            itemsDraggable={false}
            size="large"
          />
        </div>
      </div>
    </div>
  );
};

const EmptyDevice: React.FC = () => (
  <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <Empty
      description="请先从左侧选择一个设备"
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      style={{ color: '#6a6a8a' }}
    />
  </div>
);

export default App;
