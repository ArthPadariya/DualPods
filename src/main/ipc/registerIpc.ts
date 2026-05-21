import { BrowserWindow, ipcMain } from 'electron'
import type { EngineSnapshot } from '../../shared/contracts'
import { IPC_CHANNELS } from '../../shared/contracts'
import { startSyncRequestSchema } from '../../shared/validation'
import type { AudioEngineService } from '../services/audio/AudioEngineService'
import type { BluetoothService } from '../services/bluetooth/BluetoothService'
import type { EnvironmentValidator } from '../services/EnvironmentValidator'
import type { EventBus } from '../services/telemetry/EventBus'

interface IpcDependencies {
  audio: AudioEngineService
  bluetooth: BluetoothService
  environment: EnvironmentValidator
  events: EventBus
}

export function registerIpc({ audio, bluetooth, environment, events }: IpcDependencies): void {
  async function buildSnapshot(): Promise<EngineSnapshot> {
    const [checks, devices] = await Promise.all([environment.validate(), bluetooth.scanAudioDevices()])
    return audio.snapshot(checks, devices)
  }

  ipcMain.handle(IPC_CHANNELS.getSnapshot, buildSnapshot)
  ipcMain.handle(IPC_CHANNELS.validateEnvironment, () => environment.validate())
  ipcMain.handle(IPC_CHANNELS.scanBluetooth, () => bluetooth.scanAudioDevices())
  ipcMain.handle(IPC_CHANNELS.openPairingSettings, () => bluetooth.openPairingSettings())
  ipcMain.handle(IPC_CHANNELS.startSync, async (_event, payload: unknown) => {
    const request = startSyncRequestSchema.parse(payload)
    const state = await audio.start(request)
    events.emitSnapshot(await buildSnapshot())
    return state
  })
  ipcMain.handle(IPC_CHANNELS.stopSync, async () => {
    const state = await audio.stop()
    events.emitSnapshot(await buildSnapshot())
    return state
  })

  events.onSnapshot((snapshot) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send(IPC_CHANNELS.engineUpdate, snapshot)
    }
  })
}
