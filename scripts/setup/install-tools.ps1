# Installs the free command-line tools the engine needs, as portable builds on drive E.
# Nothing is installed system-wide and PATH is not changed. Paths are written to tools.json.
#
#   powershell -ExecutionPolicy Bypass -File scripts\setup\install-tools.ps1
param(
  [string]$AppsDir = 'E:\Apps',
  [string]$RepoDir = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path,
  [string]$UvVersion = '0.13.13'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$downloads = Join-Path $AppsDir '_downloads'
New-Item -ItemType Directory -Force -Path $downloads | Out-Null

function Read-TextFromUrl([string]$Url) {
  $content = (Invoke-WebRequest -Uri $Url -UseBasicParsing).Content
  if ($content -is [byte[]]) { return [Text.Encoding]::ASCII.GetString($content) }
  return [string]$content
}

function Get-VerifiedDownload([string]$Url, [string]$ChecksumUrl, [string]$OutFile) {
  Write-Output "download: $Url"
  Invoke-WebRequest -Uri $Url -OutFile $OutFile -UseBasicParsing
  $expected = ((Read-TextFromUrl $ChecksumUrl).Trim() -split '\s+')[0].ToLowerInvariant()
  $actual = (Get-FileHash -Path $OutFile -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($expected -ne $actual) { throw "checksum mismatch for ${OutFile}: expected $expected, got $actual" }
  Write-Output "checksum ok: $OutFile"
}

# uv: Python and package manager
$uvDir = Join-Path $AppsDir 'uv'
$uvExe = Join-Path $uvDir 'uv.exe'
if (-not (Test-Path $uvExe)) {
  $zip = Join-Path $downloads "uv-$UvVersion.zip"
  $base = "https://github.com/astral-sh/uv/releases/download/$UvVersion/uv-x86_64-pc-windows-msvc.zip"
  Get-VerifiedDownload $base "$base.sha256" $zip
  $extract = Join-Path $downloads 'uv-extract'
  if (Test-Path $extract) { Remove-Item $extract -Recurse -Force }
  Expand-Archive -Path $zip -DestinationPath $extract
  New-Item -ItemType Directory -Force -Path $uvDir | Out-Null
  Get-ChildItem -Path $extract -Recurse -Filter '*.exe' | Copy-Item -Destination $uvDir
}
Write-Output ("uv: " + (& $uvExe --version))

# FFmpeg: full build with the analysis filters used by media QA
$ffDir = Join-Path $AppsDir 'ffmpeg'
$ffmpegExe = Join-Path $ffDir 'bin\ffmpeg.exe'
$ffprobeExe = Join-Path $ffDir 'bin\ffprobe.exe'
if (-not (Test-Path $ffmpegExe)) {
  $zip = Join-Path $downloads 'ffmpeg-release-essentials.zip'
  $base = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
  Get-VerifiedDownload $base "$base.sha256" $zip
  $extract = Join-Path $downloads 'ffmpeg-extract'
  if (Test-Path $extract) { Remove-Item $extract -Recurse -Force }
  Expand-Archive -Path $zip -DestinationPath $extract
  $root = Get-ChildItem -Path $extract -Directory | Select-Object -First 1
  Move-Item -Path $root.FullName -Destination $ffDir
}
Write-Output ("ffmpeg: " + ((& $ffmpegExe -hide_banner -version) | Select-Object -First 1))

Remove-Item $downloads -Recurse -Force

$tools = [ordered]@{
  ffmpeg  = $ffmpegExe.Replace('\', '/')
  ffprobe = $ffprobeExe.Replace('\', '/')
  uv      = $uvExe.Replace('\', '/')
}
$toolsJson = Join-Path $RepoDir 'tools.json'
[IO.File]::WriteAllText($toolsJson, ($tools | ConvertTo-Json) + "`n", (New-Object Text.UTF8Encoding $false))
Write-Output "wrote $toolsJson"
Write-Output "INSTALL_TOOLS_DONE"
