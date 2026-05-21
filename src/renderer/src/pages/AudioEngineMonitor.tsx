import { useDualPodsStore } from '../state/useDualPodsStore'

export function AudioEngineMonitor(): JSX.Element {
  const snapshot = useDualPodsStore((state) => state.snapshot)
  const endpoints = snapshot?.endpoints ?? []
  const checks = snapshot?.environment ?? []

  return (
    <div className="grid grid-cols-[1fr_1fr] gap-6">
      <div className="glass rounded-md p-5">
        <div className="text-lg font-semibold">Environment validation</div>
        <div className="mt-4 space-y-3">
          {checks.map((check) => (
            <div key={check.id} className="rounded-md border border-line bg-white/8 p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="text-sm font-medium">{check.label}</div>
                <div className={`text-xs uppercase ${check.state === 'ready' ? 'text-mint' : check.state === 'missing' ? 'text-amber' : 'text-rose'}`}>{check.state}</div>
              </div>
              <div className="mt-2 text-sm text-white/52">{check.detail}</div>
              {check.remediation ? <div className="mt-2 text-xs text-white/40">{check.remediation}</div> : null}
            </div>
          ))}
        </div>
      </div>
      <div className="glass rounded-md p-5">
        <div className="text-lg font-semibold">Windows audio endpoints</div>
        <div className="mt-4 space-y-3">
          {endpoints.length > 0 ? (
            endpoints.map((endpoint) => (
              <div key={endpoint.id} className="rounded-md border border-line bg-white/8 p-4">
                <div className="truncate text-sm font-medium">{endpoint.name}</div>
                <div className="mt-2 text-xs uppercase text-white/42">
                  {endpoint.flow} / {endpoint.state} / {endpoint.profile ?? 'unknown'} / {endpoint.routable ? 'routable' : 'not routable'}
                </div>
              </div>
            ))
          ) : (
            <div className="py-12 text-center text-sm text-white/52">Native audio endpoint enumeration is not loaded yet.</div>
          )}
        </div>
      </div>
    </div>
  )
}
