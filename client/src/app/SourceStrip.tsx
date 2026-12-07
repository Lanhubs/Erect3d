import { useState } from 'react'
import { FiUploadCloud, FiFileText, FiSliders } from 'react-icons/fi'
import type { SourceDocument } from '../domain/types'
import { isCadMime } from '../domain/sourceMime'
import { cadAccept, cadExtension } from '../features/import/cadFormat'

const unitsLabel = (units: string) =>
  units === 'unknown'
    ? 'units unknown'
    : { mm: 'millimetres', cm: 'centimetres', m: 'metres', in: 'inches', ft: 'feet' }[units] || units

export function SourceStrip({
  source,
  showImport,
  importFile,
  toggle,
}: {
  source?: SourceDocument
  showImport: boolean
  importFile: (file: File) => Promise<void>
  toggle: () => void
}) {
  const [dragging, setDragging] = useState(false)
  const cad = source && isCadMime(source.mime)
  const drawing = cad ? cadExtension(source.name)?.toUpperCase() || 'CAD' : ''
  const sourceLabel = source
    ? `${source.name}${drawing ? ` · ${drawing} drawing` : ''}${source.page ? ` · page ${source.page}` : ''} · ${source.width.toLocaleString()} × ${source.height.toLocaleString()} px`
    : 'Drop a floor plan here or browse from your device'
  return (
    <div
      className={`source-strip source-upload-card${dragging ? ' dragging' : ''}${source ? ' has-source' : ''}`}
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={async (event) => {
        event.preventDefault()
        setDragging(false)
        const chosen = event.dataTransfer.files?.[0]
        if (chosen) await importFile(chosen)
      }}
    >
      <div className="source-upload-header">
        <span className="source-upload-icon" aria-hidden="true">
          {source ? <FiFileText /> : <FiUploadCloud />}
        </span>
        <div className="source-upload-meta">
          <strong>{source ? source.name : 'Upload floor plan'}</strong>
          <span title={sourceLabel}>
            {source
              ? `${drawing ? `${drawing} · ` : ''}${source.page ? `Page ${source.page} · ` : ''}${source.width.toLocaleString()} × ${source.height.toLocaleString()} px${cad && source.units ? ` · ${unitsLabel(source.units)}` : ''}`
              : 'PNG, JPG, PDF, or CAD (DXF / DWG)'}
          </span>
        </div>
      </div>
      <div className="source-upload-actions">
        <label className="file-button primary">
          <FiUploadCloud aria-hidden="true" />
          {source ? 'Replace level plan' : 'Choose floor plan'}
          <input
            type="file"
            accept={`${cadAccept},.png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf`}
            onChange={async (event) => {
              const chosen = event.target.files?.[0]
              if (chosen) await importFile(chosen)
              event.target.value = ''
            }}
          />
        </label>
        {source && (
          <button type="button" onClick={toggle}>
            <FiSliders aria-hidden="true" />
            {showImport ? 'Close source' : 'Source & scale'}
          </button>
        )}
      </div>
    </div>
  )
}
