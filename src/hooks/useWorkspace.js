import { useCallback, useEffect, useRef, useState } from 'react'
import {
  initialNodes,
  initialEdges,
  workspaceActiveKey,
  workspaceHistoryPrefix,
  workspaceIndexKey,
  workspaceProjectPrefix,
  legacyGenerationHistoryKey,
} from '../constants'
import { id } from '../utils'

function createWorkspaceProject(name = '未命名项目') {
  const now = Date.now()
  return { id: id(), name, createdAt: now, updatedAt: now }
}

function projectStorageKey(projectId) {
  return `${workspaceProjectPrefix}${projectId}`
}

function projectHistoryKey(projectId) {
  return `${workspaceHistoryPrefix}${projectId}`
}

function readLocalStorageJson(key, fallback) {
  try {
    const saved = localStorage.getItem(key)
    return saved ? JSON.parse(saved) : fallback
  } catch {
    return fallback
  }
}

function createProjectRecord(nodes = [], edges = [], viewport = { x: 360, y: 160, zoom: 0.92 }) {
  return {
    nodes: Array.isArray(nodes) ? nodes : [],
    edges: Array.isArray(edges) ? edges : [],
    viewport: viewport || { x: 360, y: 160, zoom: 0.92 },
    time: Date.now(),
  }
}

function isTransientImageGenerationError(error) {
  return /官方算力限制|请求数量过多|No image was returned|上游没有返回|没有返回可用图片|图片通道|生成通道|503|502|504|rate limit|capacity|timeout|超时|稍后再试/i.test(
    String(error || ''),
  )
}

function normalizeRestoredNodes(nodes) {
  if (!Array.isArray(nodes)) return []

  return nodes.map((node) => {
    const transientError = isTransientImageGenerationError(node?.data?.error)
    if (!node?.data?.loading && !transientError) return node

    return {
      ...node,
      selected: false,
      data: {
        ...node.data,
        loading: false,
        generationProgress: null,
        generationStatus: '',
        generationStartedAt: null,
        error: transientError
          ? ''
          : node.data.imageUrl
          ? node.data.error || ''
          : node.data.error || '上次生成任务已随应用关闭中断，请重新点击生成。',
      },
    }
  })
}

function buildWorkspaceSnapshot({ projects, activeProjectId, nodes, edges, viewport, generationHistory }) {
  const normalizedProjects = Array.isArray(projects) && projects.length
    ? projects
    : [createWorkspaceProject('默认项目')]
  const projectRecords = {}
  const histories = {}

  normalizedProjects.forEach((project) => {
    const isActive = project.id === activeProjectId
    projectRecords[project.id] = isActive
      ? createProjectRecord(nodes, edges, viewport)
      : readLocalStorageJson(projectStorageKey(project.id), createProjectRecord())
    histories[project.id] = isActive
      ? (Array.isArray(generationHistory) ? generationHistory : [])
      : readLocalStorageJson(projectHistoryKey(project.id), [])
  })

  return {
    version: 1,
    savedAt: new Date().toISOString(),
    activeProjectId: normalizedProjects.some((p) => p.id === activeProjectId)
      ? activeProjectId
      : normalizedProjects[0].id,
    projects: normalizedProjects,
    projectRecords,
    histories,
  }
}

function persistWorkspaceSnapshotLocally(snapshot) {
  if (!snapshot?.projects?.length) return

  localStorage.setItem(workspaceIndexKey, JSON.stringify(snapshot.projects))
  localStorage.setItem(workspaceActiveKey, snapshot.activeProjectId || snapshot.projects[0].id)
  snapshot.projects.forEach((project) => {
    const record = snapshot.projectRecords?.[project.id] || createProjectRecord()
    const history = Array.isArray(snapshot.histories?.[project.id])
      ? snapshot.histories[project.id]
      : []
    localStorage.setItem(projectStorageKey(project.id), JSON.stringify(record))
    localStorage.setItem(projectHistoryKey(project.id), JSON.stringify(history))
  })
}

function sanitizeFileName(value) {
  return String(value || 'image')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .slice(0, 80) || 'image'
}

function loadWorkspaceProjects() {
  try {
    const saved = localStorage.getItem(workspaceIndexKey)
    const parsed = saved ? JSON.parse(saved) : null
    if (Array.isArray(parsed) && parsed.length) return parsed
  } catch {
    localStorage.removeItem(workspaceIndexKey)
  }

  const firstProject = createWorkspaceProject('默认项目')
  try {
    localStorage.setItem(workspaceIndexKey, JSON.stringify([firstProject]))
    localStorage.setItem(workspaceActiveKey, firstProject.id)
  } catch {
    // Local storage may be full; the in-memory project still lets the app run.
  }
  return [firstProject]
}

/**
 * @param {Object} params
 * @param {Array}  params.nodes
 * @param {Array}  params.edges
 * @param {Function} params.setNodes
 * @param {Function} params.setEdges
 * @param {Function} params.getViewport
 * @param {Function} params.setViewport
 * @param {Array}  [params.generationHistory]
 * @param {Function} [params.setGenerationHistory]
 * @param {Function} [params.setSelectedNodeId]
 * @param {Function} [params.setSelectedEdgeId]
 * @param {Function} [params.setCollabStatus]
 */
export default function useWorkspace({
  nodes,
  edges,
  setNodes,
  setEdges,
  getViewport,
  setViewport,
  generationHistory,
  setGenerationHistory,
  setSelectedNodeId,
  setSelectedEdgeId,
  setCollabStatus,
}) {
  const syncingRef = useRef(false)
  const broadcastRef = useRef(null)
  const [workspaceBackupLoaded, setWorkspaceBackupLoaded] = useState(false)

  const [projects, setProjects] = useState(loadWorkspaceProjects)
  const [activeProjectId, setActiveProjectId] = useState(() => {
    const savedActiveId = localStorage.getItem(workspaceActiveKey)
    const availableProjects = loadWorkspaceProjects()
    return availableProjects.some((p) => p.id === savedActiveId)
      ? savedActiveId
      : availableProjects[0]?.id || createWorkspaceProject().id
  })

  const [history, setHistory] = useState([])
  const [future, setFuture] = useState([])
  const [workspaceBackups, setWorkspaceBackups] = useState([])
  const [backupMessage, setBackupMessage] = useState('')

  const activeProject = projects.find((p) => p.id === activeProjectId)
    || projects[0]
    || createWorkspaceProject()

  // ── Restore workspace from server on mount ───────────────────────
  useEffect(() => {
    let cancelled = false

    async function restoreWorkspaceBackup() {
      try {
        const response = await fetch('/api/workspace/snapshot')
        if (!response.ok) throw new Error('Workspace backup unavailable')
        const data = await response.json()
        const snapshot = data.snapshot
        if (!snapshot?.projects?.length || cancelled) return

        try {
          persistWorkspaceSnapshotLocally(snapshot)
        } catch {
          // File snapshot remains authoritative even if browser storage is full.
        }

        const nextProjects = snapshot.projects
        const nextActiveProjectId = nextProjects.some((p) => p.id === snapshot.activeProjectId)
          ? snapshot.activeProjectId
          : nextProjects[0].id
        const activeRecord = snapshot.projectRecords?.[nextActiveProjectId] || createProjectRecord()
        const activeHistory = Array.isArray(snapshot.histories?.[nextActiveProjectId])
          ? snapshot.histories[nextActiveProjectId]
          : []

        syncingRef.current = true
        setProjects(nextProjects)
        setActiveProjectId(nextActiveProjectId)
        setNodes(normalizeRestoredNodes(activeRecord.nodes))
        setEdges(Array.isArray(activeRecord.edges) ? activeRecord.edges : [])
        setGenerationHistory?.(activeHistory)
        if (activeRecord.viewport) {
          window.requestAnimationFrame(() => setViewport(activeRecord.viewport, { duration: 0 }))
        }
        setHistory([])
        setFuture([])
        setSelectedNodeId?.(null)
        setSelectedEdgeId?.(null)
        setCollabStatus?.('已恢复本地长期项目')
        window.setTimeout(() => { syncingRef.current = false }, 120)
      } catch {
        // App can still run from browser storage.
      } finally {
        if (!cancelled) setWorkspaceBackupLoaded(true)
      }
    }

    restoreWorkspaceBackup()
    return () => { cancelled = true }
  }, [setEdges, setNodes, setViewport, setGenerationHistory, setSelectedNodeId, setSelectedEdgeId, setCollabStatus])

  // ── Auto-save to server ─────────────────────────────────────────
  useEffect(() => {
    if (!workspaceBackupLoaded) return

    const timeout = window.setTimeout(() => {
      const snapshot = buildWorkspaceSnapshot({
        projects,
        activeProjectId,
        nodes,
        edges,
        viewport: getViewport(),
        generationHistory: generationHistory || [],
      })

      fetch('/api/workspace/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot }),
      }).catch(() => {
        setCollabStatus?.('本地长期存储暂不可用，仍保留当前画布')
      })
    }, 450)

    return () => window.clearTimeout(timeout)
  }, [activeProjectId, edges, generationHistory, getViewport, nodes, projects, workspaceBackupLoaded, setCollabStatus])

  // ── Publish to localStorage (per-node change) ───────────────────
  const publish = useCallback((nextNodes, nextEdges) => {
    if (syncingRef.current) return
    const time = Date.now()
    const payload = { nodes: nextNodes, edges: nextEdges, viewport: getViewport(), time }
    try {
      localStorage.setItem(projectStorageKey(activeProjectId), JSON.stringify(payload))
      setProjects((items) => {
        const nextItems = items.map((p) =>
          p.id === activeProjectId ? { ...p, updatedAt: time } : p,
        )
        localStorage.setItem(workspaceIndexKey, JSON.stringify(nextItems))
        return nextItems
      })
    } catch {
      // Generated images can be large; collaboration still works through BroadcastChannel.
    }
    broadcastRef.current?.postMessage({ ...payload, projectId: activeProjectId })
  }, [activeProjectId, getViewport])

  // ── Snapshot (for undo) ─────────────────────────────────────────
  const snapshot = useCallback(() => {
    setHistory((items) => [...items, { nodes, edges }])
    setFuture([])
  }, [nodes, edges])

  // ── Undo / Redo ─────────────────────────────────────────────────
  const undo = useCallback(() => {
    const previous = history.at(-1)
    if (!previous) return
    setFuture((items) => [...items, { nodes, edges }])
    setHistory((items) => items.slice(0, -1))
    setNodes(previous.nodes)
    setEdges(previous.edges)
  }, [history, edges, nodes, setNodes, setEdges])

  const redo = useCallback(() => {
    const next = future.at(-1)
    if (!next) return
    setHistory((items) => [...items, { nodes, edges }])
    setFuture((items) => items.slice(0, -1))
    setNodes(next.nodes)
    setEdges(next.edges)
  }, [future, edges, nodes, setNodes, setEdges])

  // ── Project CRUD ────────────────────────────────────────────────
  const createNewProject = useCallback(() => {
    const project = createWorkspaceProject()
    const nextProjects = [...projects, project]
    try {
      localStorage.setItem(workspaceIndexKey, JSON.stringify(nextProjects))
      localStorage.setItem(workspaceActiveKey, project.id)
    } catch { /* continue with in-memory projects */ }
    setProjects(nextProjects)
    setActiveProjectId(project.id)
    setNodes([])
    setEdges([])
    setGenerationHistory?.([])
    setHistory([])
    setFuture([])
    setSelectedNodeId?.(null)
    setSelectedEdgeId?.(null)
    setCollabStatus?.(`已创建 ${project.name}`)
  }, [projects, setNodes, setEdges, setGenerationHistory, setSelectedNodeId, setSelectedEdgeId, setCollabStatus])

  const cloneProject = useCallback(() => {
    const name = `${activeProject.name} 副本`
    const project = createWorkspaceProject(name)
    const nextProjects = [...projects, project]
    localStorage.setItem(workspaceIndexKey, JSON.stringify(nextProjects))
    localStorage.setItem(workspaceActiveKey, project.id)

    const record = createProjectRecord(nodes, edges, getViewport())
    localStorage.setItem(projectStorageKey(project.id), JSON.stringify(record))
    localStorage.setItem(projectHistoryKey(project.id), JSON.stringify(generationHistory || []))

    setProjects(nextProjects)
    setActiveProjectId(project.id)
    setCollabStatus?.(`已克隆为 ${name}`)
  }, [activeProject, nodes, edges, getViewport, generationHistory, projects, setCollabStatus])

  const duplicateProject = useCallback(() => cloneProject(), [cloneProject])

  const deleteProject = useCallback(() => {
    if (projects.length <= 1) {
      const shouldClear = window.confirm('当前只有一个项目，是否清空这个项目的画布和历史记录？')
      if (!shouldClear) return
      const emptyPayload = { nodes: [], edges: [], viewport: { x: 360, y: 160, zoom: 0.92 }, time: Date.now() }
      localStorage.setItem(projectStorageKey(activeProjectId), JSON.stringify(emptyPayload))
      localStorage.setItem(projectHistoryKey(activeProjectId), JSON.stringify([]))
      setNodes([])
      setEdges([])
      setViewport(emptyPayload.viewport)
      setGenerationHistory?.([])
      setSelectedNodeId?.(null)
      setSelectedEdgeId?.(null)
      setCollabStatus?.('当前项目已清空')
      return
    }

    const projectName = activeProject?.name || '当前项目'
    if (!window.confirm(`确定删除"${projectName}"吗？该项目的画布和历史记录都会删除。`)) return

    const nextProjects = projects.filter((p) => p.id !== activeProjectId)
    const nextActiveProject = nextProjects[0]
    localStorage.removeItem(projectStorageKey(activeProjectId))
    localStorage.removeItem(projectHistoryKey(activeProjectId))
    localStorage.setItem(workspaceIndexKey, JSON.stringify(nextProjects))
    localStorage.setItem(workspaceActiveKey, nextActiveProject.id)
    setProjects(nextProjects)
    setActiveProjectId(nextActiveProject.id)
    setSelectedNodeId?.(null)
    setSelectedEdgeId?.(null)
    setCollabStatus?.(`已删除 ${projectName}`)
  }, [activeProject, activeProjectId, projects, setNodes, setEdges, setViewport, setGenerationHistory, setSelectedNodeId, setSelectedEdgeId, setCollabStatus])

  const switchProject = useCallback((projectId) => {
    if (projectId === activeProjectId) return
    // Save current project state first
    const currentRecord = createProjectRecord(nodes, edges, getViewport())
    localStorage.setItem(projectStorageKey(activeProjectId), JSON.stringify(currentRecord))
    localStorage.setItem(projectHistoryKey(activeProjectId), JSON.stringify(generationHistory || []))

    // Load target project
    const saved = readLocalStorageJson(projectStorageKey(projectId), createProjectRecord())
    const savedHistory = readLocalStorageJson(projectHistoryKey(projectId), [])
    localStorage.setItem(workspaceActiveKey, projectId)

    syncingRef.current = true
    setActiveProjectId(projectId)
    setNodes(Array.isArray(saved.nodes) ? saved.nodes : [])
    setEdges(Array.isArray(saved.edges) ? saved.edges : [])
    setGenerationHistory?.(savedHistory)
    if (saved.viewport) {
      window.requestAnimationFrame(() => setViewport(saved.viewport, { duration: 0 }))
    }
    setHistory([])
    setFuture([])
    setSelectedNodeId?.(null)
    setSelectedEdgeId?.(null)
    window.setTimeout(() => { syncingRef.current = false }, 120)
  }, [activeProjectId, nodes, edges, getViewport, generationHistory, setNodes, setEdges, setViewport, setGenerationHistory, setSelectedNodeId, setSelectedEdgeId])

  // ── Export / Import ─────────────────────────────────────────────
  const exportWorkflow = useCallback(() => {
    const payload = JSON.stringify(
      { app: 'TapFlow Canvas Prototype', project: activeProject, nodes, edges, viewport: getViewport() },
      null,
      2,
    )
    const blob = new Blob([payload], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${sanitizeFileName(activeProject?.name || 'tapflow-project')}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  }, [activeProject, nodes, edges, getViewport])

  const importWorkflow = useCallback(async (file) => {
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const importedNodes = Array.isArray(parsed.nodes) ? parsed.nodes.map((node) => ({
        ...node,
        id: id(),
        selected: false,
        data: { ...node.data, loading: false, error: '' },
      })) : []
      const importedEdges = Array.isArray(parsed.edges)
        ? parsed.edges.map((edge) => ({
            ...edge,
            id: id(),
            source: importedNodes.find((n) => n.id === edge.source)?.id || edge.source,
            target: importedNodes.find((n) => n.id === edge.target)?.id || edge.target,
          })).filter((e) => e.source && e.target)
        : []

      snapshot()
      setNodes((prev) => [...prev, ...importedNodes])
      setEdges((prev) => [...prev, ...importedEdges])
      setCollabStatus?.('已导入工作流')
    } catch (error) {
      setCollabStatus?.(`导入失败: ${error.message}`)
    }
  }, [setNodes, setEdges, snapshot, setCollabStatus])

  const exportDiagnosticBundle = useCallback(async () => {
    try {
      const [settingsResponse, backupsResponse] = await Promise.all([
        fetch('/api/settings').catch(() => null),
        fetch('/api/workspace/backups').catch(() => null),
      ])
      const settingsData = settingsResponse?.ok ? await settingsResponse.json() : null
      const backupsData = backupsResponse?.ok ? await backupsResponse.json() : null
      const nodeErrors = nodes
        .filter((node) => node.data?.error)
        .map((node) => ({
          id: node.id,
          type: node.data.nodeType,
          name: node.data.name,
          error: node.data.error,
        }))

      const bundle = {
        app: 'TapFlow Canvas',
        exportedAt: new Date().toISOString(),
        activeProject,
        summary: {
          projectCount: projects.length,
          nodeCount: nodes.length,
          edgeCount: edges.length,
          historyCount: generationHistory?.length || 0,
          errorCount: nodeErrors.length,
        },
        settings: settingsData,
        backups: backupsData,
        nodeErrors,
        nodes: nodes.map(({ id, type, position, data }) => ({
          id, type, position,
          data: { nodeType: data.nodeType, name: data.name, model: data.model },
        })),
      }

      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `tapflow-diagnostic-${new Date().toISOString().slice(0, 10)}.json`
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      setCollabStatus?.(`诊断导出失败: ${error.message}`)
    }
  }, [activeProject, projects, nodes, edges, generationHistory, setCollabStatus])

  // ── Backups ─────────────────────────────────────────────────────
  const loadWorkspaceBackups = useCallback(async () => {
    setBackupMessage('')
    try {
      const response = await fetch('/api/workspace/backups')
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '读取备份失败')
      setWorkspaceBackups(Array.isArray(data.backups) ? data.backups : [])
    } catch (error) {
      setBackupMessage(error.message || '读取备份失败')
    }
  }, [])

  const createManualBackup = useCallback(async () => {
    setBackupMessage('正在创建备份...')
    try {
      const response = await fetch('/api/workspace/backups', { method: 'POST' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '创建备份失败')
      setWorkspaceBackups(Array.isArray(data.backups) ? data.backups : [])
      setBackupMessage('已创建手动备份')
      setCollabStatus?.('项目备份已创建')
    } catch (error) {
      setBackupMessage(error.message || '创建备份失败')
    }
  }, [setCollabStatus])

  const restoreWorkspaceBackupFile = useCallback(async (backup) => {
    if (!backup?.fileName) return
    if (!window.confirm(`确定恢复这个备份吗？\n${new Date(backup.createdAt).toLocaleString()}\n当前画布会切换到备份状态。`)) return

    setBackupMessage('正在恢复备份...')
    try {
      const response = await fetch(`/api/workspace/backups?action=restore&file=${encodeURIComponent(backup.fileName)}`, {
        method: 'POST',
      })
      const data = await response.json()
      if (!response.ok || !data.snapshot) throw new Error(data.error || '恢复备份失败')

      persistWorkspaceSnapshotLocally(data.snapshot)
      const nextProjects = data.snapshot.projects
      const nextActiveProjectId = data.snapshot.activeProjectId || nextProjects[0]?.id
      const activeRecord = data.snapshot.projectRecords?.[nextActiveProjectId] || createProjectRecord()
      const activeHistory = Array.isArray(data.snapshot.histories?.[nextActiveProjectId])
        ? data.snapshot.histories[nextActiveProjectId]
        : []

      syncingRef.current = true
      setProjects(nextProjects)
      setActiveProjectId(nextActiveProjectId)
      setNodes(normalizeRestoredNodes(activeRecord.nodes))
      setEdges(Array.isArray(activeRecord.edges) ? activeRecord.edges : [])
      setGenerationHistory?.(activeHistory)
      setSelectedNodeId?.(null)
      setSelectedEdgeId?.(null)
      if (activeRecord.viewport) {
        window.requestAnimationFrame(() => setViewport(activeRecord.viewport, { duration: 0 }))
      }
      window.setTimeout(() => { syncingRef.current = false }, 120)
      setBackupMessage('备份已恢复')
      setCollabStatus?.('已恢复项目备份')
    } catch (error) {
      setBackupMessage(error.message || '恢复备份失败')
    }
  }, [setNodes, setEdges, setViewport, setGenerationHistory, setSelectedNodeId, setSelectedEdgeId, setCollabStatus])

  const deleteWorkspaceBackupFile = useCallback(async (backup) => {
    if (!backup?.fileName) return
    if (!window.confirm('确定删除这个备份吗？')) return

    try {
      const response = await fetch(`/api/workspace/backups?file=${encodeURIComponent(backup.fileName)}`, {
        method: 'DELETE',
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '删除备份失败')
      setWorkspaceBackups(Array.isArray(data.backups) ? data.backups : [])
      setBackupMessage('备份已删除')
    } catch (error) {
      setBackupMessage(error.message || '删除备份失败')
    }
  }, [])

  return {
    // State
    projects,
    activeProjectId,
    activeProject,
    history,
    future,
    workspaceBackups,
    backupMessage,
    workspaceBackupLoaded,
    syncingRef,
    broadcastRef,

    // Actions
    setProjects,
    setActiveProjectId,
    setWorkspaceBackupLoaded,
    setCollabStatus,
    publish,
    snapshot,
    undo,
    redo,
    createNewProject,
    cloneProject,
    duplicateProject,
    deleteProject,
    switchProject,
    exportWorkflow,
    importWorkflow,
    exportDiagnosticBundle,
    loadWorkspaceBackups,
    createManualBackup,
    restoreWorkspaceBackupFile,
    deleteWorkspaceBackupFile,
    setBackupMessage,

    // Helpers
    projectStorageKey,
    projectHistoryKey,
  }
}
