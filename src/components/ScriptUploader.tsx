import React, { useState } from 'react';
import { Button, Upload, message, List, Progress, Tag, Modal } from 'antd';
import { UploadOutlined, PlayCircleOutlined, DeleteOutlined, FileTextOutlined } from '@ant-design/icons';
import { useAppStore } from '../store/appStore';
import { ScriptFile } from '../types';

const { Dragger } = Upload;

interface ScriptUploaderProps {
  deviceId: string;
  onExecute?: (remotePath: string) => void;
}

const ScriptUploader: React.FC<ScriptUploaderProps> = ({ deviceId, onExecute }) => {
  const { scripts, addScript, removeScript } = useAppStore();
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const handleFileUpload = async (file: File) => {
    if (!file.name.endsWith('.sh')) {
      message.error('只能上传 .sh 脚本文件');
      return false;
    }

    setUploading(true);
    setUploadProgress(0);

    try {
      const filePath = (file as any).path || file.name;
      const remotePath = await window.adbBridge.pushScript(deviceId, filePath);
      
      const scriptFile: ScriptFile = {
        name: file.name,
        path: remotePath,
        size: file.size,
        lastModified: file.lastModified,
      };
      
      addScript(scriptFile);
      message.success(`脚本已上传至: ${remotePath}`);
      setUploadProgress(100);
    } catch (error) {
      message.error('上传失败: ' + (error as Error).message);
    } finally {
      setUploading(false);
      setTimeout(() => setUploadProgress(0), 1000);
    }

    return false;
  };

  const handleExecute = async (script: ScriptFile) => {
    Modal.confirm({
      title: '执行脚本',
      content: `确定要执行脚本 "${script.name}" 吗？`,
      onOk: async () => {
        try {
          await window.adbBridge.executeScript(deviceId, script.path);
          message.success('脚本执行成功');
          if (onExecute) {
            onExecute(script.path);
          }
        } catch (error) {
          message.error('脚本执行失败');
        }
      },
    });
  };

  const handleDelete = (script: ScriptFile) => {
    Modal.confirm({
      title: '删除脚本',
      content: `确定要从列表中移除 "${script.name}" 吗？`,
      onOk: () => {
        removeScript(script.path);
        message.info('已从列表移除');
      },
    });
  };

  const formatSize = (bytes: number): string => {
    if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${bytes} B`;
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '16px', background: '#1a1a2e', borderBottom: '1px solid #3d3d5c' }}>
        <h3 style={{ margin: 0, color: '#e0e0e0' }}>脚本管理</h3>
        <p style={{ margin: '8px 0 0 0', color: '#a0a0b0', fontSize: '13px' }}>
          拖拽 .sh 脚本文件到下方区域上传到设备
        </p>
      </div>

      <div style={{ padding: '16px' }}>
        <Dragger
          name="file"
          multiple={false}
          accept=".sh"
          showUploadList={false}
          beforeUpload={handleFileUpload}
          className="script-upload-zone"
          style={{ borderStyle: 'dashed' }}
        >
          <p className="ant-upload-drag-icon">
            <UploadOutlined style={{ fontSize: '48px', color: '#5c6bc0' }} />
          </p>
          <p className="ant-upload-text" style={{ color: '#e0e0e0', fontSize: '16px' }}>
            点击或拖拽 shell 脚本到此区域
          </p>
          <p className="ant-upload-hint" style={{ color: '#a0a0b0' }}>
            支持 .sh 格式脚本文件
          </p>
          {uploading && (
            <Progress
              percent={uploadProgress}
              status="active"
              style={{ marginTop: '16px' }}
            />
          )}
        </Dragger>

        <div className="script-list">
          <List
            header={<div style={{ color: '#a0a0b0', fontSize: '13px' }}>已上传的脚本 ({scripts.length})</div>}
            dataSource={scripts}
            renderItem={(script) => (
              <div className="script-item">
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <FileTextOutlined style={{ color: '#5c6bc0', fontSize: '20px' }} />
                  <div>
                    <div style={{ fontWeight: 500 }}>{script.name}</div>
                    <div style={{ color: '#a0a0b0', fontSize: '12px' }}>
                      {formatSize(script.size)} · {script.path}
                    </div>
                  </div>
                </div>
                <div>
                  <Button
                    type="primary"
                    icon={<PlayCircleOutlined />}
                    size="small"
                    onClick={() => handleExecute(script)}
                    style={{ marginRight: '8px' }}
                  >
                    执行
                  </Button>
                  <Button
                    danger
                    icon={<DeleteOutlined />}
                    size="small"
                    onClick={() => handleDelete(script)}
                  />
                </div>
              </div>
            )}
            locale={{ emptyText: '暂无上传的脚本' }}
          />
        </div>
      </div>
    </div>
  );
};

export default ScriptUploader;
