import { Tabs as TabsPrimitive } from 'radix-ui'

// CubeLab shares one panel with the mobile picker. Keep stable IDs and support
// both arrow axes on the vertical desktop rail without scrolling the page.
export function AnalysisTabs<T extends string>({ items, value, onChange }: {
  items: { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
}) {
  return (
    <TabsPrimitive.Root data-slot="tabs" orientation="vertical" value={value}
      className="contents" onValueChange={id => {
        const option = items.find(item => item.id === id)
        if (option) onChange(option.id)
      }}>
      <TabsPrimitive.List data-slot="tabs-list" className="analytics-analysis-tabs"
        aria-labelledby="analytics-analysis-heading">
        {items.map(({ id, label }, index) => (
          <TabsPrimitive.Trigger key={id} value={id} data-slot="tabs-trigger"
            id={`analytics-analysis-tab-${id}`} data-testid={`analytics-analysis-tab-${id}`}
            aria-controls="analytics-analysis-panel"
            className={`analytics-analysis-tab${value === id ? ' is-selected' : ''}`}
            onPointerDown={event => event.preventDefault()}
            onClick={event => {
              onChange(id)
              event.currentTarget.focus({ preventScroll: true })
            }}
            onKeyDown={event => {
              if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
              event.preventDefault()
              const delta = event.key === 'ArrowRight' ? 1 : -1
              const next = items[(index + delta + items.length) % items.length]!
              onChange(next.id)
              document.getElementById(`analytics-analysis-tab-${next.id}`)?.focus({ preventScroll: true })
            }}>
            {label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  )
}
