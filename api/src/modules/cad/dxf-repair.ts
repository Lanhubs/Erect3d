/**
 * A polyline's vertices run until the entity is closed by a SEQEND. The reader stops only there,
 * so a drawing whose polyline carries no SEQEND leaves it looking for an entity that never comes
 * and the parse never ends. Every polyline is therefore closed before the drawing is read.
 */

type Group = { code: number; value: string }

/** The entity a group starts, which is only an entity when the group code is zero. */
const kindOf = (group: Group | undefined) => (group && group.code === 0 ? group.value.trim() : '')

/**
 * Closes every polyline that the drawing leaves open. The drawing is returned unchanged when it
 * closes them all, so a well-formed drawing is never rewritten.
 */
export function closePolylines(text: string): string {
  const lines = text.split(/\r\n|\r|\n/g),
    groups: Group[] = []
  for (let index = 0; index + 1 < lines.length; index += 2)
    groups.push({ code: parseInt(lines[index]), value: lines[index + 1] })

  // The group a closing SEQEND is placed before, which is the entity that follows the polyline.
  const closes = new Set<number>()
  for (let index = 0; index < groups.length; index++) {
    if (kindOf(groups[index]) !== 'POLYLINE') continue
    let next = index + 1
    while (next < groups.length && groups[next].code !== 0) next++
    if (next >= groups.length) {
      closes.add(groups.length)
      break
    }
    const kind = kindOf(groups[next])
    if (kind === 'SEQEND') {
      index = next
      continue
    }
    if (kind !== 'VERTEX') {
      closes.add(next)
      index = next
      continue
    }
    // The polyline carries vertices, and they end with the SEQEND that closes the polyline.
    let cursor = next
    while (cursor < groups.length) {
      const vertexKind = kindOf(groups[cursor])
      if (vertexKind === 'SEQEND') {
        cursor++
        break
      }
      if (vertexKind !== 'VERTEX') {
        closes.add(cursor)
        break
      }
      let after = cursor + 1
      while (after < groups.length && groups[after].code !== 0) after++
      cursor = after
    }
    index = cursor - 1
  }
  if (!closes.size) return text

  const out: string[] = []
  for (let index = 0; index < groups.length; index++) {
    if (closes.has(index)) out.push('0', 'SEQEND')
    out.push(String(groups[index].code), groups[index].value)
  }
  if (closes.has(groups.length)) out.push('0', 'SEQEND')
  return out.join('\n')
}
