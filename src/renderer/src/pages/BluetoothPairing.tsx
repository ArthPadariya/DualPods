import { RefreshCcw, Settings } from 'lucide-react'
import { DeviceRow } from '../components/DeviceRow'
import { useDualPodsStore } from '../state/useDualPodsStore'

export function BluetoothPairing(): JSX.Element {
  const { snapshot, refreshBluetooth, openPairingSettings } = useDualPodsStore()
  const devices = snapshot.bluetoothDevices

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-lg font-semibold">Windows playback endpoints</div>
          <div className="mt-1 text-sm text-white/52">Uses active stereo Bluetooth WASAPI/MMDevice render endpoints only.</div>
        </div>
        <div className="flex gap-2">
          <button className="rounded-md border border-line bg-white/10 p-3 text-white/80 hover:bg-white/16" onClick={refreshBluetooth} title="Refresh devices">
            <RefreshCcw size={18} />
          </button>
          <button className="rounded-md border border-line bg-white/10 p-3 text-white/80 hover:bg-white/16" onClick={openPairingSettings} title="Open Windows Bluetooth settings">
            <Settings size={18} />
          </button>
        </div>
      </div>
      <div className="glass rounded-md">
        {devices.length > 0 ? (
          devices.map((device) => <DeviceRow key={device.id} device={device} />)
        ) : (
          <div className="px-5 py-12 text-center text-sm text-white/52">No Windows playback endpoints are currently visible.</div>
        )}
      </div>
    </div>
  )
}
