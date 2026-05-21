import React, { useEffect } from 'react';
import { Table, Button, Space, Tag, Switch, message, Progress } from 'antd';
import { PlayCircleOutlined, StopOutlined, ScanOutlined, EyeInvisibleOutlined } from '@ant-design/icons';
import { useAppStore } from '../store/appStore';
import { Process } from '../types';

interface ProcessMonitorProps {
  deviceId: string;
}

const ProcessMonitorComponent: React.FC<ProcessMonitorProps> = ({ deviceId }) => {
  const { processList, setProcessList, isMonitoringProcesses, setMonitoringProcesses, setHideMyApplistDetection } = useAppStore();
  const [hmaDetection, setHmaDetection] = React.useState<any>(null);
  const [scanning, setScanning] = React.useState(false);

  useEffect(() => {
    loadProcessList();
    if (isMonitoringProcesses) {
      startMonitoring();
    }
    return () => {
      if (isMonitoringProcesses) {
        stopMonitoring();
      }
      window.processMonitor.offProcessListUpdate(handleProcessListUpdate);
    };
  }, [deviceId]);

  const handleProcessListUpdate = (_deviceId: string, processes: Process[]) => {
    if (_deviceId === deviceId) {
      setProcessList(processes);
    }
  };

  const loadProcessList = async () => {
    try {
      const processes = await window.processMonitor.getProcessList(deviceId);
      setProcessList(processes);
    } catch (error) {
      console.error('Failed to load process list:', error);
    }
  };

  const startMonitoring = async () => {
    try {
      window.processMonitor.onProcessListUpdate(handleProcessListUpdate);
      await window.processMonitor.startMonitoring(deviceId, 2000);
      setMonitoringProcesses(true);
      message.success('进程监控已启动');
    } catch (error) {
      message.error('启动进程监控失败');
    }
  };

  const stopMonitoring = async () => {
    try {
      await window.processMonitor.stopMonitoring(deviceId);
      window.processMonitor.offProcessListUpdate(handleProcessListUpdate);
      setMonitoringProcesses(false);
      message.info('进程监控已停止');
    } catch (error) {
      message.error('停止进程监控失败');
    }
  };

  const scanHideMyApplist = async () => {
    setScanning(true);
    try {
      const result = await window.processMonitor.detectHideMyApplist(deviceId);
      setHmaDetection(result);
      setHideMyApplistDetection(result);
      
      if (result.detected) {
        message.warning(`检测到隐藏应用列表，置信度: ${result.confidence}%`);
      } else {
        message.success('未检测到隐藏应用列表');
      }
    } catch (error) {
      message.error('扫描失败');
    } finally {
      setScanning(false);
    }
  };

  const formatMemory = (kb: number): string => {
    if (kb >= 1048576) return `${(kb / 1048576).toFixed(1)} GB`;
    if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
    return `${kb} KB`;
  };

  const columns = [
    {
      title: 'PID',
      dataIndex: 'pid',
      key: 'pid',
      width: 80,
      render: (pid: number) => <code>{pid}</code>,
    },
    {
      title: '进程名',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, record: Process) => (
        <Space>
          {name}
          {record.isHidden && (
            <Tag icon={<EyeInvisibleOutlined />} color="orange">
              已隐藏
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: 'UID',
      dataIndex: 'uid',
      key: 'uid',
      width: 120,
    },
    {
      title: 'CPU',
      dataIndex: 'cpu',
      key: 'cpu',
      width: 120,
      render: (cpu: number) => (
        <Progress
          percent={Math.min(cpu, 100)}
          size="small"
          format={(val) => `${val?.toFixed(1)}%`}
          strokeColor={cpu > 50 ? '#ff4d4f' : cpu > 20 ? '#faad14' : '#52c41a'}
        />
      ),
    },
    {
      title: '内存',
      dataIndex: 'memory',
      key: 'memory',
      width: 120,
      render: (memory: number) => formatMemory(memory),
    },
  ];

  return (
    <div className="process-table-container">
      <div className="process-toolbar">
        <Space>
          {!isMonitoringProcesses ? (
            <Button
              type="primary"
              icon={<PlayCircleOutlined />}
              onClick={startMonitoring}
            >
              实时监控
            </Button>
          ) : (
            <Button
              danger
              icon={<StopOutlined />}
              onClick={stopMonitoring}
            >
              停止监控
            </Button>
          )}
          <Button onClick={loadProcessList}>刷新</Button>
          <Button
            icon={<ScanOutlined />}
            onClick={scanHideMyApplist}
            loading={scanning}
          >
            检测Hide My Applist
          </Button>
        </Space>
        <Space>
          {processList.length > 0 && (
            <Tag color="blue">共 {processList.length} 个进程</Tag>
          )}
          {processList.filter((p) => p.isHidden).length > 0 && (
            <Tag color="orange">
              <EyeInvisibleOutlined /> {processList.filter((p) => p.isHidden).length} 个隐藏进程
            </Tag>
          )}
        </Space>
      </div>

      {hmaDetection && (
        <div className="hma-detection-panel">
          <div className="hma-detection-result">
            <span className={`detection-status ${hmaDetection.detected ? 'detected' : 'clean'}`}>
              {hmaDetection.detected ? '⚠️ 检测到隐藏' : '✓ 未检测到'}
            </span>
            <div style={{ flex: 1 }}>
              <div style={{ marginBottom: '4px' }}>
                置信度: <strong>{hmaDetection.confidence}%</strong>
              </div>
              <div className="confidence-bar">
                <div
                  className={`confidence-fill ${hmaDetection.confidence >= 50 ? 'high' : 'low'}`}
                  style={{ width: `${hmaDetection.confidence}%` }}
                />
              </div>
            </div>
          </div>
          {hmaDetection.method && (
            <div style={{ color: '#a0a0b0', fontSize: '13px', marginBottom: '8px' }}>
              检测方法: {hmaDetection.method}
            </div>
          )}
          {hmaDetection.hiddenApps && hmaDetection.hiddenApps.length > 0 && (
            <div>
              <div style={{ marginBottom: '8px', fontWeight: 500 }}>发现的隐藏应用:</div>
              <Space wrap>
                {hmaDetection.hiddenApps.map((app: string, idx: number) => (
                  <Tag key={idx} color="orange">{app}</Tag>
                ))}
              </Space>
            </div>
          )}
        </div>
      )}

      <Table
        columns={columns}
        dataSource={processList}
        rowKey="pid"
        size="small"
        pagination={{
          pageSize: 20,
          showSizeChanger: true,
          showTotal: (total) => `共 ${total} 个进程`,
        }}
        scroll={{ y: 'calc(100vh - 380px)' }}
      />
    </div>
  );
};

export default ProcessMonitorComponent;
