import { expect, test } from 'bun:test'
import { nextReleaseVersion } from './release-version'

test('uses the source version when no tags exist in that major.minor line', () => {
  expect(nextReleaseVersion('0.1.0', [])).toBe('0.1.0')
  expect(nextReleaseVersion('0.2.0', ['v0.1.0', 'v0.1.4'])).toBe('0.2.0')
})

test('increments past the highest released patch in the same major.minor line', () => {
  expect(nextReleaseVersion('0.1.0', ['v0.1.0', 'v0.1.2', 'v0.1.1'])).toBe(
    '0.1.3'
  )
  expect(nextReleaseVersion('0.1.5', ['v0.1.0', 'v0.1.2'])).toBe('0.1.5')
})

test('rejects non-semver version strings', () => {
  expect(() => nextReleaseVersion('0.1', [])).toThrow('MAJOR.MINOR.PATCH')
})
