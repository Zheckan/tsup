import { expect, test } from 'bun:test'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { build } from './build'

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  })

  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, resolve(entry.parentPath, entry.name)))
    .sort()
}

test('builds the unpacked extension bundle with manifest, content script, stylesheet, license, and icons', async () => {
  const output = await mkdtemp(resolve(tmpdir(), 'tsup-build-test-'))

  try {
    await Bun.write(resolve(output, 'stale.txt'), 'remove me')
    await build({ outputDirectory: output })

    const files = await listFiles(output)

    expect(files).toEqual([
      'LICENSE',
      'content.css',
      'content.js',
      'icons/icon128.png',
      'icons/icon16.png',
      'icons/icon32.png',
      'icons/icon48.png',
      'manifest.json',
    ])

    const manifest = (await Bun.file(
      resolve(output, 'manifest.json')
    ).json()) as {
      manifest_version: number
      content_scripts: Array<{ js: string[]; css: string[]; run_at: string }>
    }

    expect(manifest.manifest_version).toBe(3)
    expect(manifest.content_scripts[0]?.js).toEqual(['content.js'])
    expect(manifest.content_scripts[0]?.css).toEqual(['content.css'])
    expect(manifest.content_scripts[0]?.run_at).toBe('document_start')
  } finally {
    await rm(output, { recursive: true, force: true })
  }
})
