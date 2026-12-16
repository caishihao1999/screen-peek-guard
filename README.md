# Peeker Lite

Windows x64 单文件屏幕防窥助手。摄像头画面在本机处理，通过人脸大小、头部朝向和停留时间估计旁观风险，无法确认实际视线。

## 使用

从 [GitHub Releases](https://github.com/caishihao1999/screen-peek-guard/releases/latest) 下载 `PeekerLite.exe`。电脑需要 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。启动后选择摄像头，点击「开始监测」并允许摄像头权限。

- 黄色框是 YOLO 人体候选，程序会在候选区域复查人脸。只有人体框不会触发告警。可在设置中关闭 YOLO。
- 检测到额外人脸持续朝向屏幕时，顶部显示红色眼睛。点击图标可忽略本次事件。可选声音和系统通知。
- 关闭窗口后仍在托盘运行。右键托盘图标可停止监测或退出。设置及运行缓存存放在当前用户的 `%LOCALAPPDATA%\PeekerLite` 下。

## 告警抓拍与历史记录（1.0.0.1 本地构建版）

已发布的 1.0.0.0 不含抓拍。切换版本前请右键托盘图标退出旧版，再运行新版 EXE。两个版本共用单实例锁。

1. 在「监测设置」开启「自动保存告警图片」，选择一个可写的本地文件夹。默认关闭，取消首次选择会保持关闭。也可以先点「选择」设置目录，再开启抓拍。开关与路径保存在 `%LOCALAPPDATA%\PeekerLite\capture.dat`。
2. 开始监测。每次疑似旁观告警首次触发时保存一张原始采集尺寸的镜像照片，左上角为本机时间，红框仅标出达到时间阈值的额外人脸。多人同时触发会出现在同一张照片里。仅有人体候选、点击「测试告警」、忽略仍在持续的告警均不会新增照片。隐藏预览、关闭提醒或收起到托盘后仍会抓拍。
3. 从主窗口或托盘打开「告警历史记录」。可筛选日期、刷新、每次加载 24 张、点击查看原图。滚轮缩放，左右键切换，Esc 返回。通过「打开所在位置」在资源管理器中定位图片。

照片按日期存为 `2026-12-16\Peeker_20261216_103528_123.jpg`，JPEG 质量 92%。同名时追加数字。关闭抓拍或切换目录保留原文件，历史仅显示当前目录下名称、日期和软件标记均匹配的照片。重命名或用其他软件编辑后可能不再显示。删除前会请求确认，「清空全部」覆盖当前目录所有日期，包括筛选之外的日期。系统支持时移入回收站，部分磁盘可能永久删除。

**隐私提醒**　抓拍保存完整摄像头视野，可能包括其他同事及背景信息。不会截取桌面、录制视频或上传照片。照片为普通 JPEG，不加密，不自动清理。请选择仅自己可访问且未开启云同步的本地目录，遵守办公场所隐私规定，定期手动清理。磁盘空间不足或目录不可用时请检查界面提示，监测仍会继续。

## 构建和验证

构建需要 PowerShell 7、Node.js、Visual Studio Build Tools 的 C++ x64 工具和 Windows SDK。首次构建通过 NuGet 获取 Microsoft WebView2 SDK。运行成品无需 Node.js 或本地服务器。

在项目根目录执行以下命令。重新构建前先退出同路径的运行实例，或使用 `-OutputDir build/verify` 指定另一个输出目录。

```powershell
node windows/renderer/test.cjs
pwsh -NoProfile -File windows/build.ps1
$test = Start-Process .\dist\PeekerLite.exe -ArgumentList '--self-test' -PassThru -Wait
$test.ExitCode
```

默认产物为 `dist/PeekerLite.exe`。自检用合成帧运行两套模型，再注入模拟人脸检测结果，验证告警、抓拍、历史分页与原生提醒窗口。自检使用独立的临时目录，不需要开启真实摄像头，成功返回 0。

## 代码结构

- `windows/main.cpp` 管理 Win32 窗口、托盘、系统通知、置顶提醒和单实例控制。
- `windows/photos.h` 负责目录选择、配置、后台文件读写、WIC 缩略图和历史管理。
- `windows/renderer/` 包含 WebView2 内嵌界面、原生消息桥、推理线程、风险判断和离线模型。
- `windows/embed.cjs` 在构建目录生成内部资源，由 `windows/app.rc` 编入 EXE。WebView2 的虚拟地址由程序内部拦截，不监听网络端口。

## 致谢与第三方许可

感谢 [silhovette](https://github.com/silhovette) 的 [Peeker](https://github.com/silhovette/peeker)。本项目最初基于其 Python 项目开发，参考了人脸评分、头部姿态判断和托盘提醒的设计。后续改用 Win32 与 WebView2，并增加了中文设置、摄像头选择、YOLO 局部人脸补检和系统通知。

本项目使用 Google MediaPipe、Face Landmarker、Ultralytics YOLO11n、vitorsalomao 导出的 ONNX 模型、Microsoft ONNX Runtime Web 及 WebView2 SDK。详见[第三方声明](THIRD_PARTY_NOTICES.md)和[许可原文](licenses/)。本源码构建的 EXE 可从主窗口底部或托盘菜单打开「关于与第三方许可」离线查看。

1.0.0.0 沿用上游图标。当前源码使用自制盾牌图标，可用 `node assets/icon.cjs` 重新生成。上游 Peeker 未见明确许可，Face Landmarker 模型分发条款仍需核实。YOLO 模型标注 AGPL-3.0。重新分发前请核实授权范围与对应源码义务。
