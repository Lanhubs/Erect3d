import { ApiError } from '../security/errors'

/**
 * Stored files are referenced by a canonical, unsigned locator. The object key stays recoverable
 * from it because the key is the signing input: a signed URL is a bearer credential and must never
 * be persisted, while the plain locator is only a pointer at a private object.
 */
export const localScheme = 'local://'

const invalidUrl = () => new ApiError(422, 'INVALID_OBJECT_URL', 'Stored object URL is not usable')

export function isObjectUrl(value: unknown): value is string {
  return typeof value === 'string' && (value.startsWith(localScheme) || value.startsWith('https://'))
}

function trimOrigin(endpoint: string) {
  return endpoint.replace(/\/+$/, '')
}

export function localObjectUrl(key: string): string {
  return `${localScheme}${key}`
}

export function r2ObjectUrl(endpoint: string, bucket: string, key: string): string {
  return `${trimOrigin(endpoint)}/${bucket}/${key}`
}

export function keyFromLocalUrl(url: string): string {
  if (!url.startsWith(localScheme)) throw invalidUrl()
  return url.slice(localScheme.length)
}

export function keyFromR2Url(url: string, endpoint: string, bucket: string): string {
  const prefix = `${trimOrigin(endpoint)}/${bucket}/`
  if (!url.startsWith(prefix)) throw invalidUrl()
  return url.slice(prefix.length)
}

/** A key recovered from a locator must still be a plain relative object path. */
export function assertObjectKey(key: string): string {
  if (!key || key.startsWith('/') || key.split('/').some((part) => !part || part === '.' || part === '..'))
    throw invalidUrl()
  return key
}
