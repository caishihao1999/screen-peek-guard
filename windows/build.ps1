$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
$vs=& 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe' -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
& "$vs\Common7\Tools\Launch-VsDevShell.ps1" -Arch amd64 -HostArch amd64 -SkipAutomaticLocation
$native='.tools\wv\build\native'
if(!(Test-Path "$native\include\WebView2.h")){
  New-Item -ItemType Directory -Force .tools/wv | Out-Null
  Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' -OutFile .tools/wv/sdk.zip
  Expand-Archive .tools/wv/sdk.zip -DestinationPath .tools/wv
}
node web/build.cjs
if($LASTEXITCODE){throw 'HTML build failed'}
New-Item -ItemType Directory -Force build/native | Out-Null
$html=Get-Content dist/Peeker.html -Raw -Encoding utf8
$bridge=Get-Content windows/bridge.js -Raw -Encoding utf8
[IO.File]::WriteAllText("$PWD/build/native/page.html",$html.Replace('</body>',"<script>$bridge</script></body>"))
rc.exe /nologo /fo build\native\app.res windows\app.rc
if($LASTEXITCODE){throw 'resource build failed'}
cl.exe /nologo /O2 /EHsc /std:c++17 /MT /utf-8 /DUNICODE /D_UNICODE /I"$native\include" windows\main.cpp /Fo:build\native\app.obj /Fe:dist\PeekerLite.exe /link /SUBSYSTEM:WINDOWS build\native\app.res "$native\x64\WebView2LoaderStatic.lib" user32.lib gdi32.lib shell32.lib ole32.lib shlwapi.lib version.lib advapi32.lib oleaut32.lib
if($LASTEXITCODE){throw 'native build failed'}
