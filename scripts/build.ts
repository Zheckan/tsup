import { copyFile, mkdir, rm } from 'node:fs/promises'
import { relative, resolve } from 'node:path'

const STATIC_EXTENSION_FILES = ['manifest.json', 'content.css'] as const

const ICON_FILES = [
  'icon16.png',
  'icon32.png',
  'icon48.png',
  'icon128.png',
] as const

export type BuildOptions = {
  outputDirectory?: string
}

export async function build(options: BuildOptions = {}): Promise<void> {
  const root = resolve(import.meta.dir, '..')
  const output = options.outputDirectory ?? resolve(root, 'dist')

  await rm(output, { recursive: true, force: true })
  await mkdir(resolve(output, 'icons'), { recursive: true })

  const result = await Bun.build({
    entrypoints: [resolve(root, 'src/entries/content.ts')],
    outdir: output,
    target: 'browser',
    format: 'iife',
    minify: true,
    env: 'disable',
  })

  if (!result.success) {
    throw new Error(result.logs.map((log) => log.message).join('\n'))
  }

  for (const name of STATIC_EXTENSION_FILES) {
    await copyFile(resolve(root, 'extension', name), resolve(output, name))
  }

  for (const icon of ICON_FILES) {
    await copyFile(
      resolve(root, 'extension/icons', icon),
      resolve(output, 'icons', icon)
    )
  }

  await copyFile(resolve(root, 'LICENSE'), resolve(output, 'LICENSE'))

  const bytes = Bun.file(resolve(output, 'content.js')).size
  const label = output.startsWith(root)
    ? relative(root, output)
    : 'staging directory'

  console.info(`Built ${label}: content.js (${(bytes / 1024).toFixed(1)} KiB)`)
}

if (import.meta.main) {
  await build()
}
