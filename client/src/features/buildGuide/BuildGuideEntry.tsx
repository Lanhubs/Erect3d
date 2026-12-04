import { lazy, Suspense, useState, type ReactNode } from 'react'
import type { Building } from '../../domain/types'
import { useProject } from '../../state/project'

const BuildGuideDialog = lazy(() =>
  import('./BuildGuideDialog').then((module) => ({ default: module.BuildGuideDialog })),
)

/**
 * The opt-in entry point for the build guide. The view dock and the analysis
 * panel both mount it, so there is one dialog, one disclaimer and one set of
 * answers no matter where the user opens it from. The building comes from the
 * project store when it is not handed down, so no caller has to be rewired.
 */
export function BuildGuideEntry({
  building,
  className,
  tooltip,
  children,
}: {
  building?: Building
  className?: string
  tooltip?: string
  children: ReactNode
}) {
  const project = useProject((state) => state.project)
  const [open, setOpen] = useState(false)
  const model = building ?? project?.buildings[0]
  if (!model) return null
  return (
    <>
      <button
        className={className}
        aria-label={tooltip || 'Build guide & budget'}
        aria-haspopup="dialog"
        data-tooltip={tooltip}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {open && (
        <Suspense fallback={<p role="status">Preparing the build guide…</p>}>
          <BuildGuideDialog building={model} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}
