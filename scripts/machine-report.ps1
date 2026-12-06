# Posts this PC's fastfetch readout to the hardware page (lunarion31.dev/next/hardware/).
# Setup, once, in PowerShell:
#   winget install fastfetch
#   copy scripts\fastfetch-windows.jsonc to %USERPROFILE%\.config\fastfetch\config.jsonc
#   put the token in %USERPROFILE%\.config\lunarion\machines-token
#   Register it to run every minute (adjust the script path):
#   $a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "C:\path\to\machine-report.ps1"'
#   $t = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)
#   Register-ScheduledTask -TaskName 'Lunarion machine report' -Action $a -Trigger $t
$ErrorActionPreference = 'Stop'
$api = if ($env:LUNARION_API_BASE) { $env:LUNARION_API_BASE } else { 'https://lunarion-widgets.theturtleinwater.workers.dev' }
$token = (Get-Content -Raw "$env:USERPROFILE\.config\lunarion\machines-token").Trim()

# Lines that stay on this machine.
$drop = '^[\s├└─]*\S* (Locale|Terminal) '

$lines = fastfetch --pipe --logo none 2>$null | Where-Object { $_ -and $_ -notmatch $drop }
$body = @{ id = 'pc'; lines = @($lines) } | ConvertTo-Json -Compress
Invoke-RestMethod -Method Post -Uri "$api/api/machines/publish" -TimeoutSec 15 `
  -Headers @{ Authorization = "Bearer $token" } -ContentType 'application/json; charset=utf-8' `
  -Body ([Text.Encoding]::UTF8.GetBytes($body)) | Out-Null
