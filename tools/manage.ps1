#requires -Version 5.1
[CmdletBinding()]
param([Parameter(Mandatory=$true)][ValidateSet('Check','Preview','Live','Update')][string]$Action)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$root = [IO.Path]::GetDirectoryName($PSScriptRoot)
Set-Location -LiteralPath $root
$game = Join-Path $root '跑操团V12'
$node = Join-Path $root 'yierbubu-live\runtime\win-x64\node.exe'

function Find-GitExe {
    $cmd = Get-Command 'git.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    foreach ($candidate in @(
        "$env:ProgramFiles\Git\cmd\git.exe",
        "$env:LOCALAPPDATA\Programs\Git\cmd\git.exe",
        "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\git\cmd\git.exe"
    )) {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
    }
    throw '未找到 Git。请先安装 Git for Windows 或让本机 Codex 配好 Git。'
}
function Invoke-RepoGit {
    $out = & $git -C $root @args
    if ($LASTEXITCODE -ne 0) { throw 'Git 操作失败，请检查网络、仓库权限和 Git 登录状态。' }
    return $out
}
function Test-StageStopped {
    $ports = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    $busy = @($ports | Where-Object { $_.Port -in @(8799,8810,8912) } | ForEach-Object { $_.Port } | Sort-Object -Unique)
    if ($busy.Count) { throw ("检测到本机舞台或试玩端口在使用（" + ($busy -join '、') + "）。请先结束本场并关闭本机舞台和试玩，再更新。") }
}
function Update-Game {
    Test-StageStopped
    $git = Find-GitExe
    if (-not (Test-Path -LiteralPath (Join-Path $root '.git'))) { throw '请用 Git 克隆项目后再更新。' }
    $branch = Invoke-RepoGit branch --show-current
    if ($branch -cne 'main') { throw '当前不在 main 分支，请让 Codex 检查本机改动。' }
    if (Invoke-RepoGit status --porcelain --untracked-files=normal) { throw '目录中有本地改动。为避免覆盖，已暂停更新，请让 Codex 检查。' }
    $before = Invoke-RepoGit rev-parse HEAD
    Invoke-RepoGit fetch --no-tags origin refs/heads/main:refs/remotes/origin/main
    $target = Invoke-RepoGit rev-parse refs/remotes/origin/main
    if ((Invoke-RepoGit merge-base HEAD $target) -ne $before) { throw '本地有独立提交，已保留。请让 Codex 合并后再更新。' }
    Test-StageStopped
    if ((Invoke-RepoGit status --porcelain --untracked-files=normal) -or (Invoke-RepoGit rev-parse HEAD) -ne $before) { throw '目录在更新时发生变动，已暂停。' }
    Invoke-RepoGit merge --ff-only $target
    Write-Host ("当前版本 " + (Invoke-RepoGit rev-parse --short HEAD))
    # Use the newly fetched scripts for checks, even when this file changed.
    & powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'manage.ps1') -Action Check
    if ($LASTEXITCODE -ne 0) { throw '已拉取代码，但自检未通过，请勿开播。' }
}
try {
    if ($Action -eq 'Update') { Update-Game; exit 0 }
    & (Join-Path $PSScriptRoot 'restore-runtime.ps1')
    foreach ($file in @($node, (Join-Path $game 'StudioPanel-v8.exe'))) {
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "缺少文件 $file" }
    }
    Set-Location -LiteralPath $game
    if ($Action -eq 'Check') {
        & (Join-Path $PSScriptRoot 'StudioThanks.ps1') -SelfTest
        if (!$?) { throw '公屏致谢离线自检未通过。' }
        & $node .\start.mjs --preview --check
        if ($LASTEXITCODE -ne 0) { throw '素材或编码器自检未通过。' }
        & $node (Join-Path $PSScriptRoot 'smoke-test.mjs')
        if ($LASTEXITCODE -ne 0) { throw '试玩或离线奶音自检未通过。' }
        & $node --test --test-concurrency=2 --test-reporter=dot
        if ($LASTEXITCODE -ne 0) { throw '游戏自动测试未通过。' }
        Write-Host '环境自检通过。未连接真实互动，未开播。' -ForegroundColor Green
    } elseif ($Action -eq 'Preview') {
        & $node .\start.mjs --preview --open
        if ($LASTEXITCODE -ne 0) { throw '试玩启动失败。' }
    } else {
        & $node .\start.mjs --phone --open
        if ($LASTEXITCODE -ne 0) { throw '本机直播画面启动失败。' }
    }
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
