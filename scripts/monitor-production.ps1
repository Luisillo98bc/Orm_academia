<#
.SYNOPSIS
  Monitor de salud de producción para VALTEKIA ACADEMY (Windows / Docker).
  Verifica contenedores, túnel Cloudflare, endpoint público /api/v1/health y uso de disco.
  Envía alertas por correo SMTP (usando deploy/.env.production) y/o webhook JSON.
#>
param(
  [switch]$TestAlert
)

$ErrorActionPreference = 'Stop'

$RootDir = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $RootDir 'deploy\.env.production'
$LogDir = Join-Path $RootDir 'deploy\logs'
$LogFile = Join-Path $LogDir 'monitor.log'
$StateFile = Join-Path $LogDir 'monitor-state.json'

if (-not (Test-Path $LogDir)) {
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
}

# Rotación simple del log (> 2 MB)
if ((Test-Path $LogFile) -and ((Get-Item $LogFile).Length -gt 2MB)) {
  Move-Item -Force $LogFile "$LogFile.bak"
}

function Read-EnvMap {
  param([string]$Path)
  $map = @{}
  if (-not (Test-Path $Path)) { return $map }
  foreach ($line in Get-Content $Path) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith('#')) { continue }
    $idx = $trimmed.IndexOf('=')
    if ($idx -le 0) { continue }
    $key = $trimmed.Substring(0, $idx).Trim()
    $val = $trimmed.Substring($idx + 1).Trim().Trim('"').Trim("'")
    $map[$key] = $val
  }
  return $map
}

function Write-MonitorLog {
  param([string]$Message)
  $ts = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  $entry = "$ts $Message"
  Add-Content -Path $LogFile -Value $entry -Encoding UTF8
  Write-Output $entry
}

function Send-AlertNotification {
  param(
    [hashtable]$EnvMap,
    [string]$Subject,
    [string]$Body
  )

  # 1) Webhook JSON (Discord / Slack / n8n / Telegram relay)
  $webhook = $EnvMap['MONITOR_ALERT_WEBHOOK_URL']
  if ($webhook) {
    try {
      $payload = if ($webhook -match 'discord\.com/api/webhooks') {
        @{ content = "**$Subject**`n$Body" } | ConvertTo-Json -Compress
      } else {
        @{ text = "$Subject`n$Body" } | ConvertTo-Json -Compress
      }
      Invoke-RestMethod -Uri $webhook -Method Post -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($payload)) -TimeoutSec 15 | Out-Null
      Write-MonitorLog 'INFO Alerta enviada por webhook'
    } catch {
      Write-MonitorLog "WARN No se pudo enviar webhook: $($_.Exception.Message)"
    }
  }

  # 2) Correo SMTP (reutiliza la configuración MAIL_* de deploy/.env.production)
  $smtpHost = $EnvMap['MAIL_HOST']
  $smtpPort = if ($EnvMap['MAIL_PORT']) { [int]$EnvMap['MAIL_PORT'] } else { 587 }
  $smtpUser = $EnvMap['MAIL_USER']
  $smtpPass = $EnvMap['MAIL_PASS']
  $toEmail = if ($EnvMap['MONITOR_ALERT_EMAIL']) { $EnvMap['MONITOR_ALERT_EMAIL'] } else { $EnvMap['INITIAL_ADMIN_EMAIL'] }

  if ($smtpHost -and $smtpUser -and $smtpPass -and $toEmail) {
    try {
      $mail = New-Object System.Net.Mail.MailMessage
      $mail.From = $smtpUser
      $mail.To.Add($toEmail)
      $mail.Subject = $Subject
      $mail.Body = $Body
      $mail.IsBodyHtml = $false

      $client = New-Object System.Net.Mail.SmtpClient($smtpHost, $smtpPort)
      $client.EnableSsl = $true
      $client.Timeout = 15000
      $client.Credentials = New-Object System.Net.NetworkCredential($smtpUser, $smtpPass)
      $client.Send($mail)
      $mail.Dispose()
      $client.Dispose()
      Write-MonitorLog "INFO Alerta enviada por correo a $toEmail"
    } catch {
      Write-MonitorLog "WARN No se pudo enviar alerta SMTP: $($_.Exception.Message)"
    }
  }
}

$envMap = Read-EnvMap -Path $EnvFile

if ($TestAlert) {
  $hostName = $env:COMPUTERNAME
  Send-AlertNotification -EnvMap $envMap `
    -Subject "[VALTEKIA] Prueba de alerta de monitoreo" `
    -Body "Esta es una prueba manual del monitor de produccion ejecutada desde $hostName el $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))."
  exit 0
}

$alerts = New-Object System.Collections.Generic.List[string]

# 1. Verificar Docker daemon y contenedores
try {
  $null = docker info --format '{{.ServerVersion}}' 2>$null
  if ($LASTEXITCODE -ne 0) {
    $alerts.Add('docker: el motor Docker no responde')
  } else {
    $services = @(
      @{ Name = 'academia_virtual_db'; NeedHealth = $true },
      @{ Name = 'academia_virtual_minio'; NeedHealth = $true },
      @{ Name = 'academia_virtual_clamav'; NeedHealth = $true },
      @{ Name = 'academia_virtual_backend'; NeedHealth = $true },
      @{ Name = 'academia_virtual_frontend'; NeedHealth = $true },
      @{ Name = 'academia_virtual_cloudflared'; NeedHealth = $false }
    )
    foreach ($svc in $services) {
      $inspect = docker inspect --format '{{.State.Status}}|{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' $svc.Name 2>$null
      if ($LASTEXITCODE -ne 0 -or -not $inspect) {
        $alerts.Add("$($svc.Name): contenedor no encontrado")
        continue
      }
      $parts = $inspect.Trim().Split('|')
      $state = $parts[0]
      $health = if ($parts.Length -gt 1) { $parts[1] } else { 'none' }
      if ($state -ne 'running') {
        $alerts.Add("$($svc.Name): estado=$state")
      } elseif ($svc.NeedHealth -and $health -ne 'healthy') {
        $alerts.Add("$($svc.Name): health=$health")
      }
    }
  }
} catch {
  $alerts.Add("docker: error al consultar contenedores ($($_.Exception.Message))")
}

# 2. Verificar endpoint público a través de Cloudflare Tunnel
$siteUrl = if ($envMap['FRONTEND_URL']) { $envMap['FRONTEND_URL'].TrimEnd('/') } else { '' }
if ($siteUrl -and $siteUrl.StartsWith('https://')) {
  $healthUrl = "$siteUrl/api/v1/health"
  try {
    $resp = Invoke-RestMethod -Uri $healthUrl -Method Get -TimeoutSec 12
    if ($resp.status -ne 'ok' -or $resp.database -ne 'up') {
      $alerts.Add("endpoint $healthUrl respondio estado anomalo")
    }
  } catch {
    $alerts.Add("endpoint $healthUrl no responde ($($_.Exception.Message))")
  }
}

# 3. Verificar espacio en disco (unidad donde vive el proyecto)
$driveLetter = (Split-Path -Qualifier $RootDir).TrimEnd(':')
$diskLimit = if ($envMap['DISK_ALERT_PERCENT'] -match '^\d+$') { [int]$envMap['DISK_ALERT_PERCENT'] } else { 85 }
try {
  $drive = Get-PSDrive -Name $driveLetter -ErrorAction Stop
  $total = $drive.Used + $drive.Free
  if ($total -gt 0) {
    $usedPct = [math]::Round(($drive.Used / $total) * 100)
    if ($usedPct -ge $diskLimit) {
      $alerts.Add("disco ${driveLetter}: ${usedPct}% usado (limite ${diskLimit}%)")
    }
  }
} catch {
  $alerts.Add("disco ${driveLetter}: no se pudo medir uso")
}

# 4. Comparar contra estado previo para evitar spam y avisar al recuperarse
$prevState = @{ status = 'OK'; lastAlertAt = $null }
if (Test-Path $StateFile) {
  try {
    $parsed = Get-Content $StateFile -Raw | ConvertFrom-Json
    $prevState.status = [string]$parsed.status
    $prevState.lastAlertAt = $parsed.lastAlertAt
  } catch { }
}

$nowUtc = (Get-Date).ToUniversalTime()

if ($alerts.Count -eq 0) {
  Write-MonitorLog 'OK academia production'
  if ($prevState.status -eq 'ALERT') {
    Send-AlertNotification -EnvMap $envMap `
      -Subject '[VALTEKIA] RECUPERADO: Academia operativa' `
      -Body "Todos los contenedores y el acceso publico ($siteUrl) volvieron a estar operativos el $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))."
  }
  @{ status = 'OK'; checkedAt = $nowUtc.ToString('o'); lastAlertAt = $null } | ConvertTo-Json | Set-Content -Path $StateFile -Encoding UTF8
  exit 0
}

$summary = ($alerts -join '; ')
Write-MonitorLog "ALERT academia production: $summary"

$shouldNotify = $prevState.status -ne 'ALERT'
if (-not $shouldNotify -and $prevState.lastAlertAt) {
  try {
    $lastDt = [DateTime]::Parse($prevState.lastAlertAt).ToUniversalTime()
    if (($nowUtc - $lastDt).TotalMinutes -ge 60) { $shouldNotify = $true }
  } catch { $shouldNotify = $true }
}

$nextLastAlertAt = $prevState.lastAlertAt
if ($shouldNotify) {
  Send-AlertNotification -EnvMap $envMap `
    -Subject '[VALTEKIA] ALERTA: Incidencia detectada en el servidor' `
    -Body "Se detectaron incidencias el $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss')):`n`n- $($alerts -join "`n- ")`n`nRevisa el servidor y Docker Compose cuanto antes."
  $nextLastAlertAt = $nowUtc.ToString('o')
}

@{ status = 'ALERT'; checkedAt = $nowUtc.ToString('o'); lastAlertAt = $nextLastAlertAt; issues = @($alerts) } | ConvertTo-Json | Set-Content -Path $StateFile -Encoding UTF8
exit 1
