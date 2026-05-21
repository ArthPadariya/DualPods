import { BatteryMedium, BluetoothConnected, BluetoothOff, Headphones } from 'lucide-react'
import type { BluetoothAudioDevice } from '../../../shared/contracts'

interface DeviceRowProps {
  device: BluetoothAudioDevice
}

export function DeviceRow({ device }: DeviceRowProps): JSX.Element {
  const StatusIcon = device.connected ? BluetoothConnected : BluetoothOff
  const profile = device.profile === 'handsFree' ? 'Hands-Free AG' : device.profile === 'stereo' ? 'Stereo' : device.profile ?? 'Unknown'
  const routeStatus = device.routable ? 'Routable' : 'Not routable'

  return (
    <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 border-b border-line px-4 py-4 last:border-0">
      <div className="flex min-w-0 items-center gap-3">
        <div className="rounded-md bg-white/12 p-2 text-cyan">
          <Headphones size={20} />
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{device.name}</div>
          <div className="truncate text-xs text-white/44">{profile} / {device.endpointState ?? 'unknown'} / {device.address ?? device.id}</div>
        </div>
      </div>
      <div className="flex items-center gap-2 text-sm text-white/68">
        <StatusIcon size={17} />
        {device.connected ? 'Connected' : device.paired ? 'Paired' : 'Nearby'}
      </div>
      <div className={`text-sm uppercase ${device.routable ? 'text-mint' : 'text-amber'}`}>{routeStatus}</div>
      <div className="flex w-20 items-center justify-end gap-2 text-sm text-white/68">
        <BatteryMedium size={17} />
        {device.batteryPercent ? `${device.batteryPercent}%` : '--'}
      </div>
    </div>
  )
}
