import { RefreshCcw } from 'lucide-react'
import { useDualPodsStore } from '../state/useDualPodsStore'

export function SettingsPage(): JSX.Element {
  const loadSnapshot = useDualPodsStore((state) => state.loadSnapshot)

  return (
    <div className="max-w-4xl space-y-5">
      <div className="glass rounded-md p-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-lg font-semibold">Runtime validation</div>
            <div className="mt-1 text-sm text-white/52">Re-run Windows dependency checks after installing drivers, FFmpeg, or build tools.</div>
          </div>
          <button onClick={loadSnapshot} className="rounded-md border border-line bg-white/10 p-3 text-white/80 hover:bg-white/16" title="Refresh validation">
            <RefreshCcw size={18} />
          </button>
        </div>
      </div>
      <div className="glass rounded-md p-5">
        <div className="text-lg font-semibold">Audio engine policy</div>
        <div className="mt-5 grid grid-cols-2 gap-4">
          <label className="rounded-md border border-line bg-white/8 p-4 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span>Low latency movie mode</span>
              <input type="checkbox" />
            </div>
          </label>
          <label className="rounded-md border border-line bg-white/8 p-4 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span>Smart reconnect</span>
              <input type="checkbox" defaultChecked />
            </div>
          </label>
        </div>
      </div>
    </div>
  )
}
