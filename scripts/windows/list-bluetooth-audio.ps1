$ErrorActionPreference = "Stop"

Get-PnpDevice -PresentOnly |
  Where-Object {
    ($_.Class -in @("Bluetooth", "MEDIA", "AudioEndpoint")) -and
    ($_.FriendlyName -match "(Headphone|Headset|Earbud|Stereo|Hands-Free|A2DP|Bluetooth)")
  } |
  Select-Object InstanceId,FriendlyName,Name,Status,Class,Manufacturer |
  ConvertTo-Json -Depth 4
