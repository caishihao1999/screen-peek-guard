# 本地人体检测验证

## 日常使用

本机已完成安装。退出旧实例后，双击项目根目录的 `run.vbs` 启动新版。托盘菜单 Camera Preview 可同时查看黄色人体框和绿色人脸框。关闭预览继续监测，Monitoring 可暂停，Exit 完全退出。不要与独立测试窗口同时运行。

屏幕顶部黄眼表示额外人体持续约 1.5 秒，红眼表示另一张脸持续约 0.8 秒朝向屏幕。红色优先，转头约一秒后仍有旁人可退回黄色。连续约一秒未检测到旁人后解除。点击眼睛忽略本次同级及以下提醒，黄色被忽略后仍能升级红色。

修改 config.py 后重启生效。BODY_ENABLED=False 关闭人体模型，BODY_THRESHOLD 默认 0.4，误报较多时可试 0.55。MIN_BODY_AREA 默认 0.025，用来排除小于画面面积 2.5% 的旁观者框。模型不可用时托盘提示 Face only，保留人脸检测。人体框每秒约更新三次，与绿色框可能存在短暂时间差。

## 独立测试及重新安装

在项目根目录使用 PowerShell 7。已有原版 Python 3.11 环境时，以下准备工作只需执行一次。

```powershell
uv pip install --target .tools/probe --python .venv/Scripts/python.exe --no-deps onnxruntime==1.22.1 packaging==26.4
Invoke-WebRequest 'https://huggingface.co/vitorsalomao/yolo11n-onnx/resolve/f6e6632dd00304494343d672b093bd0e9ee99a47/yolo11n_416.onnx' -OutFile .tools/person.onnx
```

模型为第三方导出的 YOLO11n COCO 416，程序在加载前校验固定 SHA-256。工具和模型位于 Git 已忽略的 `.tools` 目录。此验证工具仅使用 CPU，在内存中处理画面，无录制、上传或告警功能。

先在 Peeker 托盘关闭 Monitoring，然后运行

```powershell
.venv/Scripts/python.exe body_probe.py --camera 1 --threshold 0.4
```

黄框和 People 表示人体，绿框和 Faces 表示人脸。FPS 为整条预览流程的瞬时帧率，YOLO 耗时包含预处理和去重。两个计数独立，不能直接据此判断注视方向或身份。

先单人坐着、转身和伸懒腰，再让另一位知情的参与者分别在左侧、右侧和正后方停留五秒，先全身入镜，再只让躯干入镜。每种情形重复三次，观察是否能稳定从 1/1 变为 2/1。若漏检，可用 0.25 重试，同时检查单人误报。

按 Esc 或 Q 退出并释放摄像头，回到 Peeker 托盘手动开启 Monitoring。若系统摄像头顺序变化，修改命令中的设备编号。
