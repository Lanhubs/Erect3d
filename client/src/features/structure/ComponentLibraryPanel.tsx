import { useState } from 'react'
import {
  uid,
  type ArchitecturalComponent,
  type ComponentKind,
  type Level,
  type Selection,
} from '../../domain/types'
import { useProject } from '../../state/project'
import { ComponentCategories, ComponentLabels, ComponentIcons } from '../../geometry/archComponents'

export function ComponentLibraryPanel({
  level,
  select,
  embedded = false,
}: {
  level: Level
  select: (selection: Selection) => void
  embedded?: boolean
}) {
  const [open, setOpen] = useState(embedded)
  const [category, setCategory] = useState<keyof typeof ComponentCategories>('structural')
  const [kind, setKind] = useState<ComponentKind>('beam')
  const editProject = useProject((state) => state.editProject)

  const kindsInCategory = [...ComponentCategories[category]] as ComponentKind[]

  const add = () => {
    const wall = level.walls.find((item) => item.kind === 'exterior') || level.walls[0]
    const start = wall?.start || { x: 0, z: 0 }
    const end = wall
      ? {
          x:
            start.x +
            (wall.end.x - start.x) *
              Math.min(1, 5 / Math.max(0.1, Math.hypot(wall.end.x - start.x, wall.end.z - start.z))),
          z:
            start.z +
            (wall.end.z - start.z) *
              Math.min(1, 5 / Math.max(0.1, Math.hypot(wall.end.x - start.x, wall.end.z - start.z))),
        }
      : { x: 5, z: 0 }

    let component: Partial<ArchitecturalComponent> = {
      id: uid('comp'),
      kind,
      name: ComponentLabels[kind],
      levelId: level.id,
      start,
      end,
      elevation: 0,
      width: 0.2,
      height: 0.3,
      material: 'reinforced-concrete',
      visible: true,
      locked: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      relationships: [],
    }

    // Set defaults based on kind
    switch (kind) {
      case 'beam':
        component = {
          ...component,
          length: 5,
          width: 0.2,
          height: 0.3,
          profile: 'rectangular',
          material: 'reinforced-concrete',
        }
        break
      case 'column':
        component = {
          ...component,
          end: undefined,
          position: start,
          width: 0.3,
          depth: 0.3,
          height: 3,
          profile: 'rectangular',
          material: 'reinforced-concrete',
        }
        break
      case 'lintel':
        component = {
          ...component,
          length: 2,
          width: 0.2,
          height: 0.25,
          profile: 'rectangular',
          material: 'reinforced-concrete',
        }
        break
      case 'parapet':
        component = { ...component, length: 5, width: 0.2, height: 1.1, depth: 0.2, material: 'concrete' }
        break
      case 'cantilever':
        component = {
          ...component,
          length: 2,
          width: 1,
          height: 0.3,
          depth: 2,
          material: 'reinforced-concrete',
        }
        break
      case 'balcony':
        component = {
          ...component,
          length: 3,
          width: 1.5,
          height: 1.1,
          depth: 1.5,
          material: 'reinforced-concrete',
        }
        break
      case 'canopy':
        component = {
          ...component,
          length: 4,
          width: 2,
          height: 0.2,
          depth: 2,
          elevation: 2.4,
          material: 'steel',
        }
        break
      case 'straight-stair':
        component = {
          ...component,
          length: 4.5,
          width: 1.1,
          height: 2.7,
          form: 'straight',
          riserHeight: 0.17,
          treadDepth: 0.28,
          landingLength: 1.2,
          material: 'reinforced-concrete',
        }
        break
      case 'spiral-stair':
        component = { ...component, diameter: 1.5, width: 1.5, height: 3, form: 'spiral', material: 'steel' }
        break
      case 'ramp':
        component = { ...component, length: 4, width: 1.2, depth: 0.15, material: 'reinforced-concrete' }
        break
      case 'foundation':
        component = {
          ...component,
          length: 5,
          width: 0.6,
          height: 0.5,
          foundationType: 'strip',
          material: 'reinforced-concrete',
        }
        break
      case 'footing':
        component = {
          ...component,
          width: 1,
          depth: 1,
          height: 0.4,
          foundationType: 'pad',
          material: 'reinforced-concrete',
        }
        break
      case 'retaining-wall':
        component = { ...component, length: 5, width: 0.3, height: 2, material: 'reinforced-concrete' }
        break
      case 'ramp':
        component = { ...component, length: 4, width: 1.2, depth: 0.15, material: 'reinforced-concrete' }
        break
    }

    const newComponent: ArchitecturalComponent = {
      id: uid('comp'),
      kind,
      name: ComponentLabels[kind],
      levelId: level.id,
      start: component.start || { x: 0, z: 0 },
      end: component.end,
      position: component.position,
      elevation: component.elevation ?? 0,
      rotation: component.rotation ?? 0,
      length: component.length,
      width: component.width ?? 0.2,
      height: component.height ?? 0.3,
      depth: component.depth,
      profile: component.profile,
      flangeWidth: component.flangeWidth,
      flangeThickness: component.flangeThickness,
      webThickness: component.webThickness,
      innerWidth: component.innerWidth,
      innerHeight: component.innerHeight,
      diameter: component.diameter,
      innerDiameter: component.innerDiameter,
      form: component.form,
      riserHeight: component.riserHeight,
      treadDepth: component.treadDepth,
      landingLength: component.landingLength,
      landingWidth: component.landingWidth,
      fromLevelId: component.fromLevelId,
      toLevelId: component.toLevelId,
      foundationType: component.foundationType,
      thickness: component.thickness,
      material: component.material ?? 'reinforced-concrete',
      color: component.color,
      visible: true,
      locked: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      relationships: [],
    }

    editProject((project) => {
      const target = project.buildings[0].levels.find((item) => item.id === level.id)
      if (target && !target.locked) {
        target.components ||= []
        target.components.push(newComponent)
      }
      return project
    })
    select({ kind: 'component', id: newComponent.id })
  }

  const remove = (id: string) =>
    editProject((project) => {
      const target = project.buildings[0].levels.find((item) => item.id === level.id)
      if (target && !target.locked) target.components = target.components?.filter((item) => item.id !== id)
      return project
    })

  return (
    <section className="structure-panel" aria-label="Component library">
      <button className="structure-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        Components · {level.components?.length || 0}
        <span>{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="structure-body">
          <div className="structure-row">
            <select
              aria-label="Component category"
              value={category}
              onChange={(event) => {
                const newCat = event.target.value as keyof typeof ComponentCategories
                setCategory(newCat)
                setKind(ComponentCategories[newCat][0] as ComponentKind)
              }}
            >
              {Object.entries(ComponentCategories).map(([cat, kinds]) => (
                <option key={cat} value={cat}>
                  {cat.charAt(0).toUpperCase() + cat.slice(1)} ({kinds.length})
                </option>
              ))}
            </select>
          </div>
          <div className="structure-row">
            <select
              aria-label="Component type"
              value={kind}
              onChange={(event) => setKind(event.target.value as ComponentKind)}
            >
              {kindsInCategory.map((item: ComponentKind) => (
                <option key={item} value={item}>
                  {ComponentIcons[item]} {ComponentLabels[item]}
                </option>
              ))}
            </select>
          </div>
          <button disabled={level.locked} onClick={add}>
            Add {ComponentLabels[kind]}
          </button>
          {level.components?.map((component) => (
            <div className="structure-row" key={component.id}>
              <span>
                {ComponentIcons[component.kind]} {component.name} · {component.kind}
              </span>
              <button onClick={() => select({ kind: 'component', id: component.id })}>Edit</button>
              <button disabled={level.locked} onClick={() => remove(component.id)}>
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
