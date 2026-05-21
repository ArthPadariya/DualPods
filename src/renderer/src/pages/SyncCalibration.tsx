import { Play, Square } from 'lucide-react'
import React, { useCallback, useMemo, useState } from 'react'
import type { AudioEndpoint } from '../../../shared/contracts'
import { LatencyChart } from '../components/LatencyChart'
import { useDualPodsStore } from '../state/useDualPodsStore'

function endpointProfileLabel(endpoint: AudioEndpoint): string {
  if (endpoint.profile === 'handsFree') return 'Hands-Free AG'
  if (endpoint.profile === 'stereo') return 'Stereo'
  return endpoint.profile ?? 'Unknown'
}

interface CalibrationErrorBoundaryState {
  error?: Error
}

class CalibrationErrorBoundary extends React.Component<React.PropsWithChildren, CalibrationErrorBoundaryState> {
  state: CalibrationErrorBoundaryState = {}

  static getDerivedStateFromError(error: Error): CalibrationErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('DualPods calibration renderer error', error, info)
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <div className="glass rounded-md p-5">
          <div className="text-lg font-semibold">Sync Calibration paused</div>
          <p className="mt-3 text-sm text-white/62">
            The calibration panel hit a renderer error, but the rest of DualPods is still available.
          </p>
          <pre className="mt-4 max-h-48 overflow-auto rounded-md bg-black/30 p-3 text-xs text-white/70">{this.state.error.message}</pre>
          <button
            type="button"
            onClick={() => this.setState({ error: undefined })}
            className="mt-4 h-10 rounded-md border border-line bg-white/10 px-4 text-sm font-semibold text-white/78 hover:bg-white/16"
          >
            Retry
          </button>
        </div>
      )
    }

    return this.props.children
  }
}

export function SyncCalibration(): JSX.Element {
  return (
    <CalibrationErrorBoundary>
      <SyncCalibrationContent />
    </CalibrationErrorBoundary>
  )
}

function SyncCalibrationContent(): JSX.Element {
  const snapshot = useDualPodsStore((state) => state.snapshot)
  const startSync = useDualPodsStore((state) => state.startSync)
  const stopSync = useDualPodsStore((state) => state.stopSync)
  const selectedDeviceIds = useDualPodsStore((state) => state.calibrationSelectedDeviceIds)
  const setSelectedDeviceIds = useDualPodsStore((state) => state.setCalibrationSelectedDeviceIds)
  const allEndpoints = snapshot?.endpoints ?? []
  const endpoints = useMemo(
    () => allEndpoints.filter((endpoint) => endpoint.flow === 'render' && endpoint.state === 'active' && endpoint.isBluetooth && endpoint.profile === 'stereo'),
    [allEndpoints]
  )
  const endpointById = useMemo(() => new Map(endpoints.map((endpoint) => [endpoint.id, endpoint])), [endpoints])
  const [manualOffset, setManualOffset] = useState(0)
  const canStart = selectedDeviceIds.length === 2 && selectedDeviceIds.every((id) => endpointById.get(id)?.routable === true)

  const selectedNames = useMemo(
    () => selectedDeviceIds.map((id) => endpointById.get(id)?.name ?? id),
    [selectedDeviceIds, endpointById]
  )

  const toggleDeviceSelection = useCallback(
    (deviceId: string) => {
      const endpoint = endpointById.get(deviceId)
      if (!endpoint?.routable) return

      setSelectedDeviceIds((current) =>
        current.includes(deviceId) ? current.filter((id) => id !== deviceId) : [...current.filter((id) => id !== deviceId), deviceId].slice(-2)
      )
    },
    [endpointById, setSelectedDeviceIds]
  )

  async function start(): Promise<void> {
    if (!canStart) return
    const [primaryDeviceId, secondaryDeviceId] = selectedDeviceIds
    await startSync({
      deviceIds: [primaryDeviceId, secondaryDeviceId],
      mode: 'calibration',
      manualOffsetMs: { [secondaryDeviceId]: manualOffset }
    })
  }

  async function stop(): Promise<void> {
    await stopSync()
  }

  return (
    <div className="grid grid-cols-[420px_1fr] gap-6">
      <div className="space-y-5">
        <div className="glass rounded-md p-5">
          <div className="text-lg font-semibold">Calibration pair</div>
          <div className="mt-4 space-y-3">
            {endpoints.map((endpoint) => (
              <label key={endpoint.id} className={`flex items-center justify-between rounded-md border border-line px-4 py-3 ${endpoint.routable ? 'cursor-pointer bg-white/8' : 'cursor-not-allowed bg-white/5 opacity-60'}`}>
                <span className="min-w-0">
                  <span className="block truncate text-sm">{endpoint.name}</span>
                  <span className="mt-1 block truncate text-xs text-white/44">
                    {endpointProfileLabel(endpoint)} / {endpoint.routable ? 'routable stereo output' : 'excluded from playback routing'}
                  </span>
                </span>
                <input
                  type="checkbox"
                  disabled={!endpoint.routable}
                  checked={selectedDeviceIds.includes(endpoint.id)}
                  onChange={() => toggleDeviceSelection(endpoint.id)}
                />
              </label>
            ))}
            {endpoints.length === 0 ? <div className="py-8 text-center text-sm text-white/52">No active playback endpoints are currently available.</div> : null}
          </div>
        </div>
        <div className="glass rounded-md p-5">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-medium">Manual offset</div>
              <div className="mt-1 text-xs text-white/48">Applied to the second selected device</div>
            </div>
            <div className="text-lg font-semibold">{manualOffset} ms</div>
          </div>
          <input className="mt-5 w-full" type="range" min="-250" max="250" value={manualOffset} onChange={(event) => setManualOffset(Number(event.currentTarget.value))} />
        </div>
        <div className="flex gap-3">
          <button disabled={!canStart} onClick={start} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-md bg-mint px-4 text-sm font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-40">
            <Play size={18} />
            Start
          </button>
          <button onClick={stop} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-md border border-line bg-white/10 px-4 text-sm font-semibold text-white/78 hover:bg-white/16">
            <Square size={18} />
            Stop
          </button>
        </div>
        <div className="text-sm text-white/50">{selectedNames.join(' + ') || 'Select two devices for calibration'}</div>
        {snapshot.sync.status === 'error' && snapshot.sync.message ? (
          <div className="rounded-md border border-rose/50 bg-rose/12 p-3 text-sm text-rose">{snapshot.sync.message}</div>
        ) : null}
      </div>
      <LatencyChart samples={snapshot?.sync.lastSamples ?? []} />
    </div>
  )
}
