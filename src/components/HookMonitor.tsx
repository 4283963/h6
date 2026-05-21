import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Table, Button, Tag, Empty, Input, Select, Space, Badge, Card, Modal, Form, Switch, message } from 'antd';
import { PlayCircleOutlined, StopOutlined, ClearOutlined, FilterOutlined, SettingOutlined } from '@ant-design/icons';
import { useAppStore } from '../store/appStore';
import { IHookLogEntry, IHookModuleConfig } from '../../types/global';

interface HookMonitorProps {
  deviceId: string;
}

interface FilterState {
  level: string;
  searchText: string;
  showSuccessOnly: boolean;
  showErrorsOnly: boolean;
}

const HookMonitor: React.FC<HookMonitorProps> = ({ deviceId }) => {
  const [hookLogs, setHookLogs] = useState<IHookLogEntry[]>([]);
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [configModalVisible, setConfigModalVisible] = useState(false);
  const [filters, setFilters] = useState<FilterState>({
    level: 'ALL',
    searchText: '',
    showSuccessOnly: false,
    showErrorsOnly: false,
  });
  const [form] = Form.useForm();
  const isDestroyedRef = useRef(false);

  const handleHookLogEntry = useCallback((_deviceId: string, entry: IHookLogEntry) => {
    if (_deviceId === deviceId && !isDestroyedRef.current) {
      setHookLogs(prev => [...prev.slice(-2000), entry]);
    }
  }, [deviceId]);

  useEffect(() => {
    if (isMonitoring) {
      window.adbBridge.onHookLogEntry(handleHookLogEntry);
      ensureLogcatRunning();
    }
    return () => {
      window.adbBridge.offHookLogEntry(handleHookLogEntry);
    };
  }, [isMonitoring, deviceId, handleHookLogEntry]);

  useEffect(() => {
    return () => {
      isDestroyedRef.current = true;
    };
  }, []);

  const ensureLogcatRunning = async () => {
    try {
      await window.adbBridge.startLogcat(deviceId);
    } catch (e) {
      console.error('Failed to start logcat:', e);
    }
  };

  const startMonitoring = () => {
    setIsMonitoring(true);
    message.success('Hook日志监控已启动');
  };

  const stopMonitoring = () => {
    setIsMonitoring(false);
    window.adbBridge.offHookLogEntry(handleHookLogEntry);
    message.info('Hook日志监控已停止');
  };

  const clearLogs = () => {
    setHookLogs([]);
    message.info('日志已清空');
  };

  const getLevelColor = (level: string): string => {
    const colors: Record<string, string> = {
      V: 'default',
      D: 'blue',
      I: 'green',
      W: 'orange',
      E: 'red',
      F: 'magenta',
    };
    return colors[level] || 'default';
  };

  const getHookTypeColor = (type?: string): string => {
    const colors: Record<string, string> = {
      before: 'blue',
      after: 'green',
      replace: 'orange',
    };
    return colors[type || ''] || 'default';
  };

  const shouldShowLog = (entry: IHookLogEntry): boolean => {
    const levelOrder = ['ALL', 'V', 'D', 'I', 'W', 'E', 'F'];
    const entryLevelIndex = levelOrder.indexOf(entry.level);
    const filterLevelIndex = levelOrder.indexOf(filters.level);
    
    if (filters.level !== 'ALL' && entryLevelIndex < filterLevelIndex) {
      return false;
    }
    
    if (filters.showSuccessOnly && !entry.isSuccess) {
      return false;
    }
    
    if (filters.showErrorsOnly && entry.isSuccess) {
      return false;
    }
    
    if (filters.searchText) {
      const searchLower = filters.searchText.toLowerCase();
      return (
        entry.message.toLowerCase().includes(searchLower) ||
        entry.className?.toLowerCase().includes(searchLower) ||
        entry.methodName?.toLowerCase().includes(searchLower) ||
        entry.packageName?.toLowerCase().includes(searchLower) ||
        entry.tag.toLowerCase().includes(searchLower)
      );
    }
    
    return true;
  };

  const filteredLogs = hookLogs.filter(shouldShowLog).reverse();

  const handleApplyModuleConfig = async (values: any) => {
    try {
      const config: IHookModuleConfig = {
        packageName: values.packageName,
        moduleName: values.moduleName,
        enabled: values.enabled,
        targetApps: values.targetApps ? values.targetApps.split(',').map((s: string) => s.trim()) : [],
        config: {
          hideRoot: values.hideRoot,
          hideMockLocation: values.hideMockLocation,
          ...values.customConfig ? JSON.parse(values.customConfig) : {},
        },
      };

      const result = await window.adbBridge.applyModuleAndRestart(deviceId, config, values.targetApp);
      
      if (result.configWritten) {
        message.success('配置已写入');
      }
      if (result.broadcastSent) {
        message.success('广播已发送');
      }
      if (result.appRestarted) {
        message.success('目标应用已重启');
      }
      
      setConfigModalVisible(false);
      form.resetFields();
    } catch (error) {
      message.error('操作失败: ' + (error as Error).message);
    }
  };

  const columns = [
    {
      title: '时间',
      dataIndex: 'timestamp',
      key: 'timestamp',
      width: 180,
      render: (ts: string) => <span style={{ color: '#6a6a8a', fontFamily: 'monospace' }}>{ts}</span>,
    },
    {
      title: '级别',
      dataIndex: 'level',
      key: 'level',
      width: 60,
      render: (level: string) => <Tag color={getLevelColor(level)}>{level}</Tag>,
    },
    {
      title: '状态',
      dataIndex: 'isSuccess',
      key: 'isSuccess',
      width: 60,
      render: (success: boolean) => (
        <Badge
          status={success ? 'success' : 'error'}
          text={success ? '成功' : '失败'}
        />
      ),
    },
    {
      title: 'Hook 类型',
      dataIndex: 'hookType',
      key: 'hookType',
      width: 80,
      render: (type?: string) => type ? <Tag color={getHookTypeColor(type)}>{type}</Tag> : '-',
    },
    {
      title: '包名',
      dataIndex: 'packageName',
      key: 'packageName',
      width: 150,
      render: (pkg?: string) => pkg ? <code>{pkg}</code> : '-',
    },
    {
      title: '类名',
      dataIndex: 'className',
      key: 'className',
      width: 200,
      render: (name?: string) => name ? <code style={{ color: '#2196f3' }}>{name}</code> : '-',
    },
    {
      title: '方法',
      dataIndex: 'methodName',
      key: 'methodName',
      width: 150,
      render: (name?: string) => name ? <code style={{ color: '#4caf50' }}>{name}</code> : '-',
    },
    {
      title: '消息',
      dataIndex: 'message',
      key: 'message',
      ellipsis: true,
      render: (msg: string, record: IHookLogEntry) => (
        <span
          style={{
            color: record.isSuccess ? '#e0e0e0' : '#ff6b6b',
            fontFamily: 'monospace',
            fontSize: '12px',
          }}
          title={msg}
        >
          {msg}
        </span>
      ),
    },
  ];

  const successCount = hookLogs.filter(l => l.isSuccess).length;
  const errorCount = hookLogs.filter(l => !l.isSuccess).length;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Card
        size="small"
        style={{
          background: '#1a1a2e',
          border: 'none',
          borderBottom: '1px solid #3d3d5c',
          borderRadius: 0,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, color: '#e0e0e0' }}>
              <SettingOutlined style={{ marginRight: '8px' }} />
              Hook 日志监控
            </h3>
            <p style={{ margin: '4px 0 0 0', color: '#a0a0b0', fontSize: '12px' }}>
              实时监控 Xposed/LSPosed 框架的 Hook 调用
            </p>
          </div>
          <Space>
            {isMonitoring ? (
              <Button
                danger
                icon={<StopOutlined />}
                onClick={stopMonitoring}
              >
                停止监控
              </Button>
            ) : (
              <Button
                type="primary"
                icon={<PlayCircleOutlined />}
                onClick={startMonitoring}
              >
                开始监控
              </Button>
            )}
            <Button
              icon={<ClearOutlined />}
              onClick={clearLogs}
            >
              清空
            </Button>
            <Button
              icon={<SettingOutlined />}
              onClick={() => setConfigModalVisible(true)}
            >
              配置模块
            </Button>
          </Space>
        </div>

        <div style={{ marginTop: '12px', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <Space>
            <Tag color="green">成功: {successCount}</Tag>
            <Tag color="red">失败: {errorCount}</Tag>
            <Tag color="blue">总计: {hookLogs.length}</Tag>
          </Space>
          
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <Select
              value={filters.level}
              onChange={(val) => setFilters({ ...filters, level: val })}
              size="small"
              style={{ width: 100 }}
              options={[
                { value: 'ALL', label: '全部' },
                { value: 'V', label: 'Verbose' },
                { value: 'D', label: 'Debug' },
                { value: 'I', label: 'Info' },
                { value: 'W', label: 'Warn' },
                { value: 'E', label: 'Error' },
              ]}
            />
            <Input
              placeholder="搜索..."
              value={filters.searchText}
              onChange={(e) => setFilters({ ...filters, searchText: e.target.value })}
              size="small"
              style={{ width: 200 }}
              prefix={<FilterOutlined />}
            />
            <Switch
              checkedChildren="仅成功"
              unCheckedChildren="全部"
              checked={filters.showSuccessOnly}
              onChange={(checked) => setFilters({ ...filters, showSuccessOnly: checked, showErrorsOnly: false })}
              size="small"
            />
            <Switch
              checkedChildren="仅失败"
              unCheckedChildren="全部"
              checked={filters.showErrorsOnly}
              onChange={(checked) => setFilters({ ...filters, showErrorsOnly: checked, showSuccessOnly: false })}
              size="small"
            />
          </div>
        </div>
      </Card>

      <div style={{ flex: 1, overflow: 'hidden' }}>
        {!isMonitoring && hookLogs.length === 0 ? (
          <Empty
            description="点击开始监控按钮查看 Hook 日志"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            style={{ paddingTop: '60px' }}
          />
        ) : (
          <Table
            columns={columns}
            dataSource={filteredLogs}
            rowKey={(record, index) => `${record.timestamp}-${index}`}
            size="small"
            pagination={{
              pageSize: 50,
              showSizeChanger: true,
              showTotal: (total) => `共 ${total} 条日志`,
            }}
            scroll={{ y: 'calc(100vh - 280px)', x: 1200 }}
            rowClassName={(record) => record.isSuccess ? '' : 'error-row'}
          />
        )}
      </div>

      <Modal
        title="配置 Hook 模块"
        open={configModalVisible}
        onCancel={() => setConfigModalVisible(false)}
        footer={null}
        width={600}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleApplyModuleConfig}
        >
          <Form.Item
            name="packageName"
            label="模块包名"
            rules={[{ required: true, message: '请输入模块包名' }]}
          >
            <Input placeholder="例如: com.example.hidemocklocation" />
          </Form.Item>

          <Form.Item
            name="moduleName"
            label="模块名称"
            rules={[{ required: true, message: '请输入模块名称' }]}
          >
            <Input placeholder="例如: Hide Mock Location" />
          </Form.Item>

          <Form.Item
            name="enabled"
            label="启用模块"
            valuePropName="checked"
            initialValue={true}
          >
            <Switch />
          </Form.Item>

          <Form.Item
            name="targetApps"
            label="目标应用包名 (逗号分隔)"
            rules={[{ required: true, message: '请输入目标应用' }]}
          >
            <Input placeholder="例如: com.target.app1,com.target.app2" />
          </Form.Item>

          <Form.Item
            name="targetApp"
            label="重启的目标应用"
            rules={[{ required: true, message: '请输入要重启的应用' }]}
          >
            <Input placeholder="例如: com.target.app1" />
          </Form.Item>

          <Form.Item name="hideRoot" label="隐藏 Root" valuePropName="checked" initialValue={true}>
            <Switch />
          </Form.Item>

          <Form.Item name="hideMockLocation" label="隐藏模拟位置" valuePropName="checked" initialValue={true}>
            <Switch />
          </Form.Item>

          <Form.Item name="customConfig" label="自定义配置 (JSON)">
            <Input.TextArea rows={3} placeholder='{"key": "value"}' />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                应用配置并重启
              </Button>
              <Button onClick={() => setConfigModalVisible(false)}>
                取消
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      <style>{`
        .error-row {
          background: rgba(255, 107, 107, 0.05) !important;
        }
        .error-row:hover > td {
          background: rgba(255, 107, 107, 0.1) !important;
        }
      `}</style>
    </div>
  );
};

export default HookMonitor;
