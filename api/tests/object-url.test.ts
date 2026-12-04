import { expect, test } from 'bun:test'
import { readConfig } from '../src/config/env'
import { PrivateR2 } from '../src/storage/objects'
import { PrivateFilesystem } from '../src/storage/filesystem'
import {
  assertObjectKey,
  isObjectUrl,
  keyFromLocalUrl,
  keyFromR2Url,
  localObjectUrl,
  r2ObjectUrl,
} from '../src/storage/object-url'

const endpoint = `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`
const r2Config = readConfig({
  DATABASE_URL: 'postgres://test@localhost/erect_test',
  STORAGE_BACKEND: 'r2',
  R2_ENDPOINT: endpoint,
  R2_BUCKET: 'private-plans',
  R2_ACCESS_KEY_ID: 'test-access-id',
  R2_SECRET_ACCESS_KEY: 'test-secret',
})
const key = 'private/project/asset/plan.png'

test('a stored locator round-trips the object key for both storage backends', () => {
  const r2 = new PrivateR2(r2Config),
    filesystem = new PrivateFilesystem('/tmp/erect3d-object-url', 's'.repeat(64))
  expect(r2.keyFromUrl(r2.objectUrl(key))).toBe(key)
  expect(filesystem.keyFromUrl(filesystem.objectUrl(key))).toBe(key)
  expect(keyFromLocalUrl(localObjectUrl(key))).toBe(key)
  expect(keyFromR2Url(r2ObjectUrl(endpoint, 'private-plans', key), endpoint, 'private-plans')).toBe(key)
})

test('the R2 locator carries the endpoint and the bucket', () => {
  expect(r2ObjectUrl(`${endpoint}/`, 'private-plans', key)).toBe(`${endpoint}/private-plans/${key}`)
  expect(new PrivateR2(r2Config).objectUrl(key)).toBe(`${endpoint}/private-plans/${key}`)
})

test('a locator that names another endpoint or bucket is refused', () => {
  const r2 = new PrivateR2(r2Config)
  expect(() => r2.keyFromUrl('https://elsewhere.example/private-plans/private/a.png')).toThrow('not usable')
  expect(() => r2.keyFromUrl(`${endpoint}/other-bucket/private/a.png`)).toThrow('not usable')
  expect(() => r2.keyFromUrl('http://insecure.example/private-plans/private/a.png')).toThrow('not usable')
  expect(() =>
    new PrivateFilesystem('/tmp/erect3d-object-url', 's'.repeat(64)).keyFromUrl(
      `${endpoint}/private-plans/${key}`,
    ),
  ).toThrow('not usable')
})

test('a recovered key must be a plain relative object path', () => {
  expect(() => assertObjectKey('')).toThrow('not usable')
  expect(() => assertObjectKey('../outside')).toThrow('not usable')
  expect(() => assertObjectKey('private//outside')).toThrow('not usable')
  expect(() => assertObjectKey('/private/absolute')).toThrow('not usable')
  expect(assertObjectKey(key)).toBe(key)
})

test('a locator is recognised by its scheme alone', () => {
  expect(isObjectUrl(localObjectUrl(key))).toBe(true)
  expect(isObjectUrl(`${endpoint}/private-plans/${key}`)).toBe(true)
  expect(isObjectUrl(key)).toBe(false)
  expect(isObjectUrl('http://host/bucket/private/a.png')).toBe(false)
  expect(isObjectUrl(undefined)).toBe(false)
  expect(isObjectUrl(42)).toBe(false)
})

test('rows migrated before the operator backfill still resolve their key', () => {
  const r2 = new PrivateR2(r2Config)
  expect(r2.keyFromUrl(localObjectUrl(key))).toBe(key)
})
