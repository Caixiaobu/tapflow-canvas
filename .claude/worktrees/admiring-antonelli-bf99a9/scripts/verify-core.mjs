import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const tempDir = await mkdtemp(join(tmpdir(), 'tapflow-core-'))
process.env.TAPFLOW_DATA_DIR = tempDir

const { startServer } = await import('../server.mjs')
const { server, port, host } = await startServer({ port: 0, host: '127.0.0.1' })
const base = `http://${host}:${port}`

try {
  await verifyAssetUpload()
  await verifyGeneratedAssetStorage()
  await verifyStaticPathIsolation()
  await verifyWorkspaceSnapshot()
  await verifyWorkspaceBackups()
  await verifySettingsValidation()
  await verifyRemoteImageReferencesBlocked()
  console.log('core verification passed')
} finally {
  server.close()
  await rm(tempDir, { recursive: true, force: true })
}

async function verifyAssetUpload() {
  const validPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
    'base64',
  )
  const form = new FormData()
  form.append('file', new Blob([validPng], { type: 'image/png' }), 'tiny.png')
  const uploadOk = await fetch(`${base}/api/assets/upload`, { method: 'POST', body: form })
  assert(uploadOk.ok, `valid image upload rejected: ${uploadOk.status}`)
  const uploadJson = await uploadOk.json()
  const staticOk = await fetch(`${base}${uploadJson.imageUrl}`)
  assert(staticOk.ok, `uploaded image is not served: ${staticOk.status}`)

  const badForm = new FormData()
  badForm.append('file', new Blob([Buffer.from('<script>alert(1)</script>')], { type: 'image/png' }), 'x.png')
  const uploadBad = await fetch(`${base}/api/assets/upload`, { method: 'POST', body: badForm })
  assert(uploadBad.status === 400, `invalid image content was not rejected: ${uploadBad.status}`)
}

async function verifyGeneratedAssetStorage() {
  const generatedPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
    'base64',
  )
  await mkdir(join(tempDir, 'generated'), { recursive: true })
  await writeFile(join(tempDir, 'generated', 'cached.png'), generatedPng)
  const cached = await fetch(`${base}/generated/cached.png`)
  assert(cached.ok, `generated image cache is not served: ${cached.status}`)
}

async function verifyStaticPathIsolation() {
  await mkdir(join(tempDir, 'public_evil'), { recursive: true })
  await writeFile(join(tempDir, 'public_evil', 'secret.txt'), 'secret')
  const traversal = await fetch(`${base}/..%2Fpublic_evil%2Fsecret.txt`)
  assert(traversal.status === 404, `path traversal was served: ${traversal.status}`)
}

async function verifyWorkspaceSnapshot() {
  const saveSnapshot = await fetch(`${base}/api/workspace/snapshot`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      snapshot: {
        projects: [{ id: 'p1', name: '商业项目' }],
        activeProjectId: 'p1',
        projectRecords: { p1: { nodes: [], edges: [], viewport: { x: 1, y: 2, zoom: 1 } } },
        histories: { p1: [] },
      },
    }),
  })
  assert(saveSnapshot.ok, `workspace save failed: ${saveSnapshot.status}`)

  const loadSnapshot = await fetch(`${base}/api/workspace/snapshot`)
  const loaded = await loadSnapshot.json()
  assert(loaded.snapshot?.activeProjectId === 'p1', 'workspace snapshot did not round-trip')
}

async function verifyWorkspaceBackups() {
  const createBackup = await fetch(`${base}/api/workspace/backups`, { method: 'POST' })
  assert(createBackup.ok, `backup creation failed: ${createBackup.status}`)
  const created = await createBackup.json()
  assert(Array.isArray(created.backups) && created.backups.length, 'backup list was not returned')

  const backup = created.backups[0]
  const restore = await fetch(`${base}/api/workspace/backups?action=restore&file=${encodeURIComponent(backup.fileName)}`, {
    method: 'POST',
  })
  assert(restore.ok, `backup restore failed: ${restore.status}`)
  const restored = await restore.json()
  assert(restored.snapshot?.activeProjectId === 'p1', 'backup restore did not return the saved snapshot')
}

async function verifySettingsValidation() {
  const invalidSettings = await fetch(`${base}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image: { apiUrl: 'http://127.0.0.1:9999/images/generations' },
      chat: { baseUrl: 'https://code.newcli.com/codex/v1' },
    }),
  })
  assert(invalidSettings.status === 500, `non-HTTPS settings endpoint accepted: ${invalidSettings.status}`)
}

async function verifyRemoteImageReferencesBlocked() {
  const remoteReverse = await fetch(`${base}/api/images/reverse-prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageUrl: 'http://127.0.0.1:1/private.png' }),
  })
  const remoteText = await remoteReverse.text()
  assert(remoteReverse.status === 500, `remote reverse prompt URL unexpected status: ${remoteReverse.status}`)
  assert(/Remote image URLs are not allowed/.test(remoteText), 'remote reverse prompt URL was not blocked')
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}
