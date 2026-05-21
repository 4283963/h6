import React, { useEffect } from 'react';
import { Button, Tooltip, Modal, Input, message } from 'antd';
import { PlusOutlined, ReloadOutlined, UsbOutlined, WifiOutlined } from '@ant-design/icons';
import { useAppStore } from '../store/appStore';
import { Device } from '../types';

const DeviceSidebar: React.FC = () => {
  const { devices, selectedDeviceId, selectDevice, setDevices, addDevice, removeDevice } = useAppStore();
  const [connectModalVisible, setConnectModalVisible] = React.useState(false);
  const [host, setHost] = React.useState('');
  const [port, setPort] = React.useState('5555');

  useEffect(() => {
    loadDevices();
    setupDeviceListeners();
    return () => {
      window.adbBridge.offDeviceConnected(handleDeviceConnected);
      window.adbBridge.offDeviceDisconnected(handleDeviceDisconnected);
    };
  }, []);

  const loadDevices = async () => {
    try {
      const deviceList = await window.adbBridge.listDevices();
      setDevices(deviceList);
    } catch (error) {
      console.error('Failed to load devices:', error);
    }
  };

  const handleDeviceConnected = (device: Device) => {
    addDevice(device);
    message.success(`设备已连接: ${device.name}`);
  };

  const handleDeviceDisconnected = (deviceId: string) => {
    removeDevice(deviceId);
    message.info('设备已断开连接');
  };

  const setupDeviceListeners = () => {
    window.adbBridge.onDeviceConnected(handleDeviceConnected);
    window.adbBridge.onDeviceDisconnected(handleDeviceDisconnected);
  };

  const handleConnectWireless = async () => {
    if (!host) {
      message.error('请输入设备IP地址');
      return;
    }
    try {
      const success = await window.adbBridge.connectWireless(host, parseInt(port, 10));
      if (success) {
        message.success('无线连接成功');
        setConnectModalVisible(false);
        setHost('');
        setPort('5555');
        setTimeout(loadDevices, 1000);
      } else {
        message.error('连接失败，请检查设备和网络');
      }
    } catch (error) {
      message.error('连接失败');
    }
  };

  return (
    <div className="device-sidebar">
      <div className="sidebar-header">
        <span className="sidebar-title">设备列表</span>
        <Tooltip title="刷新">
          <Button
            type="text"
            icon={<ReloadOutlined />}
            onClick={loadDevices}
          />
        </Tooltip>
      </div>
      
      <Button
        className="connect-button"
        type="primary"
        icon={<PlusOutlined />}
        onClick={() => setConnectModalVisible(true)}
      >
        无线连接
      </Button>

      <div className="device-list">
        {devices.length === 0 ? (
          <div style={{ textAlign: 'center', color: '#6a6a8a', padding: '40px 20px' }}>
            <UsbOutlined style={{ fontSize: '48px', marginBottom: '12px', opacity: 0.5 }} />
            <div>暂无连接设备</div>
            <div style={{ fontSize: '12px', marginTop: '8px' }}>
              请通过USB或无线ADB连接设备
            </div>
          </div>
        ) : (
          devices.map((device) => (
            <div
              key={device.id}
              className={`device-item ${selectedDeviceId === device.id ? 'active' : ''}`}
              onClick={() => selectDevice(device.id)}
            >
              <div className="device-item-header">
                <span className="device-name">{device.name}</span>
                <div className="device-status">
                  {device.isWireless && (
                    <Tooltip title="无线连接">
                      <WifiOutlined style={{ color: '#2196f3' }} />
                    </Tooltip>
                  )}
                  {!device.isWireless && (
                    <Tooltip title="USB连接">
                      <UsbOutlined style={{ color: '#4caf50' }} />
                    </Tooltip>
                  )}
                  <span className="status-badge online" title="在线" />
                  {device.isRooted && <span className="status-badge rooted" title="已Root" />}
                  {device.hasTermux && <span className="status-badge termux" title="已安装Termux" />}
                </div>
              </div>
              <div className="device-meta">
                {device.model} · Android {device.androidVersion}
              </div>
              <div className="device-meta" style={{ marginTop: '4px' }}>
                {device.id}
              </div>
            </div>
          ))
        )}
      </div>

      <Modal
        title="无线连接设备"
        open={connectModalVisible}
        onOk={handleConnectWireless}
        onCancel={() => setConnectModalVisible(false)}
        okText="连接"
        cancelText="取消"
      >
        <Input
          placeholder="设备IP地址"
          value={host}
          onChange={(e) => setHost(e.target.value)}
          style={{ marginBottom: '12px' }}
        />
        <Input
          placeholder="端口号"
          value={port}
          onChange={(e) => setPort(e.target.value)}
        />
      </Modal>
    </div>
  );
};

export default DeviceSidebar;
