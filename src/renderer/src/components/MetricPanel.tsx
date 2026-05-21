import type { ReactNode } from 'react'

interface MetricPanelProps {
  label: string
  value: string
  detail: string
  icon?: ReactNode
}

export function MetricPanel({ label, value, detail, icon }: MetricPanelProps): JSX.Element {
  return (
    <div className="glass rounded-md p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs uppercase text-white/45">{label}</div>
          <div className="mt-3 text-3xl font-semibold tracking-normal">{value}</div>
        </div>
        {icon ? <div className="rounded-md bg-white/12 p-2 text-cyan">{icon}</div> : null}
      </div>
      <div className="mt-4 text-sm text-white/58">{detail}</div>
    </div>
  )
}
