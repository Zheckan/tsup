import { expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createZip } from './createZip'

test('creates a valid, deterministic ZIP archive preserving file order and content', async () => {
  const encoder = new TextEncoder()
  const entries = [
    { path: 'manifest.json', data: encoder.encode('{"name":"Tsup"}\n') },
    { path: 'content.js', data: encoder.encode('console.info("ok")\n') },
  ]

  const first = createZip(entries)
  const second = createZip(entries)

  expect(second).toEqual(first)

  const dir = await mkdtemp(resolve(tmpdir(), 'tsup-zip-test-'))
  const archivePath = resolve(dir, 'test.zip')

  try {
    await Bun.write(archivePath, first)

    const listing = Bun.spawnSync(['unzip', '-Z1', archivePath])
      .stdout.toString()
      .trim()
      .split('\n')

    expect(listing).toEqual(['manifest.json', 'content.js'])

    const manifestText = Bun.spawnSync([
      'unzip',
      '-p',
      archivePath,
      'manifest.json',
    ]).stdout.toString()

    expect(manifestText).toBe('{"name":"Tsup"}\n')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
