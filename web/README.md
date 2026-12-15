# Peeker 网页版

默认开启 YOLO 辅助检测，可随时关闭，切换时会重启视频流。黄色百分比框仅表示模型提出的人体候选，包含可能的误检。约每 350 毫秒在候选区域复查小脸并与全画面结果去重。人脸框面积小于画面 1% 时仍计数，但不触发告警。关闭辅助检测仅运行全画面人脸模型。人体本身不会触发系统通知。

浏览器端本地依赖包括 onnxruntime-web 1.17.3（MIT）与 YOLO11n 416 导出模型（来源 https://huggingface.co/vitorsalomao/yolo11n-onnx ，版本 f6e6632dd00304494343d672b093bd0e9ee99a47）。单文件版会内嵌这些资源。仅本机验证，分发前需核对模型及软件许可。

优先使用近期 Chrome 或 Edge。直接打开上级目录 dist/Peeker.html 即可离线使用。先退出占用摄像头的桌面版，再点击开始监测并授权。隐藏画面会继续检测，停止监测会释放摄像头。默认最多检测四张脸，面积和居中程度决定主使用者，其他人头部持续朝向屏幕约 0.8 秒触发提醒，持续一秒不再符合条件时解除。点击红色提醒可忽略本次事件。只估计头部朝向，不验证视线。

## 桌面通知

开启桌面通知并允许权限，点击测试告警。如果浏览器禁止本地文件使用通知，可在项目根目录执行 node web/serve.cjs 后访问 http://127.0.0.1:8765/ 。该可选命令仅向本机提供静态文件，Ctrl+C 停止。也可以把 web 目录的 HTML、CSS、JS 和 vendor 原样部署到 HTTPS 静态站点，确保 mjs 和 wasm 的 MIME 类型正确。不要直接双击源码 index.html。

系统通知受浏览器、系统通知权限和勿扰模式控制。不要关闭标签页。浏览器休眠、节能及后台调度可能暂停或延迟监测。声音提醒需单独打开。设置按站点保存在本机。没有业务后端、录制或上传。

## 开发

node web/test.cjs 检查风险判断。node web/build.cjs 生成单文件 HTML，使用内置 gzip，不需要安装 npm 依赖。使用 MediaPipe Tasks Vision 0.10.22-rc.20250304（Apache-2.0，https://www.npmjs.com/package/@mediapipe/tasks-vision ）的 ESM 与 SIMD WASM，以及项目已有的 Google Face Landmarker float16 v1。运行需要支持 WebAssembly SIMD、WebGL2、Worker 和 DecompressionStream 的现代浏览器。
