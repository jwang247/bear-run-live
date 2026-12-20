#requires -Version 5.1
<#
Offline Windows x64 runtime installer. Run after cloning or updating.
-VerifyOnly checks both the volume files and the installed files without writing.
#>
[CmdletBinding()]
param([switch]$VerifyOnly)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.IO.Compression
$root = [IO.Path]::GetFullPath([IO.Path]::GetDirectoryName($PSScriptRoot))
$vendor = Join-Path $root 'vendor'
$manifestPath = Join-Path $vendor 'manifest.json'
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$manifest = [IO.File]::ReadAllText($manifestPath, $utf8) | ConvertFrom-Json
if ($manifest.format -ne 1 -or $manifest.platform -ne 'win-x64' -or
    -not [Environment]::Is64BitOperatingSystem) { throw 'Expected a Windows x64 manifest and OS.' }
$sha = [Security.Cryptography.SHA256]::Create()
$checkedDirs = @{}
$prefixes = @{
    python = 'runtime/python/'
    voice = '互动直播V8/voice-runtime/packages/'
    model = '互动直播V8/voice-runtime/kokoro-int8-multi-lang-v1_1/'
    node = 'yierbubu-live/runtime/win-x64/node.exe'
    ffmpeg = '试播工具/relay-ffmpeg.exe'
}
function Test-FileDigest([string]$file, $record) {
    $info = [IO.FileInfo]::new($file)
    if (-not $info.Exists -or $info.Length -ne [long]$record.size) { return $false }
    $stream = $info.OpenRead()
    try {
        $digest = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '')
        return $digest -eq $record.sha256
    } finally {
        $stream.Dispose()
    }
}
function Get-TargetFile([string]$name, [string]$prefix) {
    if (-not $name.StartsWith($prefix, [StringComparison]::Ordinal) -or
        (-not $prefix.EndsWith('/') -and $name -cne $prefix) -or
        $name -match '[:\\*?"<>|\x00-\x1F]|(^|/)(\.{1,2}|[^/]*[ .]|)(/|$)|(^|/)(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|/|$)') {
        throw "Unsafe runtime path: $name"
    }
    $full = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $name))
    if (-not $full.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw "Path outside the repository: $name"
    }
    $at = $full
    while ($at -ne $root -and -not $checkedDirs.ContainsKey($at)) {
        if ([IO.File]::Exists($at) -or [IO.Directory]::Exists($at)) {
            if ([IO.File]::GetAttributes($at) -band [IO.FileAttributes]::ReparsePoint) {
                throw "Refusing a runtime link: $name"
            }
        }
        if ($at -ne $full) { $checkedDirs[$at] = $true }
        $at = [IO.Path]::GetDirectoryName($at)
    }
    return $full
}
$stage = Join-Path $root ('.runtime-restore-' + [Guid]::NewGuid().ToString('N'))
$created = $false
$seen = @{}
$changes = @{}
$checked = 0
try {
    # Check every part before replacing any installed file.
    foreach ($component in $manifest.components) {
        $name = [string]$component.name
        if (-not $prefixes.ContainsKey($name) -or $seen.ContainsKey($name)) { throw "Invalid component: $name" }
        $seen[$name] = $true
        $i = 0
        foreach ($part in $component.parts) {
            $i++
            if ($part.file -cne ('{0}.{1:D3}.part' -f $name, $i) -or
                $part.size -le 0 -or $part.size -ge 40MB -or
                -not (Test-FileDigest (Join-Path $vendor $part.file) $part)) {
                throw "Missing or corrupt runtime part: $($part.file). Restore vendor from the same Git revision and retry."
            }
        }
        if (-not $i) { throw "No parts for $name" }
    }
    if ($seen.Count -ne $prefixes.Count) { throw 'Missing runtime component.' }
    foreach ($component in $manifest.components) {
        $name = [string]$component.name
        $index = @{}
        $missing = @{}
        foreach ($file in $component.files) {
            $target = Get-TargetFile $file.path $prefixes[$name]
            if ($index.ContainsKey($file.path) -or $file.sha256 -notmatch '^[a-f0-9]{64}$' -or
                $file.size -lt 0 -or $file.size -gt 256MB) { throw "Invalid manifest entry: $($file.path)" }
            $index[$file.path] = $file
            if (-not (Test-FileDigest $target $file)) {
                if ($VerifyOnly) { throw "Missing or corrupt runtime file: $($file.path). Run restore-runtime.ps1 without -VerifyOnly." }
                $missing[$file.path] = $target
            }
            $checked++
        }
        if (-not $index.Count) { throw "No runtime files for $name" }
        if (-not $missing.Count) {
            Write-Host "Verified $name ($($index.Count) files)."
            continue
        }
        if (-not $created) {
            [void][IO.Directory]::CreateDirectory($stage)
            $created = $true
        }
        Write-Host "Restoring $name ($($missing.Count) files)..."
        $archiveFile = Join-Path $stage ($name + '.zip')
        $out = [IO.File]::Open($archiveFile, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
        try {
            foreach ($part in $component.parts) {
                $chunk = [IO.File]::OpenRead((Join-Path $vendor $part.file))
                try { $chunk.CopyTo($out) } finally { $chunk.Dispose() }
            }
        } finally { $out.Dispose() }
        $inputFile = [IO.File]::OpenRead($archiveFile)
        try {
            $zip = [IO.Compression.ZipArchive]::new($inputFile, [IO.Compression.ZipArchiveMode]::Read)
            try {
                foreach ($entry in $zip.Entries) {
                    $path = $entry.FullName
                    if (-not $index.ContainsKey($path) -or $index[$path].path -cne $path -or
                        $entry.Length -ne $index[$path].size) { throw "Unexpected archive entry: $path" }
                    if ($missing.ContainsKey($path)) {
                        $temp = [IO.Path]::Combine($stage, $path)
                        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($temp))
                        $stream = $entry.Open()
                        try {
                            $output = [IO.File]::Open($temp, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
                            try { $stream.CopyTo($output) } finally { $output.Dispose() }
                        } finally { $stream.Dispose() }
                        if (-not (Test-FileDigest $temp $index[$path])) { throw "Corrupt extracted file: $path" }
                        $changes[$missing[$path]] = $temp
                    }
                    $index.Remove($path)
                }
                if ($index.Count) { throw "Incomplete runtime archive: $name" }
            } finally { $zip.Dispose() }
        } finally { $inputFile.Dispose() }
        [IO.File]::Delete($archiveFile)
    }
    # Apply only verified files. Never remove other files in the target directories.
    foreach ($target in $changes.Keys) {
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
        if ([IO.File]::Exists($target)) {
            $backup = Join-Path $stage ([Guid]::NewGuid().ToString('N') + '.old')
            [IO.File]::Replace($changes[$target], $target, $backup)
        } else {
            [IO.File]::Move($changes[$target], $target)
        }
    }
    Write-Host "Offline runtime ready. Checked $checked files, restored $($changes.Count)."
} finally {
    $sha.Dispose()
    if ($created -and [IO.Directory]::Exists($stage)) {
        $resolved = (Resolve-Path -LiteralPath $stage).ProviderPath
        if ([IO.Path]::GetDirectoryName($resolved) -eq $root -and
            [IO.Path]::GetFileName($resolved) -match '^\.runtime-restore-[a-f0-9]{32}$' -and
            -not ([IO.File]::GetAttributes($resolved) -band [IO.FileAttributes]::ReparsePoint)) {
            Remove-Item -LiteralPath $resolved -Recurse -Force
        }
    }
}
