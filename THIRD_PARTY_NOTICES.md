# Peeker Lite · 第三方声明

项目维护者为 caishihao1999。源码与版本记录见 https://github.com/caishihao1999/screen-peek-guard 。本清单说明组件来源及各自条款，未对整个项目指定统一许可证。

## 原始项目

感谢 silhovette 开发 Peeker。项目最初基于 https://github.com/silhovette/peeker/tree/63224ae32978d98d7c6b558dc61648be51e98e1f ，沿用了人脸位置与面积评分、头部角度判断和持续告警的设计。后续开发了 Win32 与 WebView2 桌面程序、中文界面、ONNX 辅助补检和单文件构建。

原始 Git 历史保留了上游代码。发行版 1.0.0.0 使用了上游 assets/peeker.ico。该版本的对应源码见 https://github.com/caishihao1999/screen-peek-guard/tree/1.0.0.0 。在上述上游提交中未找到明确的项目许可证，相关素材及历史代码的再分发许可尚待确认。

## MediaPipe Tasks Vision 0.10.22-rc.20250304

Google / MediaPipe Authors。用于本地人脸关键点与头部姿态推理。发行包内嵌 JavaScript 模块、WASM 加载脚本和 WASM 文件。包声明为 Apache-2.0，见 licenses/Apache-2.0.txt。
https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.22-rc.20250304

## Face Landmarker float16 v1

Google 模型包 face_landmarker.task，来自 https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task 。模型的独立分发条款待确认。模型说明见 https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker 。

## Ultralytics YOLO11n · ONNX 416

原模型由 Ultralytics 提供，vitorsalomao 使用 Ultralytics 8.4.208 导出。yolo11n_416.onnx 在本项目中命名为 person.onnx，未经权重修改。用于查找候选区域。文件 SHA-256 为 5c1693d60aa16efe327e134301005fb3f01d8aea2e45e00fe34ba347df691d4c。

导出模型的模型卡和文件元数据均标注 AGPL-3.0。许可全文见 licenses/AGPL-3.0.txt。需结合完整程序及分发方式评估对应源码和授权要求。
- 模型及导出步骤 https://huggingface.co/vitorsalomao/yolo11n-onnx/tree/f6e6632dd00304494343d672b093bd0e9ee99a47
- 原模型 https://huggingface.co/Ultralytics/YOLO11
- 训练及导出工具 https://github.com/ultralytics/ultralytics
- 许可说明 https://www.ultralytics.com/license

## ONNX Runtime Web 1.17.3

Copyright (c) Microsoft Corporation. 用于执行 ONNX 推理。MIT 许可及附带第三方声明见 licenses/ONNX-Runtime-LICENSE.txt 和 licenses/ONNX-Runtime-ThirdPartyNotices.txt。
https://github.com/microsoft/onnxruntime/tree/v1.17.3

## Microsoft Edge WebView2 SDK 1.0.2903.40

Copyright (C) Microsoft Corporation. All rights reserved. 程序静态链接 WebView2Loader，使用系统安装的 WebView2 Runtime。许可、限制和免责声明见 licenses/WebView2-LICENSE.txt 与 licenses/WebView2-NOTICE.txt。
https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40
