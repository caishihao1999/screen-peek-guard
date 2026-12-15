# PowerShell 7. Run after installing the source dependencies and models.
param([string]$OutputDir = "dist")
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$python = '.\.venv\Scripts\python.exe'
if (!(Test-Path .tools/pack/PyInstaller)) {
    uv pip install --target .tools/pack --python $python PyInstaller==6.16.0 backports.tarfile==1.2.0 'setuptools<81'
    if ($LASTEXITCODE) {throw 'Packaging dependencies failed'}
}
$bodyArgs = @('--exclude-module','onnxruntime')
$env:PYTHONPATH = "$PSScriptRoot\.tools\pack"
if ((& $python -c "import config; print(int(config.BODY_ENABLED))") -eq '1') {
    if (!(Test-Path .tools/probe/onnxruntime) -or !(Test-Path .tools/person.onnx)) {throw 'Missing body dependencies'}
    $env:PYTHONPATH += ";$PSScriptRoot\.tools\probe"
    $bodyArgs = @('--add-data','.tools/person.onnx;.tools','--collect-binaries','onnxruntime')
}
& $python -m PyInstaller @bodyArgs --distpath $OutputDir --onefile --windowed --noconfirm --noupx --name Peeker --icon assets/peeker.ico @(
    '--add-data','assets;assets','--add-data','models/face_landmarker.task;models'
    '--collect-data','mediapipe','--collect-binaries','mediapipe'
    '--hidden-import','backports.tarfile','--exclude-module','jax','--exclude-module','jaxlib'
    '--exclude-module','scipy','--exclude-module','tkinter','portable.py'
)
if ($LASTEXITCODE) {throw 'Build failed'}
