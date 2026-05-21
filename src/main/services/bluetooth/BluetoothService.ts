import { shell } from 'electron'
import type { BluetoothAudioDevice } from '../../../shared/contracts'
import type { NativeDualPodsModule } from '../../../shared/native'
import { logger } from '../../app/logger'
import { normalizeAudioEndpoint, playbackDevicesFromEndpoints } from '../audio/audioEndpointRouting'
import { PowerShellBluetoothAdapter } from './PowerShellBluetoothAdapter'

export class BluetoothService {
  private readonly fallback = new PowerShellBluetoothAdapter()

  constructor(private readonly native?: NativeDualPodsModule) {}

  async scanAudioDevices(): Promise<BluetoothAudioDevice[]> {
    if (this.native?.enumerateAudioEndpoints) {
      try {
        const endpoints = await this.native.enumerateAudioEndpoints()
        return playbackDevicesFromEndpoints(endpoints.map(normalizeAudioEndpoint))
      } catch (error) {
        logger.warn('Native Windows audio endpoint enumeration failed; falling back to paired Windows devices.', error)
      }
    }

    return this.fallback.enumeratePairedAudioDevices()
  }

  async connectAudioDevice(deviceId: string): Promise<void> {
    if (!this.native?.connectBluetoothAudioDevice) {
      throw new Error(
        'Connecting Bluetooth audio devices requires the native Windows Bluetooth module. Run npm run rebuild:native after installing Visual Studio C++ Build Tools.'
      )
    }
    await this.native.connectBluetoothAudioDevice(deviceId)
  }

  async pairDevice(deviceId: string): Promise<void> {
    if (!this.native?.pairBluetoothDevice) {
      throw new Error(
        'Pairing requires the native Windows Bluetooth module because Windows does not expose reliable classic-audio pairing through Electron.'
      )
    }
    await this.native.pairBluetoothDevice(deviceId)
  }

  async openPairingSettings(): Promise<void> {
    await shell.openExternal('ms-settings:bluetooth')
  }
}
