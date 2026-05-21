import React, { useEffect, useState } from 'react';
import { Button, Switch, Tag, Empty, Spin, message, Card } from 'antd';
import { ReloadOutlined, AppstoreOutlined, CheckCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';
import { useAppStore } from '../store/appStore';
import { LSPosedModule } from '../types';

interface LSPosedManagerProps {
  deviceId: string;
}

const LSPosedManager: React.FC<LSPosedManagerProps> = ({ deviceId }) => {
  const { lsposedModules, setLSPosedModules } = useAppStore();
  const [loading, setLoading] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  useEffect(() => {
    loadModules();
  }, [deviceId]);

  const loadModules = async () => {
    setLoading(true);
    try {
      const modules = await window.processMonitor.getLSPosedModules(deviceId);
      setLSPosedModules(modules);
    } catch (error) {
      message.error('加载模块列表失败');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleModule = async (module: LSPosedModule, enabled: boolean) => {
    setToggling(module.packageName);
    try {
      const success = await window.processMonitor.toggleLSPosedModule(deviceId, module.packageName, enabled);
      if (success) {
        setLSPosedModules(
          lsposedModules.map((m) =>
            m.packageName === module.packageName ? { ...m, enabled } : m
          )
        );
        message.success(`已${enabled ? '启用' : '禁用'}模块: ${module.name}`);
      } else {
        message.error('操作失败，请确保设备已Root');
      }
    } catch (error) {
      message.error('操作失败');
    } finally {
      setToggling(null);
    }
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '16px', background: '#1a1a2e', borderBottom: '1px solid #3d3d5c', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h3 style={{ margin: 0, color: '#e0e0e0' }}>
            <AppstoreOutlined style={{ marginRight: '8px' }} />
            LSPosed 模块管理
          </h3>
          <p style={{ margin: '8px 0 0 0', color: '#a0a0b0', fontSize: '13px' }}>
            管理设备上安装的 Xposed/LSPosed 模块
          </p>
        </div>
        <Button
          icon={<ReloadOutlined />}
          onClick={loadModules}
          loading={loading}
        >
          刷新
        </Button>
      </div>

      <div style={{ padding: '16px', overflowY: 'auto', flex: 1 }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px' }}>
            <Spin size="large" />
          </div>
        ) : lsposedModules.length === 0 ? (
          <Empty
            description="未检测到 LSPosed 模块"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            style={{ paddingTop: '60px' }}
          />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '12px' }}>
            {lsposedModules.map((module) => (
              <Card
                key={module.packageName}
                size="small"
                className="lsposed-module-card"
                style={{ background: '#1a1a2e', border: '1px solid #3d3d5c' }}
              >
                <div className="lsposed-module-header">
                  <span className="lsposed-module-name">{module.name}</span>
                  <Switch
                    checked={module.enabled}
                    onChange={(checked) => handleToggleModule(module, checked)}
                    loading={toggling === module.packageName}
                    checkedChildren={<CheckCircleOutlined />}
                    unCheckedChildren={<CloseCircleOutlined />}
                  />
                </div>
                <div style={{ color: '#a0a0b0', fontSize: '12px', marginBottom: '8px' }}>
                  {module.packageName}
                </div>
                {module.version && (
                  <Tag color="blue" style={{ marginBottom: '8px' }}>
                    v{module.version}
                  </Tag>
                )}
                <div className="lsposed-module-desc">
                  {module.description || '暂无描述'}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default LSPosedManager;
