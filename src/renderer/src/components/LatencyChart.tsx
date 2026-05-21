import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { LatencySample } from '../../../shared/contracts'

interface LatencyChartProps {
  samples: LatencySample[]
}

export function LatencyChart({ samples }: LatencyChartProps): JSX.Element {
  const data = samples.map((sample, index) => ({
    index,
    latency: sample.measuredLatencyMs,
    delay: sample.appliedDelayMs
  }))

  return (
    <div className="glass h-72 rounded-md p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <div className="text-sm font-medium">Live latency graph</div>
          <div className="text-xs text-white/48">Measured latency vs applied correction</div>
        </div>
      </div>
      <ResponsiveContainer width="100%" height="82%">
        <LineChart data={data}>
          <XAxis dataKey="index" stroke="rgba(255,255,255,0.34)" tickLine={false} axisLine={false} />
          <YAxis stroke="rgba(255,255,255,0.34)" tickLine={false} axisLine={false} unit="ms" />
          <Tooltip contentStyle={{ background: '#111820', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 6 }} />
          <Line type="monotone" dataKey="latency" stroke="#42e8f4" strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="delay" stroke="#52f0b7" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
