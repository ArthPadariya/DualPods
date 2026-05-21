export function Waveform(): JSX.Element {
  const bars = Array.from({ length: 56 }, (_, index) => {
    const height = 16 + Math.round(Math.abs(Math.sin(index * 0.58)) * 58)
    return <span key={index} style={{ height }} className="w-1 rounded-sm bg-cyan/70" />
  })

  return (
    <div className="glass flex h-40 items-center justify-center gap-1 rounded-md px-5">
      {bars}
    </div>
  )
}
