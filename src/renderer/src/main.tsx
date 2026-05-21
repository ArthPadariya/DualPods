import React from 'react'
import ReactDOM from 'react-dom/client'
import { Activity, Bluetooth, Gauge, Settings, SlidersHorizontal } from 'lucide-react'
import './styles.css'
import { useDualPodsStore } from './state/useDualPodsStore'
import { Dashboard } from './pages/Dashboard'
import { BluetoothPairing } from './pages/BluetoothPairing'
import { SyncCalibration } from './pages/SyncCalibration'
import { AudioEngineMonitor } from './pages/AudioEngineMonitor'
import { SettingsPage } from './pages/SettingsPage'

const pages = [
  { id: 'dashboard', label: 'Dashboard', icon: Activity, component: Dashboard },
  { id: 'pairing', label: 'Bluetooth Pairing', icon: Bluetooth, component: BluetoothPairing },
  { id: 'calibration', label: 'Sync Calibration', icon: SlidersHorizontal, component: SyncCalibration },
  { id: 'monitor', label: 'Audio Engine', icon: Gauge, component: AudioEngineMonitor },
  { id: 'settings', label: 'Settings', icon: Settings, component: SettingsPage }
] as const

interface ErrorBoundaryState {
  error?: Error
}

class ErrorBoundary extends React.Component<React.PropsWithChildren, ErrorBoundaryState> {
  state: ErrorBoundaryState = {}

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('DualPods renderer error', error, info)
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-ink px-6 text-white">
          <section className="max-w-xl rounded-md border border-line bg-white/10 p-6 shadow-glass">
            <div className="text-lg font-semibold">DualPods opened in degraded mode</div>
            <p className="mt-3 text-sm text-white/62">
              The renderer hit an initialization error. Native audio functionality has not been simulated; restart after rebuilding if this persists.
            </p>
            <pre className="mt-4 max-h-48 overflow-auto rounded-md bg-black/30 p-3 text-xs text-white/70">{this.state.error.message}</pre>
          </section>
        </main>
      )
    }

    return this.props.children
  }
}

function App(): JSX.Element {
  const { activePage, setActivePage, loadSnapshot, subscribe } = useDualPodsStore()
  const page = pages.find((item) => item.id === activePage) ?? pages[0]
  const PageComponent = page.component

  React.useEffect(() => {
    const unsubscribe = subscribe()
    void loadSnapshot()
    return unsubscribe
  }, [loadSnapshot, subscribe])

  return (
    <main className="min-h-screen overflow-hidden bg-ink text-white">
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_18%_12%,rgba(66,232,244,0.20),transparent_30%),radial-gradient(circle_at_82%_20%,rgba(82,240,183,0.16),transparent_28%),linear-gradient(135deg,#0d1117_0%,#18202a_48%,#12151c_100%)]" />
      <div className="relative flex min-h-screen">
        <aside className="w-72 border-r border-line bg-white/10 px-5 py-6 backdrop-blur-2xl">
          <div className="mb-10">
            <div className="text-2xl font-semibold tracking-normal">DualPods</div>
            <div className="mt-2 text-sm text-white/58">Adaptive Bluetooth audio sync</div>
          </div>
          <nav className="space-y-2">
            {pages.map((item) => {
              const Icon = item.icon
              const selected = item.id === activePage
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePage(item.id)}
                  className={`flex h-12 w-full items-center gap-3 rounded-md px-3 text-left text-sm transition ${
                    selected ? 'bg-white/18 text-white shadow-glass' : 'text-white/68 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon size={19} />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </nav>
        </aside>
        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-20 items-center justify-between border-b border-line px-8 backdrop-blur-xl">
            <div>
              <div className="text-xs uppercase text-white/44">Windows desktop audio system</div>
              <h1 className="mt-1 text-2xl font-semibold tracking-normal">{page.label}</h1>
            </div>
            <SyncBadge />
          </header>
          <div className="min-h-0 flex-1 overflow-auto px-8 py-7">
            <PageComponent />
          </div>
        </section>
      </div>
    </main>
  )
}

function SyncBadge(): JSX.Element {
  const sync = useDualPodsStore((state) => state.snapshot.sync)
  const bridgeReady = useDualPodsStore((state) => state.bridgeReady)
  const status = bridgeReady ? sync.status : 'degraded'
  const color = status === 'synchronized' ? 'bg-mint' : status === 'error' ? 'bg-rose' : status === 'correcting' ? 'bg-amber' : 'bg-white/35'
  return (
    <div className="flex items-center gap-3 rounded-md border border-line bg-white/10 px-4 py-2 text-sm backdrop-blur-xl">
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      <span className="capitalize text-white/80">{status}</span>
    </div>
  )
}

const root = document.getElementById('root')

if (!root) {
  throw new Error('DualPods renderer root element was not found.')
}

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
