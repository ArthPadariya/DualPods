import { contextBridge, ipcRenderer } from 'electron'
import type { DualPodsApi, EngineSnapshot, StartSyncRequest } from '../../shared/contracts'
import { IPC_CHANNELS } from '../../shared/contracts'

const api: DualPodsApi = {
  getSnapshot: () => ipcRenderer.invoke(IPC_CHANNELS.getSnapshot),
  validateEnvironment: () => ipcRenderer.invoke(IPC_CHANNELS.validateEnvironment),
  scanBluetoothAudioDevices: () => ipcRenderer.invoke(IPC_CHANNELS.scanBluetooth),
  openPairingSettings: () => ipcRenderer.invoke(IPC_CHANNELS.openPairingSettings),
  startSync: (request: StartSyncRequest) => ipcRenderer.invoke(IPC_CHANNELS.startSync, request),
  stopSync: () => ipcRenderer.invoke(IPC_CHANNELS.stopSync),
  onEngineUpdate: (callback: (snapshot: EngineSnapshot) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: EngineSnapshot): void => callback(snapshot)
    ipcRenderer.on(IPC_CHANNELS.engineUpdate, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.engineUpdate, listener)
  }
}

contextBridge.exposeInMainWorld('dualpods', api)
