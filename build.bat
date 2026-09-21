@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Create the Python 3.11 .venv first. See README.md.
  exit /b 1
)
if not exist "models\face_landmarker.task" (
  echo Missing model. Run .venv\Scripts\python.exe tools\download_model.py
  exit /b 1
)
".venv\Scripts\python.exe" -m pip install -r requirements-build.txt
if errorlevel 1 exit /b 1
".venv\Scripts\python.exe" tools\make_icon.py
if errorlevel 1 exit /b 1
".venv\Scripts\python.exe" -m PyInstaller --noconfirm --clean --onedir --noconsole --name peeker --icon assets\peeker.ico --add-data "assets;assets" --add-data "models;models" --collect-data mediapipe --collect-binaries mediapipe --hidden-import backports.tarfile main.py
if errorlevel 1 exit /b 1
echo Built dist\peeker\peeker.exe - distribute the complete peeker folder.
