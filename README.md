# peeker V1

Windows 本地防窥提醒：摄像头多人脸 + head pose + 时间平滑 + episode 状态机。启动时仅有托盘图标；检测到持续朝向屏幕的旁观者时，在主显示器顶部中央显示可点击关闭的呼吸眼睛。可从托盘主动打开摄像头预览，不显示通知或声音。

## Download for Windows

从 [Releases](https://github.com/silhovette/peeker/releases/latest) 下载 `peeker-windows-x64.zip`，完整解压后双击 `peeker/peeker.exe`。无需安装 Python。源码安装和打包方式见下文。

## Install

建议 Windows 10/11 x64、Python 3.11 x64。在项目目录执行：

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python tools/download_model.py
```

模型已随当前项目提供时，最后一步不会重复下载。下载脚本只用于安装，从 Google 官方地址获取 Face Landmarker v1；主程序无下载和网络请求。安装依赖需要联网，运行不需要联网。

使用 `opencv-contrib-python` 是因为 MediaPipe 0.10.21 依赖它，避免同时安装两份提供 `cv2` 的包。没有 PyTorch、YOLO、浏览器 UI 或 GPU delegate。

## Run

```powershell
python main.py
```

上述命令用于开发，已有终端会保留。日常使用双击 `run.vbs`（调用 `.venv\Scripts\pythonw.exe`），或双击打包后的 `peeker.exe`，不会创建控制台。

左键点击托盘小眼睛打开菜单：`Monitoring: On / Off`、摄像头状态、`Exit`。右键仍可打开同一菜单。关闭 Monitoring 会释放摄像头并清空当前 episode；重新开启后重新判断。Exit 在 worker 完成当前原生调用后释放摄像头、关闭模型、退出线程。

左键点击托盘小眼睛，选择 **Camera Preview**，打开实时预览窗口。绿色方框标注所有检测到的人脸，底部显示人脸数量。画面与框同步更新（目标约 10 FPS），缩放窗口时保持画面比例。关闭预览窗口后仍继续后台监控，再次点击菜单可重新打开；不会重复打开摄像头。Monitoring Off 时预览清空并显示 `Monitoring is off`，摄像头故障时清空旧画面并显示故障状态。界面统一使用英文，只显示操作、状态与人脸数量。

预览只保留最新的内存图像，不保存、不上传。关闭窗口后停止预览图像复制并清空图像。窗口默认不会打开。

首次使用请允许 Windows「隐私和安全性 → 摄像头 → 允许桌面应用访问摄像头」。默认设备为索引 0，Windows 并不保证它一定是前置摄像头；有多个设备时修改 `config.py` 的 `CAMERA_INDEX`。

## Build

```powershell
.\build.bat
```

产物：`dist\peeker\peeker.exe`。**分发整个 `dist\peeker` 文件夹**，不要单独复制 exe。PyInstaller 使用 `--onedir --noconsole`，包含 SVG、模型和 MediaPipe 原生依赖；最终用户不需要 Python。资源路径兼容 `_MEIPASS`。修改配置后需重新打包。

## Privacy

- All processing happens locally.
- Camera frames are never uploaded.
- Camera frames are never saved.
- No cloud service is used.

画面、RGB 转换和模型中间结果仅在内存中短暂存在，不写照片、视频、landmarks 或身份。仅保存技术状态日志到 `%LOCALAPPDATA%\peeker\logs\peeker.log`；单文件 256 KiB，最多两个备份。没有人脸识别、embedding、注册流程或历史记录。短期框位置匹配只用于确认同一位置的 observer 连续满足 1 秒，不识别身份。

## Detection / episode

owner 按 `0.7 × 面积/最大人脸面积 + 0.3 × 中央接近程度` 选择。其余人脸为 observer。面积至少占画面 1%、`abs(yaw) < 35°` 且 `abs(pitch) < 25°`，连续满足 1 秒才触发。姿态由 MediaPipe canonical-face 变换矩阵提取，使用 CPU delegate。

| 状态 | 转移 |
|---|---|
| SAFE | 合格 observer → PENDING_RISK |
| PENDING_RISK | 同一框位置的 observer 连续满足 1 秒 → RISK_ALERT；中断 → SAFE |
| RISK_ALERT | 点击 → RISK_DISMISSED；人数 ≤ 1 → PENDING_SAFE |
| RISK_DISMISSED | 两人以上时一直静默；人数 ≤ 1 → PENDING_SAFE |
| PENDING_SAFE | 人数 ≤ 1 持续 0.5 秒 → SAFE；恢复多人 → 回到进入前的提醒/已关闭状态 |

PENDING_SAFE 保留 dismissed 状态；未关闭的提醒在这 0.5 秒内保持可见并仍可点击。已触发的 episode 内，即使 observer 转头也不会重置。摄像头断连会隐藏提示但保留 episode，不能把读取失败当作单人画面。超过 `MAX_SAMPLE_GAP` 的推理空档不累计确认时间。

这是姿态启发式提醒，**不等于真实视线检测**：侧脸、遮挡、光照、摄像头角度和多人靠近会影响结果；面积/中心 owner 选择也可能选错。Face Landmarker 使用近距离检测模型，远处小脸可能检不出。V1 不承诺检测所有旁观者。参数统一在 `config.py`。

## UI / threads

Qt 6 使用逻辑像素自动适配 DPI。眼睛窗口为 64×64，主显示器顶部 28 个逻辑像素，透明、无边框、置顶、不进任务栏。仅眼睛轮廓范围接收点击，透明外角透传。`WindowDoesNotAcceptFocus`、`WA_ShowWithoutActivating` 和 Windows `WM_MOUSEACTIVATE` 防止抢焦点。普通桌面窗口可覆盖；Windows 安全桌面、独占全屏不保证显示。

摄像头与推理在 QObject + QThread 中，single-shot QTimer 驱动读取；目标 30 FPS 读取、10 FPS 推理，实际帧率依硬件。模型只在首次开启时初始化并复用。预览开启时，worker 把当前推理帧的独立 QImage 和对应检测框放进仅容纳一帧的共享内存槽，UI 定时取出显示，避免图像信号排队累积。预览关闭时仅传递状态。Off/Exit 的 queued slot 在当前读取/推理返回后执行；若摄像头驱动永久卡住原生调用，纯线程方案无法安全强杀驱动，关闭也会受其影响。

## Modules

- `main.py`：应用、跨线程 signals/slots、启停和退出。
- `config.py`：检测、时序、动画和资源路径参数。
- `detection/camera_worker.py`：摄像头、推理节流、故障重试、资源释放。
- `detection/face_detector.py`：MediaPipe 多人脸、框和姿态结果。
- `detection/head_pose.py`：矩阵转 yaw/pitch/roll。
- `detection/risk_engine.py`：owner 选择、短期框匹配、五态 episode 状态机。
- `ui/alert_overlay.py`：透明眼睛、呼吸动画、鼠标和焦点控制。
- `ui/tray.py`：托盘菜单和状态。
- `ui/camera_preview.py`：可选的实时预览窗口、等比例图像与人脸框绘制。
- `tools/`：安装时获取模型、打包图标生成。

## Verification

```powershell
python -m unittest discover -s tests -v
python tools/smoke_test.py
python tools/preview_launch_test.py
```

打包后可用 `python tools/frozen_smoke_test.py` 检查 exe 的资源加载和正常退出；此项会短暂打开真实摄像头，仍然只在内存中处理。

`preview_launch_test.py` 在 Windows 隐藏启动条件下，通过托盘菜单动作检查预览的原生可见性，并验证窗口被隐藏或最小化后可以重新显示。

单元测试覆盖单人、转头、短暂路过、连续确认、点击后 30 秒不重现、稳定离开重置、短暂掉脸、多人顺序变化、不同 observer 不共享计时、故障数据空档和姿态矩阵。

smoke test 使用合成空白帧验证真实 MediaPipe 模型推理，使用模拟摄像头验证 Qt 工作线程、Off/On、点击信号和资源释放，不访问摄像头、不保存画面。实际两人、30 秒静默、不同 DPI、其他窗口焦点以及真实驱动释放需在目标电脑人工验收。摄像头不可用时托盘显示状态，默认每 5 秒重试，不弹窗。

模型来源和 API：[Google Face Landmarker 文档](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker)。

### 本次实现验证（2026-09-21）

Windows x64 / Python 3.11.16：16 项单元测试通过，`pip check` 通过；真实模型对合成空白帧的 CPU 推理通过；Qt 集成测试通过（含模拟摄像头故障重试、点击后不重现、Off/On 和释放线程）。Windows 原生窗口 `WM_MOUSEACTIVATE`、工具窗口样式与 150% 缩放定位检查通过。

源码版本和最终 `dist/peeker/peeker.exe` 均已短暂打开本机真实摄像头并正常退出；最终 exe 返回码 0，模型与资源加载成功。没有保存任何测试摄像头画面。真实两人姿态准确率、完整 30 秒现场交互以及各应用的真实鼠标焦点体验尚未人工验收。上述 30 秒静默由状态机模拟时间测试覆盖。
