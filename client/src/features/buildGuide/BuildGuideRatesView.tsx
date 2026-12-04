import { useState } from 'react'
import type { BuildPlan, RateLine } from '../../buildGuide/types'
import { rateCard } from '../../buildGuide/rates'

type Group = 'materials' | 'labour' | 'trades'

const effective = (line: RateLine, override?: { low: number; high: number }): RateLine =>
  override
    ? {
        ...line,
        low: Math.min(override.low, override.high),
        high: Math.max(override.low, override.high),
        note: 'Your price',
      }
    : line

/** Every price the engine uses, with the user's local price one edit away. */
export function BuildGuideRatesView({
  draft,
  setDraft,
  readOnly,
  onSave,
}: {
  draft: BuildPlan
  setDraft: (plan: BuildPlan) => void
  readOnly: boolean
  onSave: (plan: BuildPlan) => void
}) {
  const [group, setGroup] = useState<Group>('materials')
  const card = rateCard(draft.country)
  const overrides = draft.overrides ?? {}
  const setRate = (key: string, which: 'low' | 'high', value: number) => {
    const base = card[group][key] ?? { low: 0, high: 0 }
    const current = overrides[key] ?? { low: base.low, high: base.high }
    setDraft({ ...draft, overrides: { ...overrides, [key]: { ...current, [which]: value } } })
  }
  const resetRate = (key: string) => {
    const next = { ...overrides }
    delete next[key]
    setDraft({ ...draft, overrides: next })
  }
  const mine = Object.keys(overrides).length
  return (
    <div>
      <p className="build-guide-note">{card.source}</p>
      <nav className="build-guide-tabs">
        {(['materials', 'labour', 'trades'] as Group[]).map((item) => (
          <button key={item} aria-pressed={group === item} onClick={() => setGroup(item)}>
            {item}
          </button>
        ))}
      </nav>
      <table className="build-guide-table build-guide-rate">
        <thead>
          <tr>
            <th>Item</th>
            <th className="num">Low</th>
            <th className="num">High</th>
            <th>Unit</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {Object.entries(card[group]).map(([key, line]) => {
            const shown = effective(line, overrides[key])
            const edited = overrides[key] !== undefined
            return (
              <tr key={key}>
                <td>
                  {shown.label}
                  {edited ? <i> · your price</i> : ''}
                </td>
                <td className="num">
                  <input
                    type="number"
                    min={0}
                    disabled={readOnly}
                    value={shown.low}
                    aria-label={`${shown.label} low price`}
                    onChange={(event) => setRate(key, 'low', Number(event.target.value) || 0)}
                  />
                </td>
                <td className="num">
                  <input
                    type="number"
                    min={0}
                    disabled={readOnly}
                    value={shown.high}
                    aria-label={`${shown.label} high price`}
                    onChange={(event) => setRate(key, 'high', Number(event.target.value) || 0)}
                  />
                </td>
                <td>per {shown.unit}</td>
                <td>{edited && !readOnly && <button onClick={() => resetRate(key)}>Use baseline</button>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="build-guide-note">
        {mine} line(s) currently use your own prices. Day rates in “trades” are for briefing crews only. The
        budget never sums them.
      </p>
      <div className="build-guide-actions">
        <button className="primary" disabled={readOnly} onClick={() => onSave(draft)}>
          Save my prices
        </button>
        {readOnly && <span className="build-guide-warning">Read only: prices stay on this screen.</span>}
      </div>
    </div>
  )
}
