# Android Test Workbench

为测试团队构建的跨平台桌面端工作台，基于 Electron + React + TypeScript 开发。

## 功能特性

### 核心模块

#### 1. adb-bridge (Node.js 主进程模块)
- **ADB 连接管理**: 支持 USB 和无线 ADB 连接
- **设备自动发现**: 3秒轮询检测设备插拔
- **Logcat 实时捕获**: 异步管道捕获 logcat 输出，支持过滤
- **Termux Shell 管道**: 实时双向通信的 Termux 终端会话
- **文件传输**: 通过 ADB push 上传脚本文件到设备

#### 2. process-monitor (进程监控模块)
- **进程列表抓取**: 实时获取设备运行进程
- **隐藏进程检测**: 对比 /proc 和 ps 输出来检测被隐藏的进程
- **Hide My Applist 检测**: 多种检测方法识别应用隐藏行为
- **LSPosed 模块管理**: 列出并启用/禁用 Xposed 模块
- **实时监控**: 可配置间隔的自动刷新

#### 3. ui-view (前端界面)
- **设备侧边栏**: 显示已连接设备列表及状态
- **虚拟终端**: 集成 Xterm.js 的 Termux 终端
- **Logcat 查看器**: 支持级别过滤和文本搜索
- **进程监控面板**: 表格展示进程信息，隐藏进程高亮
- **脚本管理**: 拖拽上传 sh 脚本，一键执行
- **LSPosed 管理**: 图形化管理模块开关

## 项目结构

```
H6/
├── electron/                          # Electron 主进程代码
│   ├── main.ts                        # 主入口
│   ├── preload.ts                     # 预加载脚本 (IPC 桥接)
│   ├── ipc-handlers.ts                # IPC 处理器
│   └── modules/
│       ├── adb-bridge/                # ADB 桥接模块
│       │   ├── index.ts
│       │   └── types.ts
│       └── process-monitor/           # 进程监控模块
│           ├── index.ts
│           └── types.ts
├── src/                               # React 前端代码
│   ├── index.html
│   ├── main.tsx
│   ├── App.tsx
│   ├── components/
│   │   ├── DeviceSidebar.tsx          # 设备侧边栏
│   │   ├── TerminalComponent.tsx      # Xterm 终端组件
│   │   ├── LogcatViewer.tsx           # Logcat 查看器
│   │   ├── ProcessMonitorComponent.tsx # 进程监控
│   │   ├── ScriptUploader.tsx         # 脚本上传
│   │   └── LSPosedManager.tsx         # LSPosed 管理
│   ├── store/
│   │   └── appStore.ts                # Zustand 状态管理
│   ├── types/
│   │   ├── index.ts
│   │   └── global.d.ts
│   └── styles/
│       └── global.css
├── package.json
├── tsconfig.json
├── tsconfig.electron.json
├── tsconfig.node.json
└── vite.config.ts
```

## 快速开始

### 安装依赖

```bash
npm install
```

### 开发模式

```bash
npm run dev
```

这将同时启动:
- Vite 开发服务器 (端口 5173)
- Electron 应用

### 构建生产版本

```bash
npm run build
```

### 打包应用

```bash
npm run dist
```

## 使用说明

### 1. 连接设备

**USB 连接**:
1. 确保手机已开启 USB 调试
2. 用 USB 线连接电脑
3. 设备会自动出现在左侧列表

**无线连接**:
1. 确保手机和电脑在同一 WiFi 网络
2. 点击 "无线连接" 按钮
3. 输入手机 IP 地址和端口 (默认 5555)

### 2. 使用 Termux 终端

1. 选择已连接的设备
2. 切换到 "Termux 终端" 标签
3. 点击 "连接Termux" 按钮
4. 在终端中输入命令，支持实时交互

### 3. 上传和执行脚本

1. 切换到 "脚本管理" 标签
2. 将 .sh 文件拖拽到上传区域
3. 点击 "执行" 按钮运行脚本
4. 在终端中查看输出

### 4. 查看 Logcat

1. 切换到 "Logcat" 标签
2. 点击 "开始捕获" 按钮
3. 使用过滤器筛选日志级别和内容

### 5. 进程监控和 Hide My Applist 检测

1. 切换到 "进程监控" 标签
2. 点击 "实时监控" 查看动态进程列表
3. 点击 "检测Hide My Applist" 进行隐藏应用扫描
4. 隐藏的进程会用橙色标签标识

### 6. LSPosed 模块管理

1. 切换到 "LSPosed 模块" 标签
2. 查看所有已安装的 Xposed 模块
3. 使用开关启用/禁用模块

## 技术栈

- **Electron 28** - 跨平台桌面应用框架
- **React 18** - UI 框架
- **TypeScript 5** - 类型安全
- **Vite 5** - 构建工具
- **Ant Design 5** - UI 组件库
- **Xterm.js 5** - 虚拟终端组件
- **Zustand 4** - 状态管理
- **Node.js ADB** - 通过 child_process 调用系统 adb 命令

## 要求

- **ADB**: 系统需安装 Android Platform Tools，adb 命令需在 PATH 中
- **Android 设备**: 
  - 已 Root (Magisk 等)
  - 已安装 Termux (可选，用于终端功能)
  - 已安装 LSPosed (可选，用于模块管理)
  - 开启 USB 调试

## IPC 通信说明

主进程和渲染进程通过 contextBridge 安全通信:

- `window.adbBridge` - ADB 相关 API
- `window.processMonitor` - 进程监控相关 API

所有事件通过 `ipcRenderer.on/off` 订阅/取消订阅。

## 许可证

MIT
