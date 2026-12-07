import type {
  ArchitecturalComponent,
  Level,
  Selection,
  ComponentKind,
  ComponentMaterial,
  BeamProfile,
  ColumnProfile,
  FoundationType,
  StairForm,
  AttachmentType,
} from '../../domain/types'
import { useProject } from '../../state/project'

const componentKinds: ComponentKind[] = [
  'beam',
  'column',
  'lintel',
  'structural-frame',
  'foundation',
  'footing',
  'brace',
  'parapet',
  'cantilever',
  'balcony',
  'roof-overhang',
  'fascia',
  'soffit',
  'canopy',
  'awning',
  'pergola',
  'sunshade',
  'louvers',
  'architectural-screen',
  'straight-stair',
  'l-stair',
  'u-stair',
  'spiral-stair',
  'stair-landing',
  'ramp',
  'retaining-wall',
  'boundary-wall',
  'fence',
  'gate',
  'porch',
  'external-platform',
  'entrance-steps',
]

const materials: ComponentMaterial[] = [
  'concrete',
  'reinforced-concrete',
  'steel',
  'timber',
  'steel-galvanized',
  'aluminium',
  'glass',
  'masonry',
  'stone',
  'composite',
]

const beamProfiles: BeamProfile[] = [
  'rectangular',
  'square',
  'circular',
  'i-section',
  't-section',
  'channel',
  'hollow-rectangular',
  'hollow-square',
  'hollow-circular',
]

const columnProfiles: ColumnProfile[] = [
  'rectangular',
  'square',
  'circular',
  'i-section',
  'hollow-rectangular',
  'hollow-square',
  'hollow-circular',
]

const foundationTypes: FoundationType[] = ['strip', 'pad', 'raft', 'pile-cap', 'pier']

const stairForms: StairForm[] = ['straight', 'L', 'U', 'spiral']

const attachmentTypes: AttachmentType[] = ['fixed', 'pinned', 'roller', 'welded', 'bolted', 'none']

function dimension(
  label: string,
  key: keyof ArchitecturalComponent,
  detail: ArchitecturalComponent,
  update: (change: Partial<ArchitecturalComponent>) => void,
  min = 0,
  step = '0.05',
) {
  return (
    <label className="inspector-field" key={String(key)}>
      <span>{label} · m</span>
      <input
        type="number"
        min={min}
        step={step}
        value={typeof detail[key] === 'number' ? detail[key] : ''}
        onChange={(event) => update({ [key]: Math.max(min, Number(event.target.value)) })}
      />
    </label>
  )
}

function profileDimension(
  label: string,
  key:
    | 'flangeWidth'
    | 'flangeThickness'
    | 'webThickness'
    | 'innerWidth'
    | 'innerHeight'
    | 'diameter'
    | 'innerDiameter',
  detail: ArchitecturalComponent,
  update: (change: Partial<ArchitecturalComponent>) => void,
  min = 0.01,
  step = '0.005',
) {
  return (
    <label className="inspector-field" key={key}>
      <span>{label} · m</span>
      <input
        type="number"
        min={min}
        step={step}
        value={detail[key] ?? ''}
        onChange={(event) => update({ [key]: Math.max(min, Number(event.target.value)) })}
      />
    </label>
  )
}

export function ComponentInspector({
  level,
  selection,
  open,
  onClose,
}: {
  level: Level
  selection: Selection
  open?: boolean
  onClose?: () => void
}) {
  const editProject = useProject((state) => state.editProject)
  const select = useProject((state) => state.setSelection)

  const component = level.components?.find((item) => item.id === selection?.id)
  if (!component) return null

  const update = (change: Partial<ArchitecturalComponent>) =>
    editProject((project) => {
      const target = project.buildings[0].levels.find((item) => item.id === level.id)
      if (target && !target.locked)
        target.components = target.components?.map((item) =>
          item.id === component.id ? { ...item, ...change, updatedAt: Date.now() } : item,
        )
      return project
    })

  const isBeam = component.kind === 'beam'
  const isColumn = component.kind === 'column'
  const isFoundation = component.kind === 'foundation'
  const isFooting = component.kind === 'footing'
  const isStair = component.kind?.endsWith('-stair') || component.kind === 'spiral-stair'
  const isRamp = component.kind === 'ramp'
  const isFoundationType = component.kind === 'foundation' || component.kind === 'footing'

  return (
    <aside className={`inspector${open ? ' mobile-open' : ''}`}>
      <div className="inspector-mobile-head">
        <strong>Component properties</strong>
        <button type="button" onClick={onClose} aria-label="Close properties">
          ×
        </button>
      </div>
      <div className="panel-title">ARCHITECTURAL COMPONENT</div>
      <div className="entity-title">
        <strong>{component.kind.toUpperCase()}</strong>
        <small>{component.id}</small>
      </div>
      <div className="fields">
        <label className="inspector-field">
          <span>Name</span>
          <input value={component.name} onChange={(event) => update({ name: event.target.value })} />
        </label>
        <label className="inspector-field">
          <span>Type</span>
          <select
            value={component.kind}
            onChange={(event) => update({ kind: event.target.value as ComponentKind })}
          >
            {componentKinds.map((kind) => (
              <option key={kind} value={kind}>
                {kind}
              </option>
            ))}
          </select>
        </label>
        <label className="inspector-field">
          <span>Material</span>
          <select
            value={component.material}
            onChange={(event) => update({ material: event.target.value as ComponentMaterial })}
          >
            {materials.map((material) => (
              <option key={material} value={material}>
                {material}
              </option>
            ))}
          </select>
        </label>
        <label className="inspector-field">
          <span>Colour</span>
          <input
            type="color"
            value={component.color || '#788584'}
            onChange={(event) => update({ color: event.target.value })}
          />
        </label>
        <label className="inspector-field">
          <span>Visible</span>
          <input
            type="checkbox"
            checked={component.visible ?? true}
            onChange={(event) => update({ visible: event.target.checked })}
          />
        </label>
        <label className="inspector-field">
          <span>Locked</span>
          <input
            type="checkbox"
            checked={component.locked ?? false}
            onChange={(event) => update({ locked: event.target.checked })}
          />
        </label>
        {(['start', 'end', 'position'] as const).flatMap((pointName) => {
          if (!component[pointName]) return null
          return (['x', 'z'] as const).map((axis) => (
            <label className="inspector-field" key={`${pointName}:${axis}`}>
              <span>
                {pointName} {axis.toUpperCase()} · m
              </span>
              <input
                type="number"
                step="0.05"
                value={component[pointName]?.[axis] ?? ''}
                onChange={(event) =>
                  update({ [pointName]: { ...component[pointName]!, [axis]: Number(event.target.value) } })
                }
              />
            </label>
          ))
        })}
        {dimension('Rotation', 'rotation', component, update, -Math.PI, '0.01')}
        {dimension('Elevation', 'elevation', component, update, -10)}
        {dimension('Length', 'length', component, update, 0)}
        {dimension('Width', 'width', component, update, 0.01)}
        {dimension('Height', 'height', component, update, 0.01)}
        {dimension('Depth / Projection', 'depth', component, update, 0.01)}
        {isBeam && (
          <div>
            <label className="inspector-field">
              <span>Profile</span>
              <select
                value={component.profile ?? 'rectangular'}
                onChange={(event) => update({ profile: event.target.value as BeamProfile })}
              >
                {beamProfiles.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            {profileDimension('Flange width', 'flangeWidth', component, update)}
            {profileDimension('Flange thickness', 'flangeThickness', component, update)}
            {profileDimension('Web thickness', 'webThickness', component, update)}
          </div>
        )}
        {isColumn && (
          <div>
            <label className="inspector-field">
              <span>Profile</span>
              <select
                value={component.profile ?? 'rectangular'}
                onChange={(event) => update({ profile: event.target.value as ColumnProfile })}
              >
                {columnProfiles.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            {profileDimension('Flange width', 'flangeWidth', component, update)}
            {profileDimension('Flange thickness', 'flangeThickness', component, update)}
            {profileDimension('Web thickness', 'webThickness', component, update)}
            {profileDimension('Inner width', 'innerWidth', component, update)}
            {profileDimension('Inner height', 'innerHeight', component, update)}
            {profileDimension('Diameter', 'diameter', component, update)}
            {profileDimension('Inner diameter', 'innerDiameter', component, update)}
          </div>
        )}
        {isFoundation && (
          <div>
            <label className="inspector-field">
              <span>Foundation type</span>
              <select
                value={component.foundationType ?? 'strip'}
                onChange={(event) => update({ foundationType: event.target.value as FoundationType })}
              >
                {foundationTypes.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            {dimension('Thickness', 'thickness', component, update, 0.05)}
          </div>
        )}
        {isFooting && (
          <div>
            {dimension('Width', 'width', component, update, 0.1)}
            {dimension('Depth', 'depth', component, update, 0.1)}
            {dimension('Height', 'height', component, update, 0.05)}
          </div>
        )}
        {isStair && (
          <div>
            <label className="inspector-field">
              <span>Stair form</span>
              <select
                value={component.form ?? 'straight'}
                onChange={(event) => update({ form: event.target.value as StairForm })}
              >
                {stairForms.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            {dimension('Riser height', 'riserHeight', component, update, 0.05)}
            {dimension('Tread depth', 'treadDepth', component, update, 0.05)}
            {dimension('Landing length', 'landingLength', component, update, 0.1)}
            {dimension('Landing width', 'landingWidth', component, update, 0.1)}
            <label className="inspector-field">
              <span>From level</span>
              <input
                value={component.fromLevelId ?? ''}
                onChange={(event) => update({ fromLevelId: event.target.value })}
              />
            </label>
            <label className="inspector-field">
              <span>To level</span>
              <input
                value={component.toLevelId ?? ''}
                onChange={(event) => update({ toLevelId: event.target.value })}
              />
            </label>
          </div>
        )}
        {isRamp && (
          <div>
            {dimension('Start elevation', 'startElevation', component, update, -10)}
            {dimension('End elevation', 'endElevation', component, update, -10)}
          </div>
        )}
        {isFoundationType && (
          <div>
            <label className="inspector-field">
              <span>Foundation type</span>
              <select
                value={component.foundationType ?? 'strip'}
                onChange={(event) => update({ foundationType: event.target.value as FoundationType })}
              >
                {foundationTypes.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            {dimension('Thickness', 'thickness', component, update, 0.05)}
          </div>
        )}
        <div className="fields-section">
          <h4>Relationships</h4>
          {component.relationships?.map((rel, idx) => (
            <div key={idx} className="relationship-row">
              <label className="inspector-field">
                <span>Target ID</span>
                <input
                  value={rel.targetId}
                  onChange={(event) => {
                    const rels = [...(component.relationships || [])]
                    rels[idx] = { ...rels[idx], targetId: event.target.value }
                    update({ relationships: rels })
                  }}
                />
              </label>
              <label className="inspector-field">
                <span>Kind</span>
                <select
                  value={rel.targetKind}
                  onChange={(event) => {
                    const rels = [...(component.relationships || [])]
                    rels[idx] = { ...rels[idx], targetKind: event.target.value as any }
                    update({ relationships: rels })
                  }}
                >
                  <option value="wall">Wall</option>
                  <option value="column">Column</option>
                  <option value="beam">Beam</option>
                  <option value="slab">Slab</option>
                  <option value="opening">Opening</option>
                  <option value="level">Level</option>
                </select>
              </label>
              <label className="inspector-field">
                <span>Attachment</span>
                <select
                  value={rel.attachmentType}
                  onChange={(event) => {
                    const rels = [...(component.relationships || [])]
                    rels[idx] = { ...rels[idx], attachmentType: event.target.value as AttachmentType }
                    update({ relationships: rels })
                  }}
                >
                  {attachmentTypes.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
              <label className="inspector-field">
                <span>Offset</span>
                <input
                  type="number"
                  step="0.05"
                  value={rel.offset ?? 0}
                  onChange={(event) => {
                    const rels = [...(component.relationships || [])]
                    rels[idx] = { ...rels[idx], offset: Number(event.target.value) }
                    update({ relationships: rels })
                  }}
                />
              </label>
              <button
                className="delete-button"
                onClick={() => {
                  const rels = component.relationships?.filter((_, i) => i !== idx) || []
                  update({ relationships: rels })
                }}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            className="add-button"
            onClick={() =>
              update({
                relationships: [
                  ...(component.relationships || []),
                  { targetId: '', targetKind: 'wall', attachmentType: 'fixed' },
                ],
              })
            }
          >
            Add relationship
          </button>
        </div>
      </div>
      <button
        className="delete-button"
        disabled={level.locked}
        onClick={() => {
          editProject((project) => {
            const target = project.buildings[0].levels.find((item) => item.id === level.id)
            if (target && !target.locked)
              target.components = target.components?.filter((item) => item.id !== component.id)
            return project
          })
          select(null)
        }}
      >
        Delete component
      </button>
    </aside>
  )
}
