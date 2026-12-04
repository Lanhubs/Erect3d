import type { BuildPlan } from '../../buildGuide/types'
import { DELIVERIES, SEASONS, TIERS } from '../../domain/buildPlan'

/** How the building is built: quality, who runs the site, season and allowances. */
export function BuildGuideBuildForm({
  draft,
  setDraft,
}: {
  draft: BuildPlan
  setDraft: (plan: BuildPlan) => void
}) {
  const set = <K extends keyof BuildPlan>(key: K, value: BuildPlan[K]) => setDraft({ ...draft, [key]: value })
  return (
    <fieldset className="build-guide-form">
      <legend>How do you want to build?</legend>
      <label>
        Finish quality
        <select value={draft.tier} onChange={(event) => set('tier', event.target.value as BuildPlan['tier'])}>
          {TIERS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Who manages the site
        <select
          value={draft.delivery}
          onChange={(event) => set('delivery', event.target.value as BuildPlan['delivery'])}
        >
          {DELIVERIES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Season
        <select
          value={draft.season}
          onChange={(event) => set('season', event.target.value as BuildPlan['season'])}
        >
          {SEASONS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Contingency (%)
        <input
          type="number"
          min={0}
          max={50}
          value={draft.contingencyPercent}
          onChange={(event) => set('contingencyPercent', Number(event.target.value) || 0)}
        />
      </label>
      <label>
        Professional fees (% of works, optional)
        <input
          type="number"
          min={0}
          max={30}
          value={draft.allowances?.professionalFeesPercent ?? ''}
          onChange={(event) =>
            set('allowances', {
              ...draft.allowances,
              professionalFeesPercent: Number(event.target.value) || undefined,
            })
          }
        />
      </label>
      <label>
        Permits and statutory fees (optional)
        <input
          type="number"
          min={0}
          value={draft.allowances?.permits ?? ''}
          onChange={(event) =>
            set('allowances', { ...draft.allowances, permits: Number(event.target.value) || undefined })
          }
        />
      </label>
    </fieldset>
  )
}
