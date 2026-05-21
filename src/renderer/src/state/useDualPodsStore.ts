import { create } from 'zustand'
import type { DualPodsApi, EngineSnapshot, StartSyncRequest, SyncSessionState } from '../../../shared/contracts'

type PageId = 'dashboard' | 'pairing' | 'calibration' | 'monitor' | 'settings'

interface DualPodsState {
  activePage: PageId
  snapshot: EngineSnapshot
  calibrationSelectedDeviceIds: string[]
  loading: boolean
  bridgeReady: boolean
  error?: string
  setActivePage(page: PageId): void
  setCalibrationSelectedDeviceIds(deviceIds: string[] | ((current: string[]) => string[])): void
  loadSnapshot(): Promise<void>
  refreshBluetooth(): Promise<void>
  openPairingSettings(): Promise<void>
  startSync(request: StartSyncRequest): Promise<void>
  stopSync(): Promise<void>
  subscribe(): () => void
}

const idleSync: SyncSessionState = {
  running: false,
  selectedDeviceIds: [],
  mode: 'music',
  targetLatencyMs: 160,
  lastSamples: [],
  status: 'idle',
  message: 'Native engine unavailable.'
}

function degradedSnapshot(detail: string): EngineSnapshot {
  return {
    environment: [
      {
        id: 'renderer-ipc-bridge',
        label: 'Renderer IPC bridge',
        state: 'degraded',
        detail,
        remediation: 'Restart DualPods after rebuilding the preload bundle.'
      }
    ],
    endpoints: [],
    bluetoothDevices: [],
    sync: { ...idleSync, message: detail }
  }
}

function getDualPodsApi(): DualPodsApi | undefined {
  const api = window.dualpods
  if (
    api &&
    typeof api.getSnapshot === 'function' &&
    typeof api.validateEnvironment === 'function' &&
    typeof api.scanBluetoothAudioDevices === 'function' &&
    typeof api.openPairingSettings === 'function' &&
    typeof api.startSync === 'function' &&
    typeof api.stopSync === 'function' &&
    typeof api.onEngineUpdate === 'function'
  ) {
    return api
  }

  return undefined
}

function bridgeUnavailableMessage(): string {
  return 'DualPods IPC bridge is unavailable; UI is running in degraded mode.'
}

export const useDualPodsStore = create<DualPodsState>((set, get) => ({
  activePage: 'dashboard',
  snapshot: degradedSnapshot('Waiting for DualPods IPC bridge.'),
  calibrationSelectedDeviceIds: [],
  loading: false,
  bridgeReady: false,
  setActivePage: (page) => set({ activePage: page }),
  setCalibrationSelectedDeviceIds: (deviceIds) =>
    set((state) => {
      const nextDeviceIds = typeof deviceIds === 'function' ? deviceIds(state.calibrationSelectedDeviceIds) : deviceIds
      return { calibrationSelectedDeviceIds: nextDeviceIds.slice(0, 2) }
    }),
  loadSnapshot: async () => {
    set({ loading: true, error: undefined })
    const api = getDualPodsApi()
    if (!api) {
      const message = bridgeUnavailableMessage()
      set({ snapshot: degradedSnapshot(message), loading: false, bridgeReady: false, error: message })
      return
    }

    try {
      const snapshot = await api.getSnapshot()
      set({ snapshot, loading: false, bridgeReady: true })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      set({ snapshot: degradedSnapshot(message), error: message, loading: false, bridgeReady: true })
    }
  },
  refreshBluetooth: async () => {
    const api = getDualPodsApi()
    if (!api) {
      const message = bridgeUnavailableMessage()
      set({ snapshot: degradedSnapshot(message), bridgeReady: false, error: message })
      return
    }

    const devices = await api.scanBluetoothAudioDevices()
    const snapshot = get().snapshot
    set({ snapshot: { ...snapshot, bluetoothDevices: devices }, bridgeReady: true })
  },
  openPairingSettings: async () => {
    const api = getDualPodsApi()
    if (!api) {
      const message = bridgeUnavailableMessage()
      set({ snapshot: degradedSnapshot(message), bridgeReady: false, error: message })
      return
    }

    await api.openPairingSettings()
  },
  startSync: async (request) => {
    const api = getDualPodsApi()
    if (!api) {
      const message = bridgeUnavailableMessage()
      set({ snapshot: degradedSnapshot(message), bridgeReady: false, error: message })
      return
    }

    try {
      const sync = await api.startSync(request)
      set((state) => ({
        snapshot: { ...state.snapshot, sync },
        calibrationSelectedDeviceIds: request.deviceIds,
        bridgeReady: true,
        error: undefined
      }))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      set((state) => ({ snapshot: { ...state.snapshot, sync: { ...state.snapshot.sync, status: 'error', message } }, error: message, bridgeReady: true }))
    }
  },
  stopSync: async () => {
    const api = getDualPodsApi()
    if (!api) {
      const message = bridgeUnavailableMessage()
      set({ snapshot: degradedSnapshot(message), bridgeReady: false, error: message })
      return
    }

    try {
      const sync = await api.stopSync()
      set((state) => ({ snapshot: { ...state.snapshot, sync }, bridgeReady: true, error: undefined }))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      set((state) => ({ snapshot: { ...state.snapshot, sync: { ...state.snapshot.sync, status: 'error', message } }, error: message, bridgeReady: true }))
    }
  },
  subscribe: () => {
    const api = getDualPodsApi()
    if (!api) {
      const message = bridgeUnavailableMessage()
      set({ snapshot: degradedSnapshot(message), bridgeReady: false, error: message })
      return () => undefined
    }

    try {
      const unsubscribe = api.onEngineUpdate((snapshot) => set({ snapshot, bridgeReady: true, error: undefined }))
      set({ bridgeReady: true })
      return unsubscribe
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      set({ snapshot: degradedSnapshot(message), bridgeReady: false, error: message })
      return () => undefined
    }
  }
}))
