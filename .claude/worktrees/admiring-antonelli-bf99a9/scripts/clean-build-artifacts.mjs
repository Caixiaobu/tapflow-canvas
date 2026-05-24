import { rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
const distDir = resolve(projectRoot, 'dist')
const localAssetDirs = ['generated', 'uploads']

for (const dirName of localAssetDirs) {
  const target = resolve(distDir, dirName)
  if (!target.startsWith(`${distDir}\\`) && !target.startsWith(`${distDir}/`)) {
    throw new Error(`Refusing to clean outside dist: ${target}`)
  }
  await rm(target, { recursive: true, force: true })
}
