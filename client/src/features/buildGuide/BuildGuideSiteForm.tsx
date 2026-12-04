import type { BuildPlan } from '../../buildGuide/types'
import { ACCESSES, COUNTRIES, GROUNDS, MAINS } from '../../domain/buildPlan'

/** Where the building is: country, region, ground, access and services. */
export function BuildGuideSiteForm({
  draft,
  setDraft,
}: {
  draft: BuildPlan
  setDraft: (plan: BuildPlan) => void
}) {
  const set = <K extends keyof BuildPlan>(key: K, value: BuildPlan[K]) => setDraft({ ...draft, [key]: value })
  return (
    <fieldset className="build-guide-form">
      <legend>Where are you building?</legend>
      <label>
        Country
        <select
          value={draft.country}
          onChange={(event) => set('country', event.target.value as BuildPlan['country'])}
        >
          {COUNTRIES.map((country) => (
            <option key={country.id} value={country.id}>
              {country.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        State / region (optional)
        <input value={draft.region ?? ''} onChange={(event) => set('region', event.target.value)} />
      </label>
      <label>
        City / town (optional)
        <input value={draft.city ?? ''} onChange={(event) => set('city', event.target.value)} />
      </label>
      <label>
        The land
        <select
          value={draft.ground}
          onChange={(event) => set('ground', event.target.value as BuildPlan['ground'])}
        >
          {GROUNDS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Access for materials
        <select
          value={draft.access}
          onChange={(event) => set('access', event.target.value as BuildPlan['access'])}
        >
          {ACCESSES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Mains services
        <select
          value={draft.mains}
          onChange={(event) => set('mains', event.target.value as BuildPlan['mains'])}
        >
          {MAINS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  )
}
