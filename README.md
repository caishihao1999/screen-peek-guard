# Peeker Lite

Windows x64 单文件屏幕防窥助手。摄像头画面在本机处理，通过人脸大小、头部朝向和停留时间估计旁观风险，无法确认实际视线。

## 使用

从 [GitHub Releases](https://github.com/caishihao1999/screen-peek-guard/releases/latest) 下载 `PeekerLite.exe`。电脑需要 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。启动后选择摄像头，点击「开始监测」并允许摄像头权限。

- 黄色框是 YOLO 人体候选，程序会在候选区域复查人脸。只有人体框不会触发告警。可在设置中关闭 YOLO。
- 检测到额外人脸持续朝向屏幕时，顶部显示红色眼睛。点击图标可忽略本次事件。可选声音和系统通知。
- 关闭窗口后仍在托盘运行。右键托盘图标可停止监测或退出。设置及运行缓存存放在当前用户的 `%LOCALAPPDATA%\PeekerLite` 下。

## 构建和验证

构建需要 PowerShell 7、Node.js、Visual Studio Build Tools 的 C++ x64 工具和 Windows SDK。首次构建通过 NuGet 获取 Microsoft WebView2 SDK。运行成品无需 Node.js 或本地服务器。

在项目根目录执行以下命令。重新构建前先退出同路径的运行实例，或使用 `-OutputDir build/verify` 指定另一个输出目录。

```powershell
node windows/renderer/test.cjs
pwsh -NoProfile -File windows/build.ps1
$test = Start-Process .\dist\PeekerLite.exe -ArgumentList '--self-test' -PassThru -Wait
$test.ExitCode
```

默认产物为 `dist/PeekerLite.exe`。自检使用空白帧运行两套模型并验证原生提醒窗口，成功返回 0。

## 代码结构

- `windows/main.cpp` 管理 Win32 窗口、托盘、系统通知、置顶提醒和单实例控制。
- `windows/renderer/` 包含 WebView2 内嵌界面、原生消息桥、推理线程、风险判断和离线模型。
- `windows/embed.cjs` 在构建目录生成内部资源，由 `windows/app.rc` 编入 EXE。WebView2 的虚拟地址由程序内部拦截，不监听网络端口。

## 致谢与第三方许可

感谢 [silhovette](https://github.com/silhovette) 的 [Peeker](https://github.com/silhovette/peeker)。本项目最初基于其 Python 项目开发，参考了人脸评分、头部姿态判断和托盘提醒的设计。后续改用 Win32 与 WebView2，并增加了中文设置、摄像头选择、YOLO 局部人脸补检和系统通知。

本项目使用 Google MediaPipe、Face Landmarker、Ultralytics YOLO11n、vitorsalomao 导出的 ONNX 模型、Microsoft ONNX Runtime Web 及 WebView2 SDK。详见[第三方声明](THIRD_PARTY_NOTICES.md)和[许可原文](licenses/)。本源码构建的 EXE 可从主窗口底部或托盘菜单打开「关于与第三方许可」离线查看。

1.0.0.0 沿用上游图标。当前源码使用自制盾牌图标，可用 `node assets/icon.cjs` 重新生成。上游 Peeker 未见明确许可，Face Landmarker 模型分发条款仍需核实。YOLO 模型标注 AGPL-3.0。重新分发前请核实授权范围与对应源码义务。
