import type { LatencySample } from '../../../shared/contracts'

export interface CorrectionResult {
  appliedDelayMs: number
  driftPpm: number
  confidence: number
}

export class LatencyController {
  private readonly windowSize = 24
  private readonly history = new Map<string, LatencySample[]>()

  ingest(sample: LatencySample): CorrectionResult {
    const samples = this.history.get(sample.deviceId) ?? []
    samples.push(sample)
    this.history.set(sample.deviceId, samples.slice(-this.windowSize))

    const recent = this.history.get(sample.deviceId) ?? []
    const latencies = recent.map((item) => item.measuredLatencyMs)
    const average = latencies.reduce((sum, item) => sum + item, 0) / Math.max(1, latencies.length)
    const variance = latencies.reduce((sum, item) => sum + (item - average) ** 2, 0) / Math.max(1, latencies.length)
    const jitter = Math.sqrt(variance)

    const first = recent[0]
    const last = recent[recent.length - 1]
    const driftPpm =
      first && last && last.timestamp !== first.timestamp
        ? ((last.measuredLatencyMs - first.measuredLatencyMs) / (last.timestamp - first.timestamp)) * 1_000_000
        : 0

    return {
      appliedDelayMs: Math.max(0, average + jitter * 0.5),
      driftPpm,
      confidence: Math.max(0.1, Math.min(0.99, 1 - jitter / 80))
    }
  }
}
