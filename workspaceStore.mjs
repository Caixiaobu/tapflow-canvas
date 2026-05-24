import { existsSync, readFileSync } from 'node:fs'
import { copyFile, mkdir, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

const maxWorkspaceBytes = 32 * 1024 * 1024
const maxProjects = 100
const maxNodesPerProject = 1200
const maxEdgesPerProject = 2400

let writeQueue = Promise.resolve()
const maxHistoryItemsPerProject = 120
const maxBackups = 24
const minAutoBackupIntervalMs = 5 * 60 * 1000

export async function handleWorkspaceSnapshot(req, res) {
  try {
    if (req.method === 'GET') {
      sendJson(res, 200, {
        snapshot: readWorkspaceSnapshot(),
        storagePath: workspaceFilePath(),
      })
      return
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return
    }

    const payload = await readJsonBody(req, maxWorkspaceBytes)
    const snapshot = normalizeWorkspaceSnapshot(payload?.snapshot || payload)
    if (!snapshot) {
      sendJson(res, 400, { error: 'Workspace snapshot is required' })
      return
    }

    await createAutoBackupIfNeeded()
    await saveWorkspaceSnapshot(snapshot)
    sendJson(res, 200, {
      ok: true,
      savedAt: snapshot.savedAt,
      storagePath: workspaceFilePath(),
    })
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Workspace persistence failed' })
  }
}

export async function handleWorkspaceBackups(req, res) {
  try {
    if (req.method === 'GET') {
      sendJson(res, 200, { backups: await listWorkspaceBackups(), storagePath: backupsDirPath() })
      return
    }

    if (req.method === 'POST') {
      const url = new URL(req.url || '/api/workspace/backups', 'http://localhost')
      if (url.searchParams.get('action') === 'restore') {
        const fileName = sanitizeBackupFileName(url.searchParams.get('file'))
        if (!fileName) {
          sendJson(res, 400, { error: 'Backup file is required' })
          return
        }
        const snapshot = await restoreWorkspaceBackup(fileName)
        sendJson(res, 200, { ok: true, snapshot, restoredFrom: fileName })
        return
      }

      const backup = await createWorkspaceBackup('manual')
      sendJson(res, 200, { ok: true, backup, backups: await listWorkspaceBackups() })
      return
    }

    if (req.method === 'DELETE') {
      const url = new URL(req.url || '/api/workspace/backups', 'http://localhost')
      const fileName = sanitizeBackupFileName(url.searchParams.get('file'))
      if (!fileName) {
        sendJson(res, 400, { error: 'Backup file is required' })
        return
      }
      await unlink(join(backupsDirPath(), fileName))
      sendJson(res, 200, { ok: true, backups: await listWorkspaceBackups() })
      return
    }

    sendJson(res, 405, { error: 'Method not allowed' })
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Workspace backup failed' })
  }
}

export function readWorkspaceSnapshot() {
  const file = workspaceFilePath()
  if (!existsSync(file)) return null

  try {
    return normalizeWorkspaceSnapshot(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return null
  }
}

async function saveWorkspaceSnapshot(snapshot) {
  const file = workspaceFilePath()
  writeQueue = writeQueue.then(async () => {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
  })
  return writeQueue
}

function workspaceFilePath() {
  if (process.env.TAPFLOW_WORKSPACE_FILE) return process.env.TAPFLOW_WORKSPACE_FILE
  if (process.env.TAPFLOW_DATA_DIR) return join(process.env.TAPFLOW_DATA_DIR, 'workspace.json')
  return join(process.cwd(), '.tapflow-workspace.json')
}

function backupsDirPath() {
  return join(dirname(workspaceFilePath()), 'workspace-backups')
}

async function createAutoBackupIfNeeded() {
  if (!existsSync(workspaceFilePath())) return null

  const [latest] = await listWorkspaceBackups()
  if (latest && Date.now() - latest.createdAt < minAutoBackupIntervalMs) return null
  return createWorkspaceBackup('auto')
}

async function createWorkspaceBackup(reason) {
  const file = workspaceFilePath()
  if (!existsSync(file)) return null

  await mkdir(backupsDirPath(), { recursive: true })
  const fileName = `workspace-${new Date().toISOString().replace(/[:.]/g, '-')}-${reason}.json`
  const backupPath = join(backupsDirPath(), fileName)
  await copyFile(file, backupPath)
  await rotateWorkspaceBackups()
  const info = await stat(backupPath)
  return { fileName, createdAt: info.mtimeMs, size: info.size, reason }
}

async function listWorkspaceBackups() {
  if (!existsSync(backupsDirPath())) return []

  const entries = await readdir(backupsDirPath(), { withFileTypes: true })
  const backups = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && /^workspace-.+\.json$/.test(entry.name))
      .map(async (entry) => {
        const info = await stat(join(backupsDirPath(), entry.name))
        return {
          fileName: entry.name,
          createdAt: info.mtimeMs,
          size: info.size,
          reason: entry.name.includes('-manual.json') ? 'manual' : 'auto',
        }
      }),
  )
  return backups.sort((left, right) => right.createdAt - left.createdAt)
}

async function rotateWorkspaceBackups() {
  const backups = await listWorkspaceBackups()
  await Promise.all(backups.slice(maxBackups).map((backup) => unlink(join(backupsDirPath(), backup.fileName)).catch(() => {})))
}

async function restoreWorkspaceBackup(fileName) {
  const backupPath = join(backupsDirPath(), sanitizeBackupFileName(fileName))
  if (!existsSync(backupPath)) throw new Error('Backup file was not found')

  const snapshot = normalizeWorkspaceSnapshot(JSON.parse(readFileSync(backupPath, 'utf8')))
  if (!snapshot) throw new Error('Backup file is invalid')
  await saveWorkspaceSnapshot(snapshot)
  return snapshot
}

function normalizeWorkspaceSnapshot(value) {
  if (!value || typeof value !== 'object') return null

  const projects = Array.isArray(value.projects)
    ? value.projects
        .filter((project) => project?.id)
        .slice(0, maxProjects)
        .map((project) => ({
          id: safeString(project.id, 120),
          name: safeString(project.name || '未命名项目', 120),
          createdAt: safeTimestamp(project.createdAt),
          updatedAt: safeTimestamp(project.updatedAt),
        }))
    : []
  if (!projects.length) return null

  const activeProjectId = projects.some((project) => project.id === value.activeProjectId)
    ? value.activeProjectId
    : projects[0].id

  return {
    version: 1,
    savedAt: value.savedAt || new Date().toISOString(),
    activeProjectId,
    projects,
    projectRecords: normalizeProjectRecords(value.projectRecords, projects),
    histories: normalizeHistories(value.histories, projects),
  }
}

function normalizeProjectRecords(records, projects) {
  const source = records && typeof records === 'object' ? records : {}
  return Object.fromEntries(
    projects.map((project) => {
      const record = source[project.id] && typeof source[project.id] === 'object' ? source[project.id] : {}
      return [
        project.id,
        {
          nodes: Array.isArray(record.nodes) ? record.nodes.slice(0, maxNodesPerProject) : [],
          edges: Array.isArray(record.edges) ? record.edges.slice(0, maxEdgesPerProject) : [],
          viewport: normalizeViewport(record.viewport),
          time: safeTimestamp(record.time),
        },
      ]
    }),
  )
}

function normalizeHistories(histories, projects) {
  const source = histories && typeof histories === 'object' ? histories : {}
  return Object.fromEntries(
    projects.map((project) => [
      project.id,
      Array.isArray(source[project.id]) ? source[project.id].slice(0, maxHistoryItemsPerProject) : [],
    ]),
  )
}

function normalizeViewport(viewport) {
  return {
    x: safeNumber(viewport?.x, 360),
    y: safeNumber(viewport?.y, 160),
    zoom: Math.min(2, Math.max(0.05, safeNumber(viewport?.zoom, 0.92))),
  }
}

function safeNumber(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function safeTimestamp(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : Date.now()
}

function safeString(value, maxLength) {
  return String(value || '').slice(0, maxLength)
}

function sanitizeBackupFileName(fileName) {
  const value = basename(String(fileName || '').trim())
  return /^workspace-.+\.json$/.test(value) ? value : ''
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > maxBytes) {
        reject(new Error('Workspace payload is too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('error', reject)
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(raw ? JSON.parse(raw) : {})
      } catch (error) {
        reject(error)
      }
    })
  })
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}
