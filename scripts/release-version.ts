import { resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/

type Version = [major: number, minor: number, patch: number]

function parseVersion(value: string): Version | undefined {
  const match = SEMVER.exec(value)

  if (match === null) {
    return undefined
  }

  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The owner sets major and minor in the source. Each merge to main releases
 * the next patch in that line: the source version itself if that line has no
 * release yet, otherwise one more than the highest released patch.
 */
export function nextReleaseVersion(source: string, tags: string[]): string {
  const base = parseVersion(source)

  if (base === undefined) {
    throw new Error(`Version ${source} must look like MAJOR.MINOR.PATCH.`)
  }

  const [major, minor, patch] = base
  const released = tags
    .map((tag) => parseVersion(tag.replace(/^v/, '')))
    .filter(
      (version): version is Version =>
        version !== undefined && version[0] === major && version[1] === minor
    )
    .map((version) => version[2])

  const next =
    released.length === 0 ? patch : Math.max(patch, Math.max(...released) + 1)

  return `${major}.${minor}.${next}`
}

async function writeVersion(path: string, version: string): Promise<void> {
  const raw: unknown = await Bun.file(path).json()

  if (!isRecord(raw)) {
    throw new Error(`Expected JSON object in ${path}.`)
  }

  await Bun.write(path, `${JSON.stringify({ ...raw, version }, null, 2)}\n`)
}

if (import.meta.main) {
  const tags = (await Bun.$`git tag --list 'v*'`.cwd(root).text())
    .split('\n')
    .filter(Boolean)
  const rawPackage: unknown = await Bun.file(
    resolve(root, 'package.json')
  ).json()

  if (!isRecord(rawPackage) || typeof rawPackage.version !== 'string') {
    throw new Error('Expected string version field in package.json.')
  }

  const version = nextReleaseVersion(rawPackage.version, tags)

  await writeVersion(resolve(root, 'package.json'), version)
  await writeVersion(resolve(root, 'extension/manifest.json'), version)
  console.info(version)
}
