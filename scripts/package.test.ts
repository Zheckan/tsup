import { expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { assertVersionsMatch, packageExtension, RELEASE_FILES } from './package'

test('release ZIP contains only allowlisted files, is deterministic, and writes a matching checksum', async () => {
  const output = await mkdtemp(resolve(tmpdir(), 'tsup-package-test-'))

  try {
    const first = await packageExtension({ outputDirectory: output })
    const second = await packageExtension({ outputDirectory: output })

    expect(second.sha256).toBe(first.sha256)
    expect(await Bun.file(second.zipPath).bytes()).toEqual(
      await Bun.file(first.zipPath).bytes()
    )
    expect(first.zipPath.endsWith(`tsup-${first.version}.zip`)).toBe(true)

    const listing = Bun.spawnSync(['unzip', '-Z1', first.zipPath])
      .stdout.toString()
      .trim()
      .split('\n')

    expect(listing).toEqual([...RELEASE_FILES])
    expect(await Bun.file(`${first.zipPath}.sha256`).text()).toBe(
      `${first.sha256}  tsup-${first.version}.zip\n`
    )
  } finally {
    await rm(output, { recursive: true, force: true })
  }
})

test('rejects mismatched or invalid Chrome extension versions', () => {
  expect(assertVersionsMatch('0.1.0', '0.1.0')).toBe('0.1.0')
  expect(() => assertVersionsMatch('0.1.0', '0.2.0')).toThrow('must match')
  expect(() => assertVersionsMatch('0.1.0-beta', '0.1.0-beta')).toThrow(
    'not a valid Chrome extension version'
  )
})
