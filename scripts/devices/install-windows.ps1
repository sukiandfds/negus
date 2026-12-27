param(
  [string]$Device = $env:NEGUS_DEVICE_ID,
  [string]$NodePath = $env:NEGUS_NODE,
  [string]$TunnelPath = $env:NEGUS_CLOUDFLARED,
  [string]$TokenFile = $env:NEGUS_TUNNEL_TOKEN_FILE,
  [int]$Port = $env:NEGUS_PORT,
  [ValidateRange(1,86400)][int]$TimeoutSeconds = 600,
  [ValidateRange(1,3600)][int]$ReadySeconds = 60,
  [switch]$LocalOnly,
  [switch]$NoPrompt
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
Set-Location -LiteralPath $root
$runtime = Join-Path $root runtime
$bin = Join-Path $runtime bin
New-Item -ItemType Directory -Force -Path $bin | Out-Null
$registry = Get-Content "$PSScriptRoot\registry.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$stateFile = Join-Path $runtime 'negus-tunnel.json'
$previous = if (Test-Path $stateFile) { Get-Content $stateFile -Raw -Encoding UTF8 | ConvertFrom-Json }
if (!$Device) { $Device = $previous.deviceId }
if (!$Device -and !$NoPrompt) {
  $registry.devices | Format-Table id,name
  $Device = Read-Host 'Device ID'
}
$entry = $registry.devices | Where-Object { $_.id -ceq $Device }
if (!$entry -or $Device -cnotmatch '^[a-z0-9]+(-[a-z0-9]+)*$') { throw "Select a device from registry.json with -Device" }
if ($previous.deviceId -and $previous.deviceId -ne $Device) {
  throw "This installation belongs to $($previous.deviceId). Use a separate folder for $Device."
}
if (!$TokenFile) { $TokenFile = Join-Path $runtime 'tunnel-token' }
if (!$LocalOnly -and !(Test-Path $TokenFile -PathType Leaf)) {
  if ($NoPrompt) { throw 'Supply -TokenFile or use -LocalOnly' }
  $secret = Read-Host 'Tunnel token (press Enter for local use only)' -AsSecureString
  if ($secret.Length) {
    [IO.File]::WriteAllText($TokenFile, [Net.NetworkCredential]::new('', $secret).Password.Trim())
  } else { $LocalOnly = $true }
}
if (!$LocalOnly) {
  $TokenFile = (Resolve-Path -LiteralPath $TokenFile).Path
  if (!(Get-Item -LiteralPath $TokenFile).Length) { throw "Empty tunnel token file: $TokenFile" }
}

function Invoke-Step($label, $program, $arguments) {
  Write-Host "[$label] $program $arguments"
  $job = Start-Process -FilePath $program -ArgumentList $arguments -WorkingDirectory $root -PassThru -NoNewWindow
  if (!$job.WaitForExit($TimeoutSeconds * 1000)) {
    taskkill.exe /PID $job.Id /T /F | Out-Null
    throw "$label exceeded $TimeoutSeconds seconds. Check connectivity or increase -TimeoutSeconds."
  }
  if ($job.ExitCode -ne 0) { throw "$label failed (exit $($job.ExitCode)). Fix the error above and rerun." }
}

function Find-Tool($override, $name, $package) {
  if ($override) { return (Get-Command $override -ErrorAction Stop).Source }
  $portable = Join-Path $bin $name
  if (Test-Path $portable -PathType Leaf) { return $portable }
  $command = Get-Command $name -ErrorAction SilentlyContinue
  if (!$command -and (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
    Invoke-Step "Install $name" winget.exe "install --id $package --exact --disable-interactivity --accept-source-agreements --accept-package-agreements" | Out-Host
    $env:Path += ';' + [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
    $command = Get-Command $name -ErrorAction SilentlyContinue
  }
  if (!$command) { throw "Install $package, put $name in $bin or supply its path." }
  return $command.Source
}

$node = Find-Tool $NodePath node.exe OpenJS.NodeJS.LTS
$env:Path = (Split-Path $node) + ';' + $env:Path
Invoke-Step 'Node runtime (use Node 24 LTS or specify -NodePath)' $node '-e "require(''node:sqlite'');Promise.withResolvers();if(!require(''node:zlib'').zstdDecompressSync)process.exit(1)"'
if ($Port) { $env:NEGUS_PORT = [string]$Port }
Invoke-Step 'Device and port' $node "scripts/devices/configure.mjs $Device --prepare"
$plan = Get-Content "$runtime\device-plan.json" -Raw -Encoding UTF8 | ConvertFrom-Json
if (!$LocalOnly) { $tunnel = Find-Tool $TunnelPath cloudflared.exe Cloudflare.cloudflared }
$env:CI = 'true'
$pm = (Get-Content package.json -Raw | ConvertFrom-Json).packageManager
$pnpm = Get-Command pnpm.cmd -ErrorAction SilentlyContinue
$runner = if ($pnpm) { $pnpm.Source } else { (Get-Command npx.cmd).Source }
$prefix = if (!$pnpm) { "--yes $pm " } else { '' }
if (!(Get-Command codex -ErrorAction SilentlyContinue) -and !$env:CODEX_APP_SERVER_BIN) {
  Invoke-Step 'Install Codex' npm.cmd 'install -g @openai/codex'
}
Invoke-Step 'Server dependencies' $runner "${prefix}install --frozen-lockfile"
Invoke-Step 'Web dependencies' $runner "${prefix}--dir ui-feishu install --frozen-lockfile --ignore-workspace"
Invoke-Step 'Web build' $runner "${prefix}--dir ui-feishu run build"
Invoke-Step 'Negus initialization' $node 'scripts/negus.mjs init'
Invoke-Step 'Device configuration' $node "scripts/devices/configure.mjs $Device --apply"

$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
function Register-NegusTask($name, $exe, $arguments) {
  $action = New-ScheduledTaskAction -Execute $exe -Argument $arguments -WorkingDirectory $root
  $existing = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  if ($existing -and $existing.Actions[0].WorkingDirectory -ne $root) { throw "$name belongs to a different installation." }
  if ($existing.State -eq 'Running') {
    if ($existing.Actions[0].Arguments -ne $arguments -or $existing.Actions[0].Execute -ne $exe) {
      throw "Stop $name before changing its launch parameters."
    }
    Write-Host "$name already running"
    return
  }
  Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -User $user -Force | Out-Null
  Start-ScheduledTask -TaskName $name
}
Register-NegusTask "Negus-$Device" $node "windows/server/main.mjs --managed-device --port $($plan.port)"
Invoke-Step 'Local readiness' $node "scripts/devices/configure.mjs $Device --ready $ReadySeconds"
if (!$LocalOnly) {
  Register-NegusTask "Negus-$Device-Tunnel" $tunnel ('tunnel run --token-file "' + $TokenFile + '"')
  Invoke-Step 'Public readiness' $node "scripts/devices/configure.mjs $Device --public $ReadySeconds"
}
