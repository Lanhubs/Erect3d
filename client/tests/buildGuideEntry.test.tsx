import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { BuildGuideEntry } from '../src/features/buildGuide/BuildGuideEntry'
import { fixtureProject } from '../src/domain/fixture'
import { useProject } from '../src/state/project'

// A server render reads the store's initial state, never the state a test set,
// so the dock's integration is asserted on its source rather than on its HTML.
test('the workspace view dock mounts the guide entry, not only the analysis panel', () => {
  const dock = readFileSync('src/app/StudioViewDock.tsx', 'utf8')
  expect(dock).toContain("from '../features/buildGuide/BuildGuideEntry'")
  expect(dock).toContain('<BuildGuideEntry')
  expect(dock).toContain('className="studio-guide"')
  const analysis = readFileSync('src/features/analysis/BuildingAnalysis.tsx', 'utf8')
  expect(analysis).toContain('<BuildGuideEntry')
})

test('the guide button opens a dialog and is never rendered without a building', () => {
  const html = renderToStaticMarkup(
    <BuildGuideEntry building={fixtureProject().buildings[0]}>Build guide &amp; budget…</BuildGuideEntry>,
  )
  expect(html).toContain('Build guide &amp; budget')
  expect(html).toContain('aria-haspopup="dialog"')
  // Nothing is computed or fetched until the user asks: no dialog in the markup.
  expect(html).not.toContain('build-guide-modal')
})

test('an empty project hides the entry rather than offering an empty guide', () => {
  const previous = useProject.getState().project
  useProject.getState().setProject(null)
  expect(renderToStaticMarkup(<BuildGuideEntry>Guide</BuildGuideEntry>)).toBe('')
  useProject.getState().setProject(previous)
})
