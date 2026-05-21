import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { BluetoothAudioDevice } from '../../../shared/contracts'
import { logger } from '../../app/logger'

const execFileAsync = promisify(execFile)

interface PnpAudioDevice {
  InstanceId?: string
  FriendlyName?: string
  Name?: string
  Status?: string
  Class?: string
  Manufacturer?: string
}

function normalizeDevice(raw: PnpAudioDevice): BluetoothAudioDevice | undefined {
  const id = raw.InstanceId
  const name = raw.FriendlyName ?? raw.Name
  if (!id || !name) return undefined

  const connected = raw.Status?.toLowerCase() === 'ok'
  const addressMatch = id.match(/([0-9A-F]{12})/i)

  return {
    id,
    name,
    address: addressMatch?.[1],
    paired: true,
    connected,
    endpointState: connected ? 'active' : 'unknown',
    endpointFlow: 'render',
    profile: name.toLowerCase().includes('hands-free') || name.toLowerCase().includes('handsfree') ? 'handsFree' : 'unknown',
    routable: false,
    manufacturer: raw.Manufacturer,
    codec: 'unknown'
  }
}

export class PowerShellBluetoothAdapter {
  async enumeratePairedAudioDevices(): Promise<BluetoothAudioDevice[]> {
    const command = [
      "$ErrorActionPreference = 'Stop'",
      "$devices = Get-PnpDevice -PresentOnly | Where-Object {",
      "  ($_.Class -in @('Bluetooth','MEDIA','AudioEndpoint')) -and",
      "  ($_.FriendlyName -match '(Headphone|Headset|Earbud|Stereo|Hands-Free|A2DP|Bluetooth)')",
      '} | Select-Object InstanceId,FriendlyName,Name,Status,Class,Manufacturer',
      '$devices | ConvertTo-Json -Depth 4'
    ].join('; ')

    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
        { windowsHide: true, timeout: 20000, maxBuffer: 1024 * 1024 }
      )
      if (!stdout.trim()) return []
      const parsed = JSON.parse(stdout.trim()) as PnpAudioDevice | PnpAudioDevice[]
      return (Array.isArray(parsed) ? parsed : [parsed]).map(normalizeDevice).filter(Boolean) as BluetoothAudioDevice[]
    } catch (error) {
      logger.error('PowerShell Bluetooth enumeration failed', error)
      throw error
    }
  }
}
