import type { StartSyncRequest, SyncSessionState } from '../../../shared/contracts'
import type { NativeDualPodsModule } from '../../../shared/native'
import type { OutputRoute } from './OutputDeviceRouter'

export class SystemAudioDuplicationPipeline {
  constructor(private readonly native?: NativeDualPodsModule) {}

  async start(request: StartSyncRequest, route: OutputRoute): Promise<SyncSessionState> {
    if (!this.native?.startWasapiLoopbackCapture || !this.native?.startSynchronizedRender) {
      throw new Error('System audio duplication requires the native WASAPI loopback capture and multi-endpoint render pipeline.')
    }

    await this.native.startWasapiLoopbackCapture()
    return this.native.startSynchronizedRender({
      ...request,
      deviceIds: [route.primary.id, route.secondary.id]
    })
  }

  async stop(): Promise<SyncSessionState | undefined> {
    return this.native?.stopSynchronizedRender?.()
  }
}
