import { useState } from 'react'
import type { BuildPlan, Estimate } from '../../buildGuide/types'
import { exportCsv, exportHtml, exportJson } from '../../buildGuide/export'
import { useProject } from '../../state/project'
import { loadSource } from '../../state/database'
import { BuildGuideBudget } from './BuildGuideBudget'
import { BuildGuideGuideView } from './BuildGuideGuideView'
import { BuildGuideHistory, type SavedGuideRecord } from './BuildGuideHistory'
import { BuildGuideNarrative } from './BuildGuideNarrative'
import { BuildGuideSchedules } from './BuildGuideSchedules'
import { BuildGuideRatesView } from './BuildGuideRatesView'

const TABS = [
  { id: 'budget', label: 'Budget' },
  { id: 'programme', label: 'Programme' },
  { id: 'materials', label: 'Materials' },
  { id: 'guide', label: 'How to build' },
  { id: 'schedules', label: 'Model schedules' },
  { id: 'rates', label: 'Rates & assumptions' },
] as const

const saveFile = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob),
    link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const imageDataUrl = (blob: Blob, mime: string) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () =>
      reject(reader.error || new Error('The floor-plan image could not be read for printing.'))
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('The floor-plan image could not be prepared for printing.'))
    }
    reader.readAsDataURL(blob.type ? blob : blob.slice(0, blob.size, mime))
  })

/** Step three: the generated guide, tab by tab, with exports. */
export function BuildGuideResults({
  estimate,
  draft,
  setDraft,
  readOnly,
  onSave,
  onBack,
}: {
  estimate: Estimate
  draft: BuildPlan
  setDraft: (plan: BuildPlan) => void
  readOnly: boolean
  onSave: (plan: BuildPlan) => void
  onBack: () => void
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('budget')
  const [restored, setRestored] = useState<SavedGuideRecord | null>(null)
  const [printing, setPrinting] = useState(false)
  const [printError, setPrintError] = useState('')
  const project = useProject((state) => state.project),
    projectId = project?.id
  const shownEstimate = restored?.estimate ?? estimate
  const printGuide = async () => {
    const win = window.open('', '_blank')
    if (!win) {
      setPrintError('Allow pop-ups to open the printable build guide.')
      return
    }
    setPrinting(true)
    setPrintError('')
    win.document.body.textContent = 'Preparing the printable build guide…'
    try {
      const floors = shownEstimate.interpretedModel?.floors || []
      const sourceFloors = new Map<string, string[]>()
      const unavailableFloorNames: string[] = []
      for (const floor of floors) {
        if (!floor.sourceId) unavailableFloorNames.push(floor.name)
        else sourceFloors.set(floor.sourceId, [...(sourceFloors.get(floor.sourceId) || []), floor.name])
      }
      const loaded = await Promise.all(
        [...sourceFloors].map(async ([sourceId, floorNames]) => {
          const blob = await loadSource(sourceId)
          if (!blob) return { unavailable: floorNames }
          const source = project?.sources.find((item) => item.id === sourceId)
          const mime = blob.type || source?.mime || ''
          if (!mime.startsWith('image/'))
            throw new Error(`The linked floor plan for ${floorNames.join(', ')} is not an image.`)
          return {
            image: {
              floorNames,
              sourceName: source?.name || 'Uploaded floor plan',
              dataUrl: await imageDataUrl(blob, mime),
            },
          }
        }),
      )
      const planImages = loaded.flatMap((item) => (item.image ? [item.image] : []))
      unavailableFloorNames.push(...loaded.flatMap((item) => item.unavailable || []))
      const url = URL.createObjectURL(
        new Blob([exportHtml(shownEstimate, planImages, unavailableFloorNames)], { type: 'text/html' }),
      )
      win.addEventListener(
        'load',
        () => {
          win.focus()
          win.print()
          win.addEventListener('afterprint', () => URL.revokeObjectURL(url), { once: true })
        },
        { once: true },
      )
      win.addEventListener('pagehide', () => URL.revokeObjectURL(url), { once: true })
      win.location.href = url
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (cause) {
      win.close()
      setPrintError(cause instanceof Error ? cause.message : 'The printable guide could not be prepared.')
    } finally {
      setPrinting(false)
    }
  }
  const stamp = new Date().toISOString().slice(0, 10)
  return (
    <>
      <nav className="build-guide-tabs" aria-label="Guide sections">
        {TABS.map((item) => (
          <button key={item.id} aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>
            {item.label}
          </button>
        ))}
      </nav>
      {projectId && (
        <BuildGuideHistory
          projectId={projectId}
          draft={draft}
          readOnly={readOnly}
          onRestore={(record) => {
            setRestored(record)
            setDraft(record.plan)
          }}
        />
      )}
      {restored && (
        <p className="build-guide-note">
          Viewing saved snapshot from {restored.createdAt.slice(0, 10)} (Rev {restored.modelRevision}).{' '}
          <button type="button" onClick={() => setRestored(null)}>
            Return to live model
          </button>
        </p>
      )}
      <div className="build-guide-body">
        {tab === 'budget' && <BuildGuideBudget estimate={shownEstimate} />}
        {tab === 'programme' && <BuildGuideGuideView estimate={shownEstimate} view="programme" />}
        {tab === 'materials' && <BuildGuideGuideView estimate={shownEstimate} view="materials" />}
        {tab === 'guide' && (
          <>
            <BuildGuideGuideView estimate={shownEstimate} view="guide" />
            {projectId && (
              <BuildGuideNarrative
                projectId={projectId}
                guide={shownEstimate.guide}
                draft={draft}
                setDraft={setDraft}
                readOnly={readOnly}
                onSave={onSave}
                initialNarrative={restored?.narrative ?? undefined}
              />
            )}
          </>
        )}
        {tab === 'schedules' && <BuildGuideSchedules estimate={shownEstimate} />}
        {tab === 'rates' && (
          <BuildGuideRatesView draft={draft} setDraft={setDraft} readOnly={readOnly} onSave={onSave} />
        )}
      </div>
      <div className="build-guide-actions">
        <button className="primary" disabled={printing} onClick={() => void printGuide()}>
          {printing ? 'Preparing print…' : 'Print / save as PDF'}
        </button>
        <button
          onClick={() =>
            saveFile(`build-guide-${stamp}.csv`, new Blob([exportCsv(shownEstimate)], { type: 'text/csv' }))
          }
        >
          Download CSV
        </button>
        <button
          onClick={() =>
            saveFile(
              `build-guide-${stamp}.json`,
              new Blob([exportJson(shownEstimate)], { type: 'application/json' }),
            )
          }
        >
          Download JSON
        </button>
        <button onClick={onBack}>Change my answers</button>
      </div>
      {printError && (
        <p className="build-guide-warning" role="alert">
          {printError}
        </p>
      )}
    </>
  )
}
