import { expect, test } from 'bun:test'
import { defaultRoof } from '../../client/src/domain/types'
import { roof } from '../src/contracts/roof-site'

test('roof contract persists a dimensioned fascia build-up', () => {
  const result = roof.safeParse({ ...defaultRoof, fasciaDepth: 0.22, fasciaThickness: 0.06 })
  expect(result.success).toBe(true)
  if (result.success) {
    expect(result.data.fasciaDepth).toBe(0.22)
    expect(result.data.fasciaThickness).toBe(0.06)
  }
})

test('roof contract rejects a non-positive fascia thickness', () => {
  expect(roof.safeParse({ ...defaultRoof, fasciaThickness: 0 }).success).toBe(false)
  expect(roof.safeParse({ ...defaultRoof, fasciaThickness: -0.02 }).success).toBe(false)
})
