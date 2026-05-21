import { Bluetooth, Clock3, RadioTower, Waves } from 'lucide-react'
import { LatencyChart } from '../components/LatencyChart'
import { MetricPanel } from '../components/MetricPanel'
import { Waveform } from '../components/Waveform'
import { useDualPodsStore } from '../state/useDualPodsStore'

export function Dashboard(): JSX.Element {
  const snapshot = useDualPodsStore((state) => state.snapshot)
  const devices = snapshot?.bluetoothDevices ?? []
  const connected = devices.filter((device) => device.connected).length
  const samples = snapshot?.sync.lastSamples ?? []

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-4 gap-4">
        <MetricPanel label="Playback endpoints" value={`${devices.length}`} detail={`${connected} active audio outputs`} icon={<Bluetooth size={20} />} />
        <MetricPanel label="Target latency" value={`${snapshot?.sync.targetLatencyMs ?? 160} ms`} detail="Adaptive buffer floor" icon={<Clock3 size={20} />} />
        <MetricPanel label="Sync mode" value={snapshot?.sync.mode ?? 'music'} detail="Music, movie, or calibration profile" icon={<Waves size={20} />} />
        <MetricPanel label="Engine" value={snapshot?.sync.running ? 'Live' : 'Idle'} detail={snapshot?.sync.message ?? 'Waiting for two devices'} icon={<RadioTower size={20} />} />
      </div>
      <div className="grid grid-cols-[1.05fr_1fr] gap-6">
        <Waveform />
        <div className="glass rounded-md p-5">
          <div className="text-sm font-medium">Synchronization status</div>
          <div className="mt-5 grid grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-white/42">State</div>
              <div className="mt-2 capitalize">{snapshot?.sync.status ?? 'idle'}</div>
            </div>
            <div>
              <div className="text-white/42">Clock master</div>
              <div className="mt-2 truncate">{snapshot?.sync.masterClockDeviceId ?? 'Auto'}</div>
            </div>
            <div>
              <div className="text-white/42">Drift control</div>
              <div className="mt-2">{samples.at(-1)?.driftPpm.toFixed(1) ?? '0.0'} ppm</div>
            </div>
          </div>
        </div>
      </div>
      <LatencyChart samples={samples} />
    </div>
  )
}
