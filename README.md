# peeker

A Windows tray app that uses your webcam to detect nearby faces facing your screen. When an observer meets the detection conditions for one second, a small eye appears at the top of your primary display with a soft breathing animation. Click the eye to dismiss it for the current episode.

Built with Python, PySide6, OpenCV, and MediaPipe Face Landmarker. Detection runs locally on the CPU.

## Download for Windows

Download `peeker-windows-x64.zip` from [Releases](https://github.com/silhovette/peeker/releases/latest), extract the complete archive, and run `peeker/peeker.exe`. The package includes the Python runtime, dependencies, icons, and model.

## Using peeker

Left-click the tray eye to open the menu. Right-click opens the same menu.

| Menu item | Action |
|---|---|
| Monitoring: On / Off | Start or stop monitoring |
| Camera Preview | Open a live camera view with green face boxes and a face count |
| Exit | Release the camera, close the model, and quit |

The app starts in the tray with monitoring enabled. Camera Preview opens on request and updates alongside detection. Closing the preview keeps monitoring active. Turning monitoring off clears the preview and resets the current episode.

Enable desktop camera access in **Windows Settings > Privacy & security > Camera**. Select a different camera by changing `CAMERA_INDEX` in `config.py`.

## Install from source

Use Windows 10/11 x64 and Python 3.11 x64. Run these commands from the project directory:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python tools/download_model.py
```

The model is included in the repository. The download script retrieves it from Google when the file is missing. Dependency installation and model downloads use an internet connection; the app runs offline.

## Run

```powershell
python main.py
```

For a background launch, double-click `run.vbs`, which uses the virtual environment's `pythonw.exe`.

## Build

```powershell
.\build.bat
```

The build script packages the app with PyInstaller. The executable is created at `dist/peeker/peeker.exe`.

Distribute the complete `dist/peeker` folder, including `_internal`. Rebuild after changing the source or configuration.

## Detection

peeker selects the owner using face area and distance from the center of the camera image:

```text
owner_score = 0.7 * normalized_face_area + 0.3 * center_proximity
```

Other detected faces are observers. An observer qualifies when:

- Its bounding box covers at least 1% of the frame.
- Absolute yaw is below 35 degrees.
- Absolute pitch is below 25 degrees.
- These conditions hold continuously for one second.

Head orientation comes from MediaPipe's facial transformation matrix. Short-term bounding-box matching maintains continuity between detection samples.

### Alert episodes

| State | Behavior |
|---|---|
| SAFE | Wait for a qualifying observer |
| PENDING_RISK | Confirm continuous qualifying observer presence for one second |
| RISK_ALERT | Show the breathing eye; clicking it dismisses the alert |
| RISK_DISMISSED | Keep the alert dismissed for the current episode |
| PENDING_SAFE | Reset after the face count stays at zero or one for 0.5 seconds |

Turning away keeps the current episode active. If multiple faces return during PENDING_SAFE, the previous alert or dismissed state resumes. After a completed reset, a new observer can trigger another alert.

## Configuration

Settings are collected in `config.py`.

| Setting | Default | Purpose |
|---|---|---|
| `CAMERA_INDEX` | `0` | Camera device |
| `FRAME_WIDTH`, `FRAME_HEIGHT` | `640`, `360` | Target capture dimensions |
| `CAMERA_FPS` | `30` | Requested capture rate |
| `INFERENCE_FPS` | `10` | Target detection rate |
| `MAX_FACES` | `4` | Maximum detected faces |
| `MIN_OBSERVER_FACE_RATIO` | `0.01` | Minimum observer area |
| `MAX_YAW`, `MAX_PITCH` | `35`, `25` | Head orientation thresholds in degrees |
| `RISK_CONFIRM_TIME` | `1.0` | Seconds to confirm an alert |
| `SAFE_RESET_TIME` | `0.5` | Seconds to reset an episode |
| `ALERT_SIZE` | `64` | Eye size in logical pixels |
| `ALERT_TOP_MARGIN` | `28` | Distance from the top of the primary display |
| `ALERT_ANIMATION_DURATION` | `700` | Duration of each breathing half-cycle in milliseconds |

## Project structure

| Module | Responsibility |
|---|---|
| `main.py` | Application lifecycle and component wiring |
| `config.py` | Configuration and resource paths |
| `detection/camera_worker.py` | Background capture, inference scheduling, and camera reconnection |
| `detection/face_detector.py` | MediaPipe detection and face bounding boxes |
| `detection/head_pose.py` | Yaw, pitch, and roll extraction |
| `detection/risk_engine.py` | Owner selection, temporal smoothing, and episode states |
| `ui/tray.py` | Tray menu and status |
| `ui/alert_overlay.py` | Transparent eye overlay and animation |
| `ui/camera_preview.py` | Live preview and face box rendering |
| `assets/` | Eye icons |
| `models/` | Face Landmarker model and source information |
| `tools/` | Model download, icon generation, and integration checks |
| `tests/` | State machine and head pose tests |

Capture and inference run in a Qt worker thread. The main thread handles the UI. Preview rendering takes the latest frame and matching boxes from a single-frame memory slot. Qt logical pixels handle display scaling.

Camera frames are processed in memory. Technical status logs are stored at `%LOCALAPPDATA%/peeker/logs/peeker.log`, with a 256 KiB file limit and two rotating backups.

## Tests

```powershell
python -m unittest discover -s tests -v
python tools/smoke_test.py
python tools/preview_launch_test.py
```

The unit tests cover alert timing, dismissal, episode reset, observer continuity, face size, and head pose. The smoke test runs the real model on synthetic frames and exercises the Qt lifecycle with a simulated camera. The preview launch test checks window visibility after hidden startup, hiding, and minimization.

After building, run the executable check with the configured webcam:

```powershell
python tools/frozen_smoke_test.py
```

## Model

peeker uses the Google MediaPipe Face Landmarker float16 v1 model bundle. See the [Face Landmarker documentation](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) and [model details](models/README.md).
