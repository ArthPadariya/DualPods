export type CapabilityState = 'ready' | 'degraded' | 'missing' | 'unsupported'

export interface EnvironmentCheck {
  id: string
  label: string
  state: CapabilityState
  detail: string
  remediation?: string
}

export interface BluetoothAudioDevice {
  id: string
  name: string
  address?: string
  paired: boolean
  connected: boolean
  audioEndpointId?: string
  endpointState?: AudioEndpoint['state']
  endpointFlow?: AudioEndpoint['flow']
  profile?: AudioEndpointProfile
  routable: boolean
  manufacturer?: string
  codec?: AudioCodec
  batteryPercent?: number
  signalStrength?: number
}

export type AudioCodec = 'sbc' | 'aac' | 'aptx' | 'aptx_ll' | 'aptx_hd' | 'ldac' | 'lc3' | 'unknown'
export type AudioEndpointProfile = 'stereo' | 'handsFree' | 'communications' | 'local' | 'unknown'

export interface AudioEndpoint {
  id: string
  name: string
  flow: 'render' | 'capture'
  state: 'active' | 'disabled' | 'notPresent' | 'unplugged' | 'unknown'
  isBluetooth: boolean
  deviceAddress?: string
  profile?: AudioEndpointProfile
  routable: boolean
}

export interface LatencySample {
  timestamp: number
  deviceId: string
  measuredLatencyMs: number
  appliedDelayMs: number
  driftPpm: number
  confidence: number
}

export interface SyncSessionState {
  running: boolean
  selectedDeviceIds: string[]
  mode: 'music' | 'movie' | 'calibration'
  masterClockDeviceId?: string
  targetLatencyMs: number
  lastSamples: LatencySample[]
  status: 'idle' | 'calibrating' | 'synchronized' | 'correcting' | 'error'
  message?: string
}

export interface EngineSnapshot {
  environment: EnvironmentCheck[]
  endpoints: AudioEndpoint[]
  bluetoothDevices: BluetoothAudioDevice[]
  sync: SyncSessionState
}

export interface StartSyncRequest {
  deviceIds: [string, string]
  mode: SyncSessionState['mode']
  manualOffsetMs?: Record<string, number>
}

export interface DualPodsApi {
  getSnapshot(): Promise<EngineSnapshot>
  validateEnvironment(): Promise<EnvironmentCheck[]>
  scanBluetoothAudioDevices(): Promise<BluetoothAudioDevice[]>
  openPairingSettings(): Promise<void>
  startSync(request: StartSyncRequest): Promise<SyncSessionState>
  stopSync(): Promise<SyncSessionState>
  onEngineUpdate(callback: (snapshot: EngineSnapshot) => void): () => void
}

export const IPC_CHANNELS = {
  getSnapshot: 'dualpods:get-snapshot',
  validateEnvironment: 'dualpods:validate-environment',
  scanBluetooth: 'dualpods:scan-bluetooth',
  openPairingSettings: 'dualpods:open-pairing-settings',
  startSync: 'dualpods:start-sync',
  stopSync: 'dualpods:stop-sync',
  engineUpdate: 'dualpods:engine-update'
} as const
