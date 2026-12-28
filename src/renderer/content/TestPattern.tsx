const BARS = ['#808080', '#ffff00', '#00ffff', '#00ff00', '#ff00ff', '#ff0000', '#0000ff']

/** The white border shows whether every edge of the wall is covered. */
export function TestPattern() {
  return (
    <div className="@container relative flex h-full w-full border-4 border-white">
      {BARS.map((color) => (
        <div key={color} className="flex-1" style={{ backgroundColor: color }} />
      ))}
      <div className="absolute inset-0 flex items-center justify-center">
        <p className="bg-black px-[4cqw] py-[2cqw] text-[4cqw] font-bold text-white">WallControl test pattern</p>
      </div>
    </div>
  )
}
