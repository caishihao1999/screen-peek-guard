$ErrorActionPreference='Stop'
$name='Peeker-LAN-HTTPS-10.168.21.30'
if (!(Get-NetFirewallRule -Name $name -ErrorAction SilentlyContinue)){
 New-NetFirewallRule -Name $name -DisplayName $name -Direction Inbound -Action Allow -Profile Private -Protocol TCP -LocalAddress 10.168.21.30 -LocalPort 443 -RemoteAddress 10.168.21.0/24 -Program "$PSScriptRoot\runtime\nginx.exe" -EdgeTraversalPolicy Block
}
Get-NetFirewallRule -Name $name | Format-Table DisplayName,Enabled,Action
