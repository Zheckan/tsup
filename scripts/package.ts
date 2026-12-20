import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { relative, resolve } from 'node:path'
import { createZip } from '@/utils/createZip'
import { build } from './build'

const root = resolve(import.meta.dir, '..')

/** The only files a release archive may contain. */
export const RELEASE_FILES = [
  'manifest.json',
  'content.js',
  'content.css',
  'LICENSE',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
] as const

function readVersionField(value: unknown): unknown {
  if (typeof value === 'object' && value !== null && 'version' in value) {
    return value.version
  }

  return undefined
}

export function assertVersionsMatch(
  packageVersion: unknown,
  manifestVersion: unknown
): string {
  if (
    typeof packageVersion !== 'string' ||
    packageVersion !== manifestVersion
  ) {
    throw new Error(
      `package.json version (${String(packageVersion)}) and extension/manifest.json version (${String(manifestVersion)}) must match.`
    )
  }

  if (!/^\d+(\.\d+){0,3}$/.test(packageVersion)) {
    throw new Error(
      `Version ${packageVersion} is not a valid Chrome extension version.`
    )
  }

  return packageVersion
}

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

function sha256(data: Uint8Array): string {
  return new Bun.CryptoHasher('sha256').update(data).digest('hex')
}

export type PackageOptions = {
  outputDirectory?: string
}

export type PackageResult = {
  zipPath: string
  sha256: string
  version: string
  omitted: string[]
}

export async function packageExtension(
  options: PackageOptions = {}
): Promise<PackageResult> {
  const outputDirectory = options.outputDirectory ?? resolve(root, 'release')
  const packageJson: unknown = await Bun.file(
    resolve(root, 'package.json')
  ).json()
  const manifestJson: unknown = await Bun.file(
    resolve(root, 'extension/manifest.json')
  ).json()
  const version = assertVersionsMatch(
    readVersionField(packageJson),
    readVersionField(manifestJson)
  )

  const staging = await mkdtemp(resolve(tmpdir(), 'tsup-package-'))

  try {
    await build({ outputDirectory: staging })
    const built = await listFiles(staging)
    const missing = RELEASE_FILES.filter((path) => !built.includes(path))

    if (missing.length > 0) {
      throw new Error(
        `The build is missing release files: ${missing.join(', ')}`
      )
    }

    const entries = await Promise.all(
      RELEASE_FILES.map(async (path) => ({
        path,
        data: new Uint8Array(
          await Bun.file(resolve(staging, path)).arrayBuffer()
        ),
      }))
    )

    const archive = createZip(entries)
    const hash = sha256(archive)
    const name = `tsup-${version}.zip`
    const zipPath = resolve(outputDirectory, name)

    await mkdir(outputDirectory, { recursive: true })
    await Bun.write(zipPath, archive)
    await Bun.write(`${zipPath}.sha256`, `${hash}  ${name}\n`)

    return {
      zipPath,
      sha256: hash,
      version,
      omitted: built.filter(
        (path) => !RELEASE_FILES.some((allowed) => allowed === path)
      ),
    }
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const result = await packageExtension()

  console.info(
    `Packaged ${relative(root, result.zipPath)} (version ${result.version})`
  )
  console.info(`SHA-256 ${result.sha256}`)

  if (result.omitted.length > 0) {
    console.info(`Left out of the release: ${result.omitted.join(', ')}`)
  }
}
