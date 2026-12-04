import { expect, test } from 'bun:test'
import { insideRing, roomNameOf, rooms } from '../src/modules/cad/rooms'
import { at, label, rectangle } from './cad-entities'

const boundary = rectangle('ROOMS', 0, 0, 4000, 3000)

test('C12: a closed boundary nobody names is a room without a name', () => {
  const found = rooms([boundary], [])
  expect(found.rooms.length).toBe(1)
  expect(found.rooms[0].case).toBe('C12')
  expect(found.rooms[0].name).toBeUndefined()
  expect(found.rooms[0].points).toHaveLength(4)
  expect(found.rooms[0].evidence).toBe('closed room boundary')
})

test('C13: a label that names a room is a room with a point and no invented shape', () => {
  const found = rooms([], [label('LIVING', at(2000, 1500), 'vx_t_1')])
  expect(found.rooms.length).toBe(1)
  expect(found.rooms[0].case).toBe('C13')
  expect(found.rooms[0].name).toBe('LIVING')
  expect(found.rooms[0].points).toEqual([at(2000, 1500)])
  expect(found.rooms[0].evidence).toBe('room label LIVING')
})

test('C14: a boundary with one label inside takes its name from the label', () => {
  const found = rooms([boundary], [label('KITCHEN', at(2000, 1500), 'vx_t_1')])
  expect(found.rooms.length).toBe(1)
  expect(found.rooms[0].case).toBe('C14')
  expect(found.rooms[0].name).toBe('KITCHEN')
  expect(found.rooms[0].points).toHaveLength(4)
  expect(found.rooms[0].evidence).toBe('room KITCHEN from boundary')
})

test('C26: a closed region nobody labels is recorded as a question, not a name', () => {
  const found = rooms([boundary], [])
  expect(found.rooms[0].name).toBeUndefined()
  expect(found.ambiguities.length).toBe(1)
  const question = found.ambiguities[0]
  expect(question.question).toBe('Which room does this closed boundary name?')
  expect(question.options).toEqual(['an unnamed space'])
  expect(question.chosen).toBe('an unnamed space')
  expect(question.confidence).toBe(0.5)
})

test('C26: two labels in one boundary are recorded as the readings it allowed', () => {
  const found = rooms(
    [boundary],
    [label('KITCHEN', at(1000, 1000), 'vx_t_1'), label('BEDROOM', at(3000, 2000), 'vx_t_2')],
  )
  expect(found.rooms[0].case).toBe('C12')
  expect(found.ambiguities[0].options).toEqual(['KITCHEN', 'BEDROOM'])
  expect(found.ambiguities[0].confidence).toBe(0.3)
})

test('a dimension is not the name of a room', () => {
  expect(roomNameOf('3.5 m')).toBeNull()
  expect(roomNameOf('1200')).toBeNull()
  expect(roomNameOf('LIVING ROOM')).toBe('LIVING ROOM')
  expect(roomNameOf('BEDROOM 3.5 x 4.2')).toBe('BEDROOM 3.5 x 4.2')
})

test('a point inside a boundary is inside it', () => {
  expect(insideRing(boundary.points, at(2000, 1500))).toBe(true)
  expect(insideRing(boundary.points, at(5000, 1500))).toBe(false)
})
