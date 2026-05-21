import type { AudioEndpoint, EngineSnapshot, StartSyncRequest, SyncSessionState } from '../../../shared/contracts'
import type { NativeDualPodsModule } from '../../../shared/native'
import { logger } from '../../app/logger'
import { OutputDeviceRouter } from './OutputDeviceRouter'
import { SystemAudioDuplicationPipeline } from './SystemAudioDuplicationPipeline'
import { normalizeAudioEndpoint } from './audioEndpointRouting'

const idleSync: SyncSessionState = {
  running: false,
  selectedDeviceIds: [],
  mode: 'music',
  targetLatencyMs: 160,
  lastSamples: [],
  status: 'idle'
}

export class AudioEngineService {
  private sync: SyncSessionState = idleSync
  private readonly router = new OutputDeviceRouter()
  private readonly duplicationPipeline: SystemAudioDuplicationPipeline

  constructor(private readonly native?: NativeDualPodsModule) {
    this.duplicationPipeline = new SystemAudioDuplicationPipeline(native)
  }

  getSyncState(): SyncSessionState {
    return this.sync
  }

  async enumerateEndpoints(): Promise<AudioEndpoint[]> {
    if (!this.native?.enumerateAudioEndpoints) return []
    try {
      const endpoints = await this.native.enumerateAudioEndpoints()
      return endpoints.map(normalizeAudioEndpoint)
    } catch (error) {
      logger.error('Audio endpoint enumeration failed', error)
      throw error
    }
  }

  async start(request: StartSyncRequest): Promise<SyncSessionState> {
    const endpoints = await this.enumerateEndpoints()
    const route = this.router.selectRoute(request, endpoints)
    this.sync = {
      ...idleSync,
      selectedDeviceIds: route.endpoints.map((endpoint) => endpoint.id),
      mode: request.mode,
      status: 'calibrating',
      message: `Routing system audio to ${route.primary.name} and ${route.secondary.name}.`
    }

    this.sync = await this.duplicationPipeline.start(request, route)
    return this.sync
  }

  async stop(): Promise<SyncSessionState> {
    const stopped = await this.duplicationPipeline.stop()
    if (stopped) {
      this.sync = stopped
      return this.sync
    }

    this.sync = { ...idleSync }
    return this.sync
  }

  async snapshot(environment: EngineSnapshot['environment'], bluetoothDevices: EngineSnapshot['bluetoothDevices']): Promise<EngineSnapshot> {
    const endpoints = await this.enumerateEndpoints().catch(() => [])
    return {
      environment,
      endpoints,
      bluetoothDevices,
      sync: this.sync
    }
  }
}
