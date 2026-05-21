import type { AudioEndpoint, BluetoothAudioDevice, LatencySample, StartSyncRequest, SyncSessionState } from './contracts'

export interface NativeDualPodsModule {
  enumerateBluetoothAudioDevices(): Promise<BluetoothAudioDevice[]>
  enumerateAudioEndpoints(): Promise<AudioEndpoint[]>
  pairBluetoothDevice(deviceId: string): Promise<void>
  connectBluetoothAudioDevice(deviceId: string): Promise<void>
  startWasapiLoopbackCapture(): Promise<void>
  startSynchronizedRender(request: StartSyncRequest): Promise<SyncSessionState>
  stopSynchronizedRender(): Promise<SyncSessionState>
  runLatencyCalibration(deviceIds: [string, string]): Promise<LatencySample[]>
}

export interface NativeLoadResult {
  module?: NativeDualPodsModule
  error?: Error
  path?: string
}
