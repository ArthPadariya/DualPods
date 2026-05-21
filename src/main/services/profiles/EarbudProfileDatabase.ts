import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import type { AudioCodec } from '../../../shared/contracts'

export interface EarbudProfile {
  deviceName: string
  address?: string
  codec: AudioCodec
  baselineLatencyMs: number
  jitterMs: number
  lastCalibratedAt: string
}

export class EarbudProfileDatabase {
  private readonly path = join(app.getPath('userData'), 'earbud-profiles.json')

  load(): EarbudProfile[] {
    if (!existsSync(this.path)) return []
    return JSON.parse(readFileSync(this.path, 'utf8')) as EarbudProfile[]
  }

  upsert(profile: EarbudProfile): void {
    const profiles = this.load()
    const index = profiles.findIndex((item) => item.address === profile.address || item.deviceName === profile.deviceName)
    if (index >= 0) profiles[index] = profile
    else profiles.push(profile)

    mkdirSync(dirname(this.path), { recursive: true })
    writeFileSync(this.path, JSON.stringify(profiles, null, 2), 'utf8')
  }
}
