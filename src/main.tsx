import React from 'react';
import ReactDOM from 'react-dom/client';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import App from './App';
import 'antd/dist/reset.css';
import './styles/global.css';

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);
root.render(
  <React.StrictMode>
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorPrimary: '#5c6bc0',
          colorBgContainer: '#1a1a2e',
          colorBgElevated: '#252542',
          colorBorder: '#3d3d5c',
          colorText: '#e0e0e0',
          colorTextSecondary: '#a0a0b0',
          borderRadius: 6,
        },
        components: {
          Layout: {
            bodyBg: '#0f0f23',
            headerBg: '#1a1a2e',
            siderBg: '#151530',
          },
          Menu: {
            darkItemBg: 'transparent',
            darkSubMenuItemBg: '#1a1a2e',
          },
          Table: {
            headerBg: '#252542',
            rowHoverBg: '#2a2a4a',
          },
        },
      }}
    >
      <App />
    </ConfigProvider>
  </React.StrictMode>
);
