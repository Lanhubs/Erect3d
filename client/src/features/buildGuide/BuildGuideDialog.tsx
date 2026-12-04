import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Building } from '../../domain/types'
import { useProject } from '../../state/project'
import { sanitizeBuildPlan } from '../../domain/buildPlan'
import type { BuildPlan } from '../../buildGuide/types'
import { buildEstimate } from '../../buildGuide/estimate'
import { DISCLAIMER_FULL, DISCLAIMER_SHORT, DISCLAIMER_TITLE } from '../../buildGuide/disclaimer'
import { BuildGuideAnswers } from './BuildGuideAnswers'
import { BuildGuideResults } from './BuildGuideResults'
import './buildGuide.css'

/**
 * The opt-in construction guide. Nothing is computed or saved until the user
 * opens it and presses "Create my build guide"; the answers then ride in the
 * project document as `buildPlan`.
 */
export function BuildGuideDialog({ building, onClose }: { building: Building; onClose: () => void }) {
  const project = useProject((state) => state.project),
    readOnly = useProject((state) => state.readOnly)
  const [draft, setDraft] = useState<BuildPlan>(() => sanitizeBuildPlan(project?.buildPlan)),
    [generated, setGenerated] = useState(Boolean(project?.buildPlan))
  const estimate = useMemo(() => buildEstimate({ building, plan: draft }), [building, draft])
  const save = (plan: BuildPlan) =>
    useProject
      .getState()
      .editProject((current) => ({ ...current, buildPlan: { ...plan, updated: Date.now() } }))
  const generate = () => {
    save(draft)
    setGenerated(true)
  }
  return createPortal(
    <div className="cloud-modal build-guide-modal">
      <section
        className="cloud-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Build guide and budget"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            onClose()
          }
        }}
      >
        <header>
          <h2>Build guide &amp; budget</h2>
          <button onClick={onClose}>Close</button>
        </header>
        <div className="build-guide-disclaimer">
          <b>{DISCLAIMER_TITLE}.</b> {DISCLAIMER_FULL}
        </div>
        {!generated ? (
          <BuildGuideAnswers
            building={building}
            draft={draft}
            setDraft={setDraft}
            estimate={estimate}
            readOnly={readOnly}
            onGenerate={generate}
            onClose={onClose}
          />
        ) : (
          <BuildGuideResults
            estimate={estimate}
            draft={draft}
            setDraft={setDraft}
            readOnly={readOnly}
            onSave={save}
            onBack={() => setGenerated(false)}
          />
        )}
        <footer className="build-guide-note">{DISCLAIMER_SHORT}</footer>
      </section>
    </div>,
    document.body,
  )
}
