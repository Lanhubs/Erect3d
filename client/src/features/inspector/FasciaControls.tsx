import type { Roof } from '../../domain/types'

export function FasciaControls({
  roof,
  update,
  inspector = false,
}: {
  roof: Roof
  update: (patch: Partial<Roof>) => void
  inspector?: boolean
}) {
  const className = inspector ? 'inspector-field' : undefined
  return (
    <>
      <label className={className}>
        {inspector ? <span>Fascia depth · m</span> : 'Fascia depth · m'}
        <input
          aria-label="Fascia depth"
          type="number"
          min="0.05"
          max=".8"
          step=".05"
          value={roof.fasciaDepth ?? 0.18}
          onChange={(event) => update({ fasciaDepth: Math.max(0.05, Number(event.target.value)) })}
        />
      </label>
      <label className={className}>
        {inspector ? <span>Fascia thickness · m</span> : 'Fascia thickness · m'}
        <input
          aria-label="Fascia thickness"
          type="number"
          min=".02"
          max=".12"
          step=".005"
          value={roof.fasciaThickness ?? 0.045}
          onChange={(event) =>
            update({ fasciaThickness: Math.min(0.12, Math.max(0.02, Number(event.target.value))) })
          }
        />
      </label>
    </>
  )
}
