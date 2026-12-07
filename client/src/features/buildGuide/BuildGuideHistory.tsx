import { useEffect, useState } from 'react'
import { BillingUpgradeLink } from '../../cloud/BillingUpgradeLink'
import { api } from '../../cloud/api'
import type { BuildPlan, Estimate } from '../../buildGuide/types'

export type SavedGuideRecord = {
  id: string
  modelRevision: number
  plan: BuildPlan
  estimate: Estimate
  narrative: { sections: Array<{ phaseId: string; narrative: string }> } | null
  createdAt: string
}

export function BuildGuideHistory({
  projectId,
  draft,
  readOnly,
  onRestore,
}: {
  projectId: string
  draft: BuildPlan
  readOnly: boolean
  onRestore: (record: SavedGuideRecord) => void
}) {
  const [guides, setGuides] = useState<SavedGuideRecord[]>([])
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')

  useEffect(() => {
    let alive = true
    api
      .request<{ guides: SavedGuideRecord[] }>(
        `/projects/${encodeURIComponent(projectId)}/build-guide/history`,
      )
      .then((res) => alive && setGuides(res.guides || []))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [projectId])

  const saveSnapshot = async () => {
    setSaving(true)
    setStatus('')
    try {
      const res = await api.request<{ guide: SavedGuideRecord }>(
        `/projects/${encodeURIComponent(projectId)}/build-guide/save`,
        'POST',
        { plan: draft },
      )
      setGuides((prev) => [res.guide, ...prev])
      setStatus('Saved guide snapshot to project history.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save snapshot.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="build-guide-history">
      <div className="build-guide-actions">
        <button disabled={readOnly || saving} onClick={saveSnapshot}>
          {saving ? 'Saving…' : 'Save snapshot'}
        </button>
        {guides.length > 0 && (
          <label className="build-guide-note">
            Revisit saved:{' '}
            <select
              defaultValue=""
              onChange={(event) => {
                const match = guides.find((g) => g.id === event.target.value)
                if (match) onRestore(match)
              }}
            >
              <option value="" disabled>
                {guides.length} saved snapshot(s)…
              </option>
              {guides.map((g) => (
                <option key={g.id} value={g.id}>
                  Rev {g.modelRevision} · {g.createdAt.slice(0, 10)}
                  {g.narrative ? ' · AI notes' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {status && (
        <p className="build-guide-note">
          {status}
          <BillingUpgradeLink message={status} />
        </p>
      )}
    </div>
  )
}
