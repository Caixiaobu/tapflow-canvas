import { copyFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

export default async function injectSharedEnv(context) {
  const projectDir = context.projectDir || context.packager?.projectDir || process.cwd()
  const source = join(projectDir, '.tapflow-shared.env')
  const target = join(context.appOutDir, 'resources', '.env')

  await copyFile(source, target)

  const info = await stat(target)
  if (!info.isFile() || info.size < 80) {
    throw new Error('Shared build env injection failed: resources/.env was not written')
  }
}
