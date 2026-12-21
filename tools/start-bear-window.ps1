param([switch]$BuildOnly)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dir = Join-Path $root 'runtime\window'
$exe = Join-Path $dir 'BearRunStage.exe'
$ffmpeg = Join-Path $root '试播工具\relay-ffmpeg.exe'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path -LiteralPath $ffmpeg -PathType Leaf)) { throw '请先运行「检查环境.cmd」恢复运行库。' }
if (!(Test-Path -LiteralPath $compiler -PathType Leaf)) { throw '缺少 Windows .NET Framework 4 编译器。' }
if (Get-Process -Name BearRunStage -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) {
    if ($BuildOnly) { throw '请先关闭跑操团竖屏窗口再编译。' }
    Write-Host '独立竖屏窗口已运行。'
    exit 0
}
New-Item -ItemType Directory -Path $dir -Force | Out-Null
& $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ "/out:$exe" /r:System.Drawing.dll /r:System.Windows.Forms.dll (Join-Path $PSScriptRoot 'BearRunStage.cs') (Join-Path $PSScriptRoot 'BearWindowAudio.cs') (Join-Path $PSScriptRoot 'BearFrameQueue.cs')
if ($LASTEXITCODE -ne 0) { throw '编译竖屏程序失败。' }
if ($BuildOnly) { exit 0 }
try {
    $state = Invoke-RestMethod -Uri 'http://127.0.0.1:8810/status' -TimeoutSec 3 -MaximumRedirection 0
} catch { throw '请先用「启动直播画面.cmd」打开本机控制台。' }
if (!$state.ready -or !$state.encoder -or $state.preview) { throw '请先在本机控制台启动视频源，等到画面就绪。' }
# This is the actual visible source selected by the user in Live Companion.
Start-Process -FilePath $exe -WorkingDirectory $dir -ArgumentList ('"' + $ffmpeg + '"') -WindowStyle Normal
Write-Host '窗口素材请选择 BearRunStage.exe，调音台仅采集该应用。不要最小化游戏和直播伴侣。'
