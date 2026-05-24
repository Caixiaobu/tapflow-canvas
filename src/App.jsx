import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addEdge,
  Background,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  Bot,
  Camera,
  Check,
  Copy,
  Download,
  Expand,
  FileUp,
  FolderOpen,
  Focus,
  History,
  Image,
  LayoutGrid,
  Plus,
  Play,
  RefreshCw,
  Save,
  Sparkles,
  Tag,
  Trash2,
  Type,
  User,
  WandSparkles,
  X,
} from 'lucide-react'
import {
  chatModelOptions,
  commercialStructureOptions,
  creatableNodeTypes,
  defaultAppSettings,
  designLabBriefChips,
  detailSuitePageBlueprint,
  imageBranchRetryMaxAttempts,
  imageGenerationProgressCeiling,
  imageGenerationProgressFloor,
  imageQualityOptions,
  imageSizeOptions,
  imageTaskModeOptions,
  initialEdges,
  initialNodes,
  legacyGenerationHistoryKey,
  legacyStorageKey,
  maxCanvasZoom,
  minCanvasZoom,
  modelOptions,
  productDesignBenchmarkCases,
  productDesignLabDirectionOptions,
  productKnowledgeKey,
  textGenerationModel,
  typeConfig,
  workspaceActiveKey,
  workspaceHistoryPrefix,
  workspaceIndexKey,
  workspaceProjectPrefix,
} from './constants'
import {
  appWait,
  attachedPanelStyle,
  clampNumber,
  clampProgress,
  clampPromptLength,
  dataUrlToFile,
  extensionFromMimeType,
  fetchImageRouteJson,
  fetchImageRouteJsonUntilHighQualityResult,
  fetchImageRouteJsonWithHighQualityRetry,
  firstImageUrlFromResult,
  getEstimatedImageProgress,
  getImageFilesFromDataTransfer,
  highQualityBranchRetryDelayMs,
  id,
  imageUrlsFromResult,
  isAbortError,
  isHighQualityImageRetryableError,
  isImageFile,
  makeNode,
  normalizeImageBatchCount,
  normalizeImageQuality,
  normalizeImageTaskMode,
  normalizeImportedImageFile,
  overlapArea,
  readFileAsDataUrl,
  throwIfAborted,
} from './utils'
import EmptyGuide from './components/EmptyGuide'
import StitchPanel from './components/StitchPanel'
import {
  loadKnowledgeBase, saveKnowledgeCard, deleteKnowledgeCard,
  updateCardRating, recordCardUsage, generateTagsFromAnalysis,
  matchKnowledgeCards, compareCards, mergeKnowledgeCards, getIndustryBenchmarks,
} from './referenceKnowledge'
import TapEdge from './components/TapEdge'
import TapNode from './components/TapNode'
import TaskProgressBar from './components/TaskProgressBar'
import ToolRail from './components/ToolRail'
import Topbar from './components/Topbar'
import useKeyboardShortcuts from './hooks/useKeyboardShortcuts'
import './App.css'


function DesignConceptSummary({ concept }) {
  if (!concept) return null
  return (
    <div className="design-concept-summary">
      <strong>{concept.name}</strong>
      <p>{concept.meaning}</p>
      <dl>
        <div>
          <dt>双戒呼应</dt>
          <dd>{concept.coupleStructure}</dd>
        </div>
        <div>
          <dt>母题转译</dt>
          <dd>{concept.motifTranslation}</dd>
        </div>
        <div>
          <dt>材质逻辑</dt>
          <dd>{concept.materialLogic}</dd>
        </div>
        <div>
          <dt>礼赠卖点</dt>
          <dd>{concept.giftValue}</dd>
        </div>
      </dl>
    </div>
  )
}


function FlowApp() {
  const wrapperRef = useRef(null)
  const uploadInputRef = useRef(null)
  const workflowImportInputRef = useRef(null)
  const designLabInputRef = useRef(null)
  const uploadTargetRef = useRef(null)
  const previewDragRef = useRef(null)
  const pendingConnectionRef = useRef(null)
  const connectionCreatedRef = useRef(false)
  const broadcastRef = useRef(null)
  const syncingRef = useRef(false)
  const migratedImageIdsRef = useRef(new Set())
  const dragImportDepthRef = useRef(0)
  const { fitView, getViewport, setViewport, screenToFlowPosition, zoomIn, zoomOut } = useReactFlow()
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)
  const [projects, setProjects] = useState(loadWorkspaceProjects)
  const [activeProjectId, setActiveProjectId] = useState(() => {
    const savedActiveId = localStorage.getItem(workspaceActiveKey)
    const availableProjects = loadWorkspaceProjects()
    return availableProjects.some((project) => project.id === savedActiveId)
      ? savedActiveId
      : availableProjects[0]?.id || createWorkspaceProject().id
  })

  const [menu, setMenu] = useState(null)
  const [nodeMenu, setNodeMenu] = useState(null)
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState(null)
  const [editingName, setEditingName] = useState(null)
  const [editingTextNode, setEditingTextNode] = useState(null)
  const [imagePreview, setImagePreview] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const [designLabOpen, setDesignLabOpen] = useState(false)
  const [designLabItems, setDesignLabItems] = useState([])
  const [designLabBrief, setDesignLabBrief] = useState('')
  const [designLabDirection, setDesignLabDirection] = useState('symbolic_couple_pair')
  const [designLabBenchmark] = useState('meaning_blueprint')
  const [designLabReport, setDesignLabReport] = useState('')
  const [designLabTrendData, setDesignLabTrendData] = useState(null)
  const [designLabStatus, setDesignLabStatus] = useState('')
  const [designLabOutputCount, setDesignLabOutputCount] = useState(3)
  const [designLabResults, setDesignLabResults] = useState([])
  const [productKnowledgeBase, setProductKnowledgeBase] = useState(loadProductKnowledgeBase)
  const [designLabProgress, setDesignLabProgress] = useState(null)
  const [isDesignLabRunning, setIsDesignLabRunning] = useState(false)
  const [isDesignLabGenerating, setIsDesignLabGenerating] = useState(false)
  const [backupsOpen, setBackupsOpen] = useState(false)
  const [commercialStructureOpen, setCommercialStructureOpen] = useState(false)
  const [workspaceBackups, setWorkspaceBackups] = useState([])
  const [backupMessage, setBackupMessage] = useState('')
  const [settingsForm, setSettingsForm] = useState(defaultAppSettings)
  const [settingsMessage, setSettingsMessage] = useState('')
  const [isSavingSettings, setIsSavingSettings] = useState(false)
  const [generationHistory, setGenerationHistory] = useState(() => {
    try {
      const activeId = localStorage.getItem(workspaceActiveKey) || activeProjectId
      const saved = localStorage.getItem(projectHistoryKey(activeId)) || localStorage.getItem(legacyGenerationHistoryKey)
      const parsed = saved ? JSON.parse(saved) : []
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })
  const [previewZoom, setPreviewZoom] = useState(1)
  const [previewPan, setPreviewPan] = useState({ x: 0, y: 0 })
  const [isPreviewSpaceDown, setIsPreviewSpaceDown] = useState(false)
  const [isPreviewDragging, setIsPreviewDragging] = useState(false)
  const [agentOpen, setAgentOpen] = useState(false)
  const [agentInput, setAgentInput] = useState('')
  const [selectedChatModel, setSelectedChatModel] = useState(textGenerationModel)
  const [isAgentThinking, setIsAgentThinking] = useState(false)
  const [isWorkflowRunning, setIsWorkflowRunning] = useState(false)
  const [taskProgress, setTaskProgress] = useState(null)
  const [runningImageNodeIds, setRunningImageNodeIds] = useState([])
  const [reversingImageNodeIds, setReversingImageNodeIds] = useState([])
  const [optimizingImageNodeIds, setOptimizingImageNodeIds] = useState([])
  const [imagePanelStyle, setImagePanelStyle] = useState(null)
  const [draggingNodeId, setDraggingNodeId] = useState(null)
  const [isImageNodeDragging, setIsImageNodeDragging] = useState(false)
  const [runningTextNodeIds, setRunningTextNodeIds] = useState([])
  const [textPanelStyle, setTextPanelStyle] = useState(null)
  const [isTextNodeDragging, setIsTextNodeDragging] = useState(false)
  const [isImportDragging, setIsImportDragging] = useState(false)
  const [workspaceBackupLoaded, setWorkspaceBackupLoaded] = useState(false)
  const [agentLog, setAgentLog] = useState([
    { role: 'agent', text: '描述你要做的创作目标，我会自动拆成节点、连线并整理成可用工作流。' },
  ])
  const [history, setHistory] = useState([])
  const [future, setFuture] = useState([])
  const [collabStatus, setCollabStatus] = useState('本地协作已就绪')
  const [ecommerceOpen, setEcommerceOpen] = useState(false)
  const [ecommerceActiveTab, setEcommerceActiveTab] = useState('detail-suite')
  const [detailSuiteProductImage, setDetailSuiteProductImage] = useState(null)
  const [detailSuiteBrief, setDetailSuiteBrief] = useState('')
  const [detailSuiteCategory, setDetailSuiteCategory] = useState('auto')
  const [detailSuiteReferences, setDetailSuiteReferences] = useState([])
  const [detailSuiteResults, setDetailSuiteResults] = useState([])
  const [isDetailSuiteGenerating, setIsDetailSuiteGenerating] = useState(false)
  const [detailSuiteProgress, setDetailSuiteProgress] = useState({ step: 0, stepLabel: '', pageCurrent: 0, pageTotal: 0 })
  const [detailSuiteDNA, setDetailSuiteDNA] = useState(null)
  const [detailSuiteReview, setDetailSuiteReview] = useState(null)
  const [detailSuiteRefAnalysis, setDetailSuiteRefAnalysis] = useState(null)
  const [detailSuiteDesignPlan, setDetailSuiteDesignPlan] = useState(null)
  const [detailSuiteViewMode, setDetailSuiteViewMode] = useState('grid')
  const [ugcProductImage, setUgcProductImage] = useState(null)
  const [ugcPlatform, setUgcPlatform] = useState('xiaohongshu')
  const [ugcSceneStyle, setUgcSceneStyle] = useState('daily')
  const [ugcResults, setUgcResults] = useState([])
  const [isUgcGenerating, setIsUgcGenerating] = useState(false)
  const [modelSceneProductImage, setModelSceneProductImage] = useState(null)
  const [modelSceneMode, setModelSceneMode] = useState('scene')
  const [modelScenePreset, setModelScenePreset] = useState('fashion-studio')
  const [modelSceneTarget, setModelSceneTarget] = useState('')
  const [modelSceneResults, setModelSceneResults] = useState([])
  const [isModelSceneGenerating, setIsModelSceneGenerating] = useState(false)
  const [mainImageProductImage, setMainImageProductImage] = useState(null)
  const [mainImageType, setMainImageType] = useState('white-bg')
  const [mainImageResults, setMainImageResults] = useState([])
  const [isMainImageGenerating, setIsMainImageGenerating] = useState(false)
  const [sellingPointProductImage, setSellingPointProductImage] = useState(null)
  const [sellingPointsText, setSellingPointsText] = useState('')
  const [sellingPointResults, setSellingPointResults] = useState([])
  const [isSellingPointGenerating, setIsSellingPointGenerating] = useState(false)
  const [coverProductImage, setCoverProductImage] = useState(null)
  const [coverTitle, setCoverTitle] = useState('')
  const [coverPlatform, setCoverPlatform] = useState('douyin')
  const [coverResults, setCoverResults] = useState([])
  const [isCoverGenerating, setIsCoverGenerating] = useState(false)
  const [stitchOpen, setStitchOpen] = useState(false)
  const [refKnowledgeBase, setRefKnowledgeBase] = useState(loadKnowledgeBase)
  const [refCompareOpen, setRefCompareOpen] = useState(false)
  const [refBenchmarkOpen, setRefBenchmarkOpen] = useState(false)
  const [refCompareSelected, setRefCompareSelected] = useState([])
  const [isFeedingKB, setIsFeedingKB] = useState(false)
  const [kbExpandedCard, setKbExpandedCard] = useState(null)
  const activeProject = projects.find((project) => project.id === activeProjectId) || projects[0] || createWorkspaceProject()
  const latestDesignLabResult = designLabResults.at(-1) || null
  const enabledProductKnowledge = productKnowledgeBase.filter((entry) => entry.enabled !== false)
  const hasDesignLabSeed = designLabItems.length > 0 || enabledProductKnowledge.length > 0
  const appendDesignLabBriefChip = (text) => {
    setDesignLabBrief((current) => {
      const value = String(current || '').trim()
      if (!value) return text
      if (value.includes(text)) return value
      return `${value}\n${text}`
    })
  }
  const designLabFlowSteps = [
    { label: '投喂样品', active: hasDesignLabSeed, done: hasDesignLabSeed },
    { label: '学习设计 DNA', active: isDesignLabRunning, done: designLabItems.some((item) => item.analysis) || enabledProductKnowledge.length > 0 },
    { label: '设计语言蓝图', active: isDesignLabRunning, done: Boolean(designLabReport.trim()) },
    { label: '生成新品', active: isDesignLabGenerating, done: designLabResults.length > 0 },
  ]

  const selectedNode = nodes.find((node) => node.id === selectedNodeId)
  const selectedImageNode =
    selectedNode && ['image', 'editor', 'upload'].includes(selectedNode.data.nodeType)
      ? selectedNode
      : null
  const selectedTextNode = selectedNode?.data.nodeType === 'text' ? selectedNode : null
  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId)
  const imagePrompt = selectedImageNode?.data.controlPrompt || ''
  const imageSize = selectedImageNode?.data.controlSize || 'auto'
  const imageQuality = selectedImageNode?.data.controlQuality || 'high'
  const safeImageQuality = normalizeImageQuality(imageQuality)
  const imageTaskMode = normalizeImageTaskMode(selectedImageNode?.data.controlTaskMode)
  const imageBatchCount = normalizeImageBatchCount(selectedImageNode?.data.controlBatchCount)
  const isImagePanelExpanded = Boolean(selectedImageNode?.data.panelExpanded)
  const textPrompt = selectedTextNode?.data.controlPrompt || ''
  const isTextPanelExpanded = Boolean(selectedTextNode?.data.panelExpanded)
  const isAnyNodeDragging = Boolean(draggingNodeId) || isImageNodeDragging || isTextNodeDragging
  const activeCanvasTasks = nodes.filter((node) => node.data.loading).length
  const isSelectedImageGenerating =
    Boolean(selectedImageNode?.data.loading) ||
    (selectedImageNode ? runningImageNodeIds.includes(selectedImageNode.id) : false)
  const isSelectedImageReversing = selectedImageNode ? reversingImageNodeIds.includes(selectedImageNode.id) : false
  const isSelectedImageOptimizing = selectedImageNode ? optimizingImageNodeIds.includes(selectedImageNode.id) : false
  const isSelectedTextGenerating =
    Boolean(selectedTextNode?.data.loading) ||
    (selectedTextNode ? runningTextNodeIds.includes(selectedTextNode.id) : false)
  const upstreamImagePrompt = useMemo(() => {
    if (!selectedImageNode) return ''

    return edges
      .filter((edge) => edge.target === selectedImageNode.id)
      .map((edge) => nodes.find((node) => node.id === edge.source))
      .filter((node) => node?.data?.nodeType === 'text')
      .map((node) => String(node.data.body || node.data.name || '').trim())
      .filter(Boolean)
      .join('\n\n')
  }, [edges, nodes, selectedImageNode])
  const upstreamReferenceImages = useMemo(() => {
    if (!selectedImageNode) return []

    return edges
      .filter((edge) => edge.target === selectedImageNode.id)
      .map((edge) => nodes.find((node) => node.id === edge.source))
      .filter((node) => ['image', 'editor', 'upload'].includes(node?.data?.nodeType))
      .map((node, index) => ({
        nodeId: node.id,
        name: node.data.name,
        description: node.data.body,
        model: node.data.model,
        imageUrl: node.data.imageUrl,
        index: index + 1,
      }))
      .filter((reference) => reference.imageUrl)
  }, [edges, nodes, selectedImageNode])
  const referenceImagePayload = useMemo(
    () =>
      upstreamReferenceImages
        .map((reference) => ({
          imageUrl: reference.imageUrl,
          name: reference.name,
        }))
        .filter((reference) => reference.imageUrl),
    [upstreamReferenceImages],
  )
  const effectiveReferenceImagePayload = useMemo(() => {
    if (referenceImagePayload.length) return referenceImagePayload
    if (!selectedImageNode?.data.imageUrl) return []

    return [
      {
        imageUrl: selectedImageNode.data.imageUrl,
        name: selectedImageNode.data.name || '\u5f53\u524d\u56fe\u7247',
        source: 'current-node',
      },
    ]
  }, [referenceImagePayload, selectedImageNode])
  const effectiveImagePrompt = [upstreamImagePrompt.trim(), imagePrompt.trim()]
    .filter(Boolean)
    .join('\n\n追加要求：')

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
          // The file snapshot remains authoritative even if browser storage is full.
        }
        const nextProjects = snapshot.projects
        const nextActiveProjectId = nextProjects.some((project) => project.id === snapshot.activeProjectId)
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
        setGenerationHistory(activeHistory)
        if (activeRecord.viewport) {
          window.requestAnimationFrame(() => setViewport(activeRecord.viewport, { duration: 0 }))
        }
        setHistory([])
        setFuture([])
        setSelectedNodeId(null)
        setSelectedEdgeId(null)
        setCollabStatus('已恢复本地长期项目')
        window.setTimeout(() => {
          syncingRef.current = false
        }, 120)
      } catch {
        // The app can still run from browser storage if the workspace file is not available yet.
      } finally {
        if (!cancelled) setWorkspaceBackupLoaded(true)
      }
    }

    restoreWorkspaceBackup()

    return () => {
      cancelled = true
    }
  }, [setEdges, setNodes, setViewport])

  useEffect(() => {
    if (!workspaceBackupLoaded) return undefined

    const timeout = window.setTimeout(() => {
      const snapshot = buildWorkspaceSnapshot({
        projects,
        activeProjectId,
        nodes,
        edges,
        viewport: getViewport(),
        generationHistory,
      })

      fetch('/api/workspace/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot }),
      }).catch(() => {
        setCollabStatus('本地长期存储暂不可用，仍保留当前画布')
      })
    }, 450)

    return () => window.clearTimeout(timeout)
  }, [activeProjectId, edges, generationHistory, getViewport, nodes, projects, workspaceBackupLoaded])

  const updateSelectedImageControl = useCallback(
    (patch) => {
      if (!selectedImageNode) return
      const nodeId = selectedImageNode.id
      setNodes((items) =>
        items.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                data: {
                  ...node.data,
                  ...patch,
                },
              }
            : node,
        ),
      )
    },
    [selectedImageNode, setNodes],
  )

  const updateImageNodeData = useCallback(
    (nodeId, patch) => {
      setNodes((items) =>
        items.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                data: {
                  ...node.data,
                  ...patch,
                },
              }
            : node,
        ),
      )
    },
    [setNodes],
  )

  const updateSelectedTextControl = useCallback(
    (patch) => {
      if (!selectedTextNode) return
      const nodeId = selectedTextNode.id
      setNodes((items) =>
        items.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                data: {
                  ...node.data,
                  ...patch,
                },
              }
            : node,
        ),
      )
    },
    [selectedTextNode, setNodes],
  )

  const nodeTypes = useMemo(() => ({ tapNode: TapNode }), [])
  const edgeTypes = useMemo(() => ({ tapEdge: TapEdge }), [])

  const updateImagePanelPosition = useCallback(() => {
    if (!selectedImageNode) {
      setImagePanelStyle(null)
      return
    }

    const panelStyle = attachedPanelStyle({
      nodeId: selectedImageNode.id,
      selector: '.image-gen-panel-attached',
      expanded: isImagePanelExpanded,
      expandedWidth: 820,
      collapsedWidth: 620,
      expandedHeight: 300,
      collapsedHeight: 202,
      topAccessoryHeight: upstreamReferenceImages.length ? 64 : 0,
    })
    if (panelStyle) setImagePanelStyle(panelStyle)
  }, [isImagePanelExpanded, selectedImageNode, upstreamReferenceImages.length])

  const updateTextPanelPosition = useCallback(() => {
    if (!selectedTextNode) {
      setTextPanelStyle(null)
      return
    }

    const panelStyle = attachedPanelStyle({
      nodeId: selectedTextNode.id,
      selector: '.text-gen-panel-attached',
      expanded: isTextPanelExpanded,
      expandedWidth: 720,
      collapsedWidth: 560,
      expandedHeight: 286,
      collapsedHeight: 196,
    })
    if (panelStyle) setTextPanelStyle(panelStyle)
  }, [isTextPanelExpanded, selectedTextNode])

  const handleCanvasWheel = useCallback(
    (event) => {
      if (!event.ctrlKey) return

      if (event.cancelable) {
        event.preventDefault()
      }
      event.stopImmediatePropagation?.()
      event.stopPropagation()

      const bounds = wrapperRef.current?.getBoundingClientRect()
      if (!bounds) return
      if (!wrapperRef.current.contains(event.target)) return

      const currentViewport = getViewport()
      const flowPoint = screenToFlowPosition({ x: event.clientX, y: event.clientY })
      const zoomFactor = event.deltaY < 0 ? 1.12 : 1 / 1.12
      const nextZoom = Math.min(maxCanvasZoom, Math.max(minCanvasZoom, currentViewport.zoom * zoomFactor))

      setViewport({
        x: event.clientX - bounds.left - flowPoint.x * nextZoom,
        y: event.clientY - bounds.top - flowPoint.y * nextZoom,
        zoom: nextZoom,
      })
      window.requestAnimationFrame(updateImagePanelPosition)
      window.requestAnimationFrame(updateTextPanelPosition)
    },
    [getViewport, screenToFlowPosition, setViewport, updateImagePanelPosition, updateTextPanelPosition],
  )

  useEffect(() => {
    document.addEventListener('wheel', handleCanvasWheel, { passive: false, capture: true })

    return () => document.removeEventListener('wheel', handleCanvasWheel, { capture: true })
  }, [handleCanvasWheel])

  const loadAppSettings = useCallback(async () => {
    try {
      const response = await fetch('/api/settings')
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '设置读取失败')
      setSettingsForm(mergeAppSettings(defaultAppSettings, data.settings || {}))
      setSettingsMessage(data.storagePath ? `设置已长期保存到：${data.storagePath}` : '')
    } catch (error) {
      setSettingsMessage(error.message || '设置读取失败')
    }
  }, [])

  useEffect(() => {
    loadAppSettings()
  }, [loadAppSettings])

  useEffect(() => {
    updateImagePanelPosition()
    if (!selectedImageNode) return undefined

    const animationFrame = window.requestAnimationFrame(updateImagePanelPosition)
    const delayedUpdate = window.setTimeout(updateImagePanelPosition, 120)
    window.addEventListener('resize', updateImagePanelPosition)

    return () => {
      window.cancelAnimationFrame(animationFrame)
      window.clearTimeout(delayedUpdate)
      window.removeEventListener('resize', updateImagePanelPosition)
    }
  }, [nodes, selectedImageNode, updateImagePanelPosition])

  useEffect(() => {
    updateTextPanelPosition()
    if (!selectedTextNode) return undefined

    const animationFrame = window.requestAnimationFrame(updateTextPanelPosition)
    const delayedUpdate = window.setTimeout(updateTextPanelPosition, 120)
    window.addEventListener('resize', updateTextPanelPosition)

    return () => {
      window.cancelAnimationFrame(animationFrame)
      window.clearTimeout(delayedUpdate)
      window.removeEventListener('resize', updateTextPanelPosition)
    }
  }, [nodes, selectedTextNode, updateTextPanelPosition])

  useEffect(() => {
    setIsImageNodeDragging(false)
    setIsTextNodeDragging(false)
  }, [selectedNodeId])

  useEffect(() => {
    const finishNodeDrag = () => {
      setDraggingNodeId(null)
      setIsImageNodeDragging(false)
      setIsTextNodeDragging(false)
      window.requestAnimationFrame(updateImagePanelPosition)
      window.requestAnimationFrame(updateTextPanelPosition)
    }

    window.addEventListener('pointerup', finishNodeDrag)
    window.addEventListener('mouseup', finishNodeDrag)
    window.addEventListener('blur', finishNodeDrag)

    return () => {
      window.removeEventListener('pointerup', finishNodeDrag)
      window.removeEventListener('mouseup', finishNodeDrag)
      window.removeEventListener('blur', finishNodeDrag)
    }
  }, [updateImagePanelPosition, updateTextPanelPosition])

  useEffect(() => {
    const nodesMissingDimensions = nodes.filter(
      (node) =>
        ['image', 'editor', 'upload'].includes(node.data.nodeType) &&
        node.data.imageUrl &&
        (!node.data.imageWidth || !node.data.imageHeight),
    )
    if (!nodesMissingDimensions.length) return

    let cancelled = false
    Promise.all(
      nodesMissingDimensions.map(async (node) => ({
        id: node.id,
        dimensions: await readImageDimensions(node.data.imageUrl),
      })),
    ).then((items) => {
      if (cancelled) return
      setNodes((currentNodes) =>
        currentNodes.map((node) => {
          const item = items.find((entry) => entry.id === node.id)
          if (!item?.dimensions.width || !item.dimensions.height) return node
          return {
            ...node,
            data: {
              ...node.data,
              imageWidth: item.dimensions.width,
              imageHeight: item.dimensions.height,
            },
          }
        }),
      )
    })

    return () => {
      cancelled = true
    }
  }, [nodes, setNodes])

  useEffect(() => {
    const candidates = nodes.filter(
      (node) =>
        ['image', 'editor', 'upload'].includes(node.data.nodeType) &&
        typeof node.data.imageUrl === 'string' &&
        node.data.imageUrl.startsWith('data:image/') &&
        !migratedImageIdsRef.current.has(node.id),
    )
    if (!candidates.length) return

    candidates.forEach(async (node) => {
      migratedImageIdsRef.current.add(node.id)
      try {
        const file = await dataUrlToFile(node.data.imageUrl, `${safeFileName(node.data.name || 'reference')}.png`)
        const form = new FormData()
        form.append('file', file)
        const response = await fetch('/api/assets/upload', {
          method: 'POST',
          body: form,
        })
        const result = await response.json()
        if (!response.ok || !result.imageUrl) {
          throw new Error(result.error || 'Upload failed')
        }

        setNodes((items) =>
          items.map((item) =>
            item.id === node.id && item.data.imageUrl === node.data.imageUrl
              ? {
                  ...item,
                  data: {
                    ...item.data,
                    imageUrl: result.imageUrl,
                  },
                }
              : item,
          ),
        )
      } catch {
        migratedImageIdsRef.current.delete(node.id)
      }
    })
  }, [nodes, setNodes])

  const snapshot = useCallback(() => {
    setHistory((items) => [...items.slice(-24), { nodes, edges }])
    setFuture([])
  }, [edges, nodes])

  const saveTextNodeEdit = useCallback(() => {
    if (!editingTextNode) return
    snapshot()
    setNodes((items) =>
      items.map((node) =>
        node.id === editingTextNode.id
          ? { ...node, data: { ...node.data, body: editingTextNode.value || node.data.body } }
          : node,
      ),
    )
    setEditingTextNode(null)
  }, [editingTextNode, setNodes, snapshot])

  const renderedNodes = useMemo(
    () => {
      return nodes.map((node) => {
        const isEditingThisTextNode = node.data.nodeType === 'text' && editingTextNode?.id === node.id
        if (!isEditingThisTextNode) return node

        return {
          ...node,
          data: {
            ...node.data,
            isTextEditing: true,
            textEditValue: editingTextNode.value,
            onTextEditChange: (value) => setEditingTextNode({ id: node.id, value }),
            onTextEditSave: saveTextNodeEdit,
            onTextEditCancel: () => setEditingTextNode(null),
          },
        }
      })
    },
    [editingTextNode, nodes, saveTextNodeEdit],
  )

  const renderedEdges = useMemo(() => {
    const loadingNodeIds = new Set(
      nodes.filter((node) => node.data.loading).map((node) => node.id),
    )

    return edges.map((edge) => {
      const active = loadingNodeIds.has(edge.target)
      return {
        ...edge,
        animated: false,
        data: {
          ...edge.data,
          active,
        },
      }
    })
  }, [edges, nodes])

  useEffect(() => {
    const repairedEdges = repairBrokenAgentWorkflowEdges(nodes, edges)
    if (!repairedEdges) return
    setEdges(repairedEdges)
  }, [edges, nodes, setEdges])

  const publish = useCallback((nextNodes, nextEdges) => {
    if (syncingRef.current) return
    const time = Date.now()
    const payload = { nodes: nextNodes, edges: nextEdges, viewport: getViewport(), time }
    try {
      localStorage.setItem(projectStorageKey(activeProjectId), JSON.stringify(payload))
      setProjects((items) => {
        const nextItems = items.map((project) =>
          project.id === activeProjectId ? { ...project, updatedAt: time } : project,
        )
        localStorage.setItem(workspaceIndexKey, JSON.stringify(nextItems))
        return nextItems
      })
    } catch {
      // Generated images can be large; collaboration still works through BroadcastChannel.
    }
    broadcastRef.current?.postMessage({ ...payload, projectId: activeProjectId })
  }, [activeProjectId, getViewport])

  const addGenerationHistory = useCallback((entry) => {
    const nextEntry = {
      id: id(),
      createdAt: Date.now(),
      ...entry,
    }
    setGenerationHistory((items) => {
      const nextItems = [nextEntry, ...items].slice(0, 80)
      try {
        localStorage.setItem(projectHistoryKey(activeProjectId), JSON.stringify(nextItems))
      } catch {
        // History can include image URLs and prompts; ignore quota failures silently.
      }
      return nextItems
    })
  }, [activeProjectId])

  const clearGenerationHistory = useCallback(() => {
    setGenerationHistory([])
    localStorage.removeItem(projectHistoryKey(activeProjectId))
  }, [activeProjectId])

  useEffect(() => {
    saveProductKnowledgeBase(productKnowledgeBase)
  }, [productKnowledgeBase])

  useEffect(() => {
    syncingRef.current = true
    localStorage.setItem(workspaceActiveKey, activeProjectId)
    const saved = localStorage.getItem(projectStorageKey(activeProjectId))
    const fallbackSaved = !saved && projects.length === 1 ? localStorage.getItem(legacyStorageKey) : null
    const historySaved = localStorage.getItem(projectHistoryKey(activeProjectId)) || localStorage.getItem(legacyGenerationHistoryKey)
    try {
      const parsed = saved || fallbackSaved ? JSON.parse(saved || fallbackSaved) : null
      setNodes(normalizeRestoredNodes(parsed?.nodes || initialNodes))
      setEdges(Array.isArray(parsed?.edges) ? parsed.edges : initialEdges)
      if (parsed?.viewport) {
        window.requestAnimationFrame(() => setViewport(parsed.viewport, { duration: 0 }))
      }
    } catch {
      setNodes(initialNodes)
      setEdges(initialEdges)
    }
    try {
      const parsedHistory = historySaved ? JSON.parse(historySaved) : []
      setGenerationHistory(Array.isArray(parsedHistory) ? parsedHistory : [])
    } catch {
      setGenerationHistory([])
    }
    setHistory([])
    setFuture([])
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    setCollabStatus(`${activeProject?.name || '项目'} 已加载`)
    window.setTimeout(() => {
      syncingRef.current = false
    }, 100)

    if ('BroadcastChannel' in window) {
      broadcastRef.current?.close()
      broadcastRef.current = new BroadcastChannel('tapflow-canvas')
      broadcastRef.current.onmessage = (event) => {
        if (event.data?.projectId !== activeProjectId) return
        syncingRef.current = true
        setNodes(event.data.nodes)
        setEdges(event.data.edges)
        setCollabStatus(`收到协作更新 ${new Date(event.data.time).toLocaleTimeString()}`)
        window.setTimeout(() => {
          syncingRef.current = false
        }, 100)
      }
    }

    return () => broadcastRef.current?.close()
  }, [activeProjectId, activeProject?.name, projects.length, setEdges, setNodes, setViewport])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      publish(nodes, edges)
    }, isAnyNodeDragging ? 650 : 220)

    return () => window.clearTimeout(timeout)
  }, [edges, isAnyNodeDragging, nodes, publish])

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (isEditableTarget(event.target)) return
        if (selectedNodeId || selectedEdgeId) {
          snapshot()
          setNodes((items) => items.filter((node) => node.id !== selectedNodeId))
          setEdges((items) =>
            items.filter(
              (edge) =>
                edge.id !== selectedEdgeId &&
                edge.source !== selectedNodeId &&
                edge.target !== selectedNodeId,
            ),
          )
          setSelectedNodeId(null)
          setSelectedEdgeId(null)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedEdgeId, selectedNodeId, setEdges, setNodes, snapshot])

  const onConnect = useCallback(
    (params) => {
      connectionCreatedRef.current = true
      snapshot()
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            type: 'tapEdge',
            animated: false,
            markerEnd: { type: MarkerType.ArrowClosed },
          },
          eds,
        ),
      )
    },
    [setEdges, snapshot],
  )

  const onConnectStart = useCallback((_, params) => {
    connectionCreatedRef.current = false
    pendingConnectionRef.current =
      params?.handleType === 'source'
        ? {
            source: params.nodeId,
            sourceHandle: params.handleId,
          }
        : null
  }, [])

  const onConnectEnd = useCallback(
    (event, connectionState) => {
      const pendingConnection = pendingConnectionRef.current
      pendingConnectionRef.current = null

      if (!pendingConnection || connectionCreatedRef.current || connectionState?.isValid) {
        connectionCreatedRef.current = false
        return
      }

      const point = getClientPoint(event)
      if (!point || !wrapperRef.current?.contains(event.target)) {
        connectionCreatedRef.current = false
        return
      }

      const bounds = wrapperRef.current.getBoundingClientRect()
      setMenu({
        x: point.x - bounds.left,
        y: point.y - bounds.top,
        flowPosition: screenToFlowPosition(point),
        connectFrom: pendingConnection,
      })
      connectionCreatedRef.current = false
    },
    [screenToFlowPosition],
  )

  const openAddMenu = useCallback((event) => {
    const bounds = wrapperRef.current.getBoundingClientRect()
    setMenu({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
      flowPosition: screenToFlowPosition({ x: event.clientX, y: event.clientY }),
    })
  }, [screenToFlowPosition])

  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return undefined
    const onDoubleClick = (event) => {
      if (event.target.closest('.react-flow__node')) return
      openAddMenu(event)
    }
    wrapper.addEventListener('dblclick', onDoubleClick, true)
    return () => wrapper.removeEventListener('dblclick', onDoubleClick, true)
  }, [openAddMenu])

  const applyImageFileToNode = useCallback(
    async (file, nodeId) => {
      if (!file || !nodeId) return false

      const imageFile = normalizeImportedImageFile(file, 'uploaded-image')
      if (!isImageFile(imageFile)) return false

      const stored = await storeImportedImageFile(imageFile)
      snapshot()
      setNodes((items) =>
        items.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                data: {
                  ...node.data,
                  body: imageFile.name,
                  imageUrl: stored.imageUrl,
                  imageWidth: stored.imageWidth,
                  imageHeight: stored.imageHeight,
                  model: node.data.nodeType === 'upload' ? 'Original Asset' : node.data.model,
                  loading: false,
                  generationProgress: null,
                  generationStatus: '',
                  generationStartedAt: null,
                  error: '',
                },
              }
            : node,
        ),
      )
      setSelectedNodeId(nodeId)
      setSelectedEdgeId(null)
      setCollabStatus('图片已导入画布')
      return true
    },
    [setNodes, snapshot],
  )

  const createImageNodeFromFile = useCallback(
    async (file, flowPosition, index = 0) => {
      const imageFile = normalizeImportedImageFile(file, `canvas-image-${index + 1}`)
      if (!isImageFile(imageFile)) return null

      const stored = await storeImportedImageFile(imageFile)
      const position = {
        x: flowPosition.x + index * 34,
        y: flowPosition.y + index * 34,
      }
      const newNode = makeNode('image', position, '图片节点', {
        body: imageFile.name,
        model: 'Original Asset',
        imageUrl: stored.imageUrl,
        imageWidth: stored.imageWidth,
        imageHeight: stored.imageHeight,
        controlPrompt: '',
      })

      snapshot()
      setNodes((items) => [...items, newNode])
      setSelectedNodeId(newNode.id)
      setSelectedEdgeId(null)
      setCollabStatus('图片已添加到画布')
      return newNode
    },
    [setNodes, snapshot],
  )

  const importImageFilesToCanvas = useCallback(
    async (files, options = {}) => {
      const imageFiles = files.filter(isImageFile)
      if (!imageFiles.length) return

      const targetNode = options.targetNodeId
        ? nodes.find((node) => node.id === options.targetNodeId)
        : null
      const canReplaceTarget = targetNode && ['image', 'editor', 'upload'].includes(targetNode.data.nodeType)

      if (canReplaceTarget && imageFiles.length === 1) {
        await applyImageFileToNode(imageFiles[0], targetNode.id)
        return
      }

      const basePosition =
        options.flowPosition ||
        screenToFlowPosition({
          x: window.innerWidth / 2,
          y: window.innerHeight / 2,
        })

      for (let index = 0; index < imageFiles.length; index += 1) {
        await createImageNodeFromFile(imageFiles[index], basePosition, index)
      }
    },
    [applyImageFileToNode, createImageNodeFromFile, nodes, screenToFlowPosition],
  )

  const uploadImageToNode = async (file) => {
    const nodeId = uploadTargetRef.current
    if (!file || !nodeId) return
    await applyImageFileToNode(file, nodeId)
    uploadTargetRef.current = null
  }

  useEffect(() => {
    const onUploadRequest = (event) => {
      uploadTargetRef.current = event.detail?.nodeId || null
      uploadInputRef.current?.click()
    }

    window.addEventListener('tapflow-upload-image', onUploadRequest)
    return () => window.removeEventListener('tapflow-upload-image', onUploadRequest)
  }, [])

  useEffect(() => {
    const onPaste = (event) => {
      if (isEditableTarget(event.target)) return

      const imageFiles = getImageFilesFromClipboard(event.clipboardData)
      if (!imageFiles.length) return

      event.preventDefault()
      const targetNodeId = selectedImageNode?.id || ''
      importImageFilesToCanvas(imageFiles, { targetNodeId })
    }

    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [importImageFilesToCanvas, selectedImageNode?.id])

  const handleCanvasDragEnter = useCallback((event) => {
    if (!hasImageDataTransfer(event.dataTransfer)) return

    event.preventDefault()
    dragImportDepthRef.current += 1
    setIsImportDragging(true)
  }, [])

  const handleCanvasDragOver = useCallback((event) => {
    if (!hasImageDataTransfer(event.dataTransfer)) return

    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setIsImportDragging(true)
  }, [])

  const handleCanvasDragLeave = useCallback((event) => {
    if (!hasImageDataTransfer(event.dataTransfer)) return

    event.preventDefault()
    dragImportDepthRef.current = Math.max(0, dragImportDepthRef.current - 1)
    if (dragImportDepthRef.current === 0) {
      setIsImportDragging(false)
    }
  }, [])

  const handleCanvasDrop = useCallback(
    (event) => {
      const imageFiles = getImageFilesFromDataTransfer(event.dataTransfer)
      if (!imageFiles.length) return

      event.preventDefault()
      dragImportDepthRef.current = 0
      setIsImportDragging(false)

      const targetNodeId = getReactFlowNodeIdFromTarget(event.target)
      importImageFilesToCanvas(imageFiles, {
        targetNodeId,
        flowPosition: screenToFlowPosition({ x: event.clientX, y: event.clientY }),
      })
    },
    [importImageFilesToCanvas, screenToFlowPosition],
  )

  const closeFloating = () => {
    setMenu(null)
    setNodeMenu(null)
  }

  const addNodeAt = (type) => {
    if (!menu) return
    snapshot()
    const newNode = makeNode(type, menu.flowPosition)
    setNodes((items) => [...items, newNode])
    if (menu.connectFrom?.source) {
      setEdges((items) =>
        addEdge(
          {
            id: id(),
            source: menu.connectFrom.source,
            sourceHandle: menu.connectFrom.sourceHandle,
            target: newNode.id,
            type: 'tapEdge',
            animated: false,
            markerEnd: { type: MarkerType.ArrowClosed },
          },
          items,
        ),
      )
    }
    setSelectedNodeId(newNode.id)
    setMenu(null)
  }

  const addNodeFromEmptyGuide = (type, offset = { x: 0, y: 0 }) => {
    if (!wrapperRef.current || !creatableNodeTypes.includes(type)) return
    const bounds = wrapperRef.current.getBoundingClientRect()
    const flowPosition = screenToFlowPosition({
      x: bounds.left + bounds.width / 2 + offset.x,
      y: bounds.top + bounds.height / 2 + offset.y,
    })
    snapshot()
    const newNode = makeNode(type, flowPosition)
    setNodes((items) => [...items, newNode])
    setSelectedNodeId(newNode.id)
  }

  const addStarterTemplate = (templateKeywords = '') => {
    if (!wrapperRef.current) return
    const bounds = wrapperRef.current.getBoundingClientRect()
    const center = screenToFlowPosition({
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
    })
    snapshot()

    if (templateKeywords) {
      // Quick-start template: creates a complete workflow with product upload + text prompt + image generation
      const uploadNode = makeNode('upload', { x: center.x - 380, y: center.y - 120 }, '上传产品图', {
        body: '拖入或点击上传您的产品图片',
      })
      const textNode = makeNode('text', { x: center.x - 100, y: center.y - 120 }, '提示词', {
        body: templateKeywords,
        model: textGenerationModel,
      })
      const imageNode = makeNode('image', { x: center.x + 200, y: center.y - 120 }, '图片生成', {
        body: '根据左侧提示词和产品参考图生成图片。',
        model: 'gpt-image-2',
      })
      setNodes((items) => [...items, uploadNode, textNode, imageNode])
      setEdges((items) => {
        let next = items
        next = addEdge(
          {
            id: id(), source: uploadNode.id, target: imageNode.id,
            type: 'tapEdge', animated: false,
            markerEnd: { type: MarkerType.ArrowClosed },
          },
          next,
        )
        next = addEdge(
          {
            id: id(), source: textNode.id, target: imageNode.id,
            type: 'tapEdge', animated: false,
            markerEnd: { type: MarkerType.ArrowClosed },
          },
          next,
        )
        return next
      })
      setSelectedNodeId(imageNode.id)
      setCollabStatus('已从模板创建，上传产品图后即可运行')
      return
    }

    // Default simple template
    const textNode = makeNode('text', { x: center.x - 260, y: center.y - 90 }, '创意提示词', {
      body: '写下画面描述、产品卖点或视觉方向。',
    })
    const imageNode = makeNode('image', { x: center.x + 110, y: center.y - 120 }, '图片生成', {
      body: '根据左侧文本生成图片。',
      model: 'gpt-image-2',
    })
    setNodes((items) => [...items, textNode, imageNode])
    setEdges((items) =>
      addEdge(
        {
          id: id(),
          source: textNode.id,
          target: imageNode.id,
          type: 'tapEdge',
          animated: false,
          markerEnd: { type: MarkerType.ArrowClosed },
        },
        items,
      ),
    )
    setSelectedNodeId(imageNode.id)
  }

  const addHistoryItemToCanvas = async (item) => {
    if (!wrapperRef.current) return
    const bounds = wrapperRef.current.getBoundingClientRect()
    const flowPosition = screenToFlowPosition({
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
    })
    snapshot()
    const node =
      item.type === 'image'
        ? makeNode('image', flowPosition, item.title || '历史图片', {
            body: item.result || item.prompt || '',
            model: item.model || 'gpt-image-2',
            imageUrl: item.imageUrl || '',
            imageWidth: item.imageWidth || null,
            imageHeight: item.imageHeight || null,
            controlPrompt: item.prompt || '',
            controlSize: item.size || 'auto',
            controlQuality: item.quality || 'high',
          })
        : makeNode('text', flowPosition, item.title || '历史文本', {
            body: item.result || item.prompt || '',
            model: item.model || textGenerationModel,
            controlPrompt: item.prompt || '',
          })
    setNodes((items) => [...items, node])
    setSelectedNodeId(node.id)
    setHistoryOpen(false)
  }

  const applyHistoryItemToSelectedNode = (item) => {
    if (!selectedNode) return
    const isImageTarget = ['image', 'editor', 'upload'].includes(selectedNode.data.nodeType)
    const isTextTarget = selectedNode.data.nodeType === 'text'
    if ((item.type === 'image' && !isImageTarget) || (item.type === 'text' && !isTextTarget)) return

    snapshot()
    setNodes((items) =>
      items.map((node) =>
        node.id === selectedNode.id
          ? {
              ...node,
              data: {
                ...node.data,
                body: item.result || item.prompt || node.data.body,
                model: item.model || node.data.model,
                controlPrompt: item.prompt || node.data.controlPrompt,
                ...(item.type === 'image'
                  ? {
                      imageUrl: item.imageUrl || node.data.imageUrl,
                      imageWidth: item.imageWidth || node.data.imageWidth,
                      imageHeight: item.imageHeight || node.data.imageHeight,
                      controlSize: item.size || node.data.controlSize,
                      controlQuality: item.quality || node.data.controlQuality,
                    }
                  : {}),
              },
            }
          : node,
      ),
    )
    setHistoryOpen(false)
  }

  const cloneNode = (nodeId, offset = 42) => {
    const node = nodes.find((item) => item.id === nodeId)
    if (!node) return
    snapshot()
    const cloned = {
      ...node,
      id: id(),
      selected: false,
      position: { x: node.position.x + offset, y: node.position.y + offset },
      data: { ...node.data, name: `${node.data.name} 副本` },
    }
    setNodes((items) => [...items, cloned])
    setNodeMenu(null)
    setSelectedNodeId(cloned.id)
  }

  const deleteNode = (nodeId) => {
    snapshot()
    setNodes((items) => items.filter((node) => node.id !== nodeId))
    setEdges((items) => items.filter((edge) => edge.source !== nodeId && edge.target !== nodeId))
    setNodeMenu(null)
    setSelectedNodeId(null)
  }

  const duplicateNode = (nodeId) => cloneNode(nodeId, 86)

  const openImagePreview = (node) => {
    if (!node?.data?.imageUrl) return
    setPreviewZoom(1)
    setPreviewPan({ x: 0, y: 0 })
    setIsPreviewSpaceDown(false)
    setIsPreviewDragging(false)
    previewDragRef.current = null
    setImagePreview({
      url: node.data.imageUrl,
      name: node.data.name || 'generated-image',
      prompt: node.data.body || '',
    })
  }

  const downloadPreviewImage = async () => {
    if (!imagePreview?.url) return

    const anchor = document.createElement('a')
    anchor.download = `${sanitizeFileName(imagePreview.name)}.png`

    if (imagePreview.url.startsWith('data:') || imagePreview.url.startsWith('/')) {
      anchor.href = imagePreview.url
    } else {
      const response = await fetch(imagePreview.url)
      const blob = await response.blob()
      anchor.href = URL.createObjectURL(blob)
      anchor.addEventListener('click', () => {
        window.setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
      })
    }

    anchor.click()
  }

  const openPreviewImageFolder = async () => {
    try {
      const response = await fetch('/api/assets/open-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: imagePreview?.url || '' }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(result.error || '打开本地图片目录失败')
      }
    } catch (error) {
      setCollabStatus(error.message || '打开本地图片目录失败')
    }
  }

  useEffect(() => {
    if (!imagePreview) return undefined

    const onKeyDown = (event) => {
      if (event.code !== 'Space' || isEditableTarget(event.target)) return
      event.preventDefault()
      setIsPreviewSpaceDown(true)
    }
    const onKeyUp = (event) => {
      if (event.code !== 'Space') return
      event.preventDefault()
      setIsPreviewSpaceDown(false)
      setIsPreviewDragging(false)
      previewDragRef.current = null
    }
    const onMouseMove = (event) => {
      const drag = previewDragRef.current
      if (!drag) return
      setPreviewPan({
        x: drag.originX + event.clientX - drag.startX,
        y: drag.originY + event.clientY - drag.startY,
      })
    }
    const onMouseUp = () => {
      setIsPreviewDragging(false)
      previewDragRef.current = null
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [imagePreview])

  const saveWorkflow = () => {
    const payload = { nodes, edges, viewport: getViewport(), savedAt: new Date().toISOString() }
    try {
      localStorage.setItem(projectStorageKey(activeProjectId), JSON.stringify(payload))
      setProjects((items) => {
        const nextItems = items.map((project) =>
          project.id === activeProjectId ? { ...project, updatedAt: Date.now() } : project,
        )
        localStorage.setItem(workspaceIndexKey, JSON.stringify(nextItems))
        return nextItems
      })
      setCollabStatus(`${activeProject?.name || '项目'} 已保存`)
    } catch {
      setCollabStatus('图片较大，画布未写入本地缓存')
    }
  }

  const loadWorkspaceBackups = async () => {
    setBackupMessage('')
    try {
      const response = await fetch('/api/workspace/backups')
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '读取备份失败')
      setWorkspaceBackups(Array.isArray(data.backups) ? data.backups : [])
    } catch (error) {
      setBackupMessage(error.message || '读取备份失败')
    }
  }

  const createManualBackup = async () => {
    setBackupMessage('正在创建备份...')
    try {
      const response = await fetch('/api/workspace/backups', { method: 'POST' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '创建备份失败')
      setWorkspaceBackups(Array.isArray(data.backups) ? data.backups : [])
      setBackupMessage('已创建手动备份')
      setCollabStatus('项目备份已创建')
    } catch (error) {
      setBackupMessage(error.message || '创建备份失败')
    }
  }

  const restoreWorkspaceBackupFile = async (backup) => {
    if (!backup?.fileName) return
    const shouldRestore = window.confirm(`确定恢复这个备份吗？\n${new Date(backup.createdAt).toLocaleString()}\n当前画布会切换到备份状态。`)
    if (!shouldRestore) return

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
      setGenerationHistory(activeHistory)
      setSelectedNodeId(null)
      setSelectedEdgeId(null)
      if (activeRecord.viewport) {
        window.requestAnimationFrame(() => setViewport(activeRecord.viewport, { duration: 0 }))
      }
      window.setTimeout(() => {
        syncingRef.current = false
      }, 120)
      setBackupMessage('备份已恢复')
      setCollabStatus('已恢复项目备份')
      setBackupsOpen(false)
    } catch (error) {
      setBackupMessage(error.message || '恢复备份失败')
    }
  }

  const deleteWorkspaceBackupFile = async (backup) => {
    if (!backup?.fileName) return
    const shouldDelete = window.confirm('确定删除这个备份吗？')
    if (!shouldDelete) return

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
  }

  const exportWorkflow = () => {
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
  }

  const exportDiagnosticBundle = async () => {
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
          historyCount: generationHistory.length,
          runningTasks: activeCanvasTasks,
          nodeErrors,
        },
        settings: settingsData?.settings || null,
        settingsStoragePath: settingsData?.storagePath || '',
        backupCount: Array.isArray(backupsData?.backups) ? backupsData.backups.length : null,
        latestBackups: Array.isArray(backupsData?.backups) ? backupsData.backups.slice(0, 5) : [],
        canvas: {
          nodes: nodes.map((node) => ({
            id: node.id,
            type: node.data?.nodeType,
            name: node.data?.name,
            model: node.data?.model,
            hasImage: Boolean(node.data?.imageUrl),
            imageUrlKind: node.data?.imageUrl?.startsWith('data:') ? 'data-url' : node.data?.imageUrl ? 'local-file' : 'none',
            imageWidth: node.data?.imageWidth || null,
            imageHeight: node.data?.imageHeight || null,
            loading: Boolean(node.data?.loading),
            error: node.data?.error || '',
          })),
          edges: edges.map((edge) => ({ id: edge.id, source: edge.source, target: edge.target })),
          viewport: getViewport(),
        },
      }

      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `tapflow-diagnostics-${new Date().toISOString().slice(0, 10)}.json`
      anchor.click()
      URL.revokeObjectURL(url)
      setCollabStatus('诊断包已导出')
    } catch (error) {
      setCollabStatus(`诊断导出失败：${error.message || '未知错误'}`)
    }
  }

  const importWorkflow = async (file) => {
    if (!file) return

    try {
      const raw = await file.text()
      const payload = JSON.parse(raw)
      const importedNodes = Array.isArray(payload.nodes) ? payload.nodes : Array.isArray(payload.projectRecords?.[payload.activeProjectId]?.nodes) ? payload.projectRecords[payload.activeProjectId].nodes : []
      const importedEdges = Array.isArray(payload.edges) ? payload.edges : Array.isArray(payload.projectRecords?.[payload.activeProjectId]?.edges) ? payload.projectRecords[payload.activeProjectId].edges : []
      const importedViewport = payload.viewport || payload.projectRecords?.[payload.activeProjectId]?.viewport || { x: 360, y: 160, zoom: 0.92 }

      if (!Array.isArray(importedNodes) || !Array.isArray(importedEdges)) {
        throw new Error('文件不是有效的 TapFlow 工作流')
      }

      const nextProject = createWorkspaceProject(`${payload.project?.name || payload.name || '导入项目'} 导入`)
      const nextProjects = [nextProject, ...projects]
      const nextRecord = {
        nodes: normalizeRestoredNodes(importedNodes).map((node) => ({ ...node, selected: false })),
        edges: importedEdges.map((edge) => ({ ...edge, selected: false })),
        viewport: importedViewport,
        time: Date.now(),
      }

      localStorage.setItem(workspaceIndexKey, JSON.stringify(nextProjects))
      localStorage.setItem(workspaceActiveKey, nextProject.id)
      localStorage.setItem(projectStorageKey(nextProject.id), JSON.stringify(nextRecord))
      localStorage.setItem(projectHistoryKey(nextProject.id), JSON.stringify([]))
      setProjects(nextProjects)
      setActiveProjectId(nextProject.id)
      setCollabStatus('工作流已导入为新项目')
    } catch (error) {
      setCollabStatus(`导入失败：${error.message || '文件无法解析'}`)
    }
  }

  const cloneProject = () => {
    snapshot()
    const clones = nodes.map((node) => ({
      ...node,
      id: id(),
      selected: false,
      position: { x: node.position.x + 460, y: node.position.y + 120 },
      data: { ...node.data, name: `${node.data.name} 克隆` },
    }))
    const idMap = new Map(nodes.map((node, index) => [node.id, clones[index].id]))
    const clonedEdges = edges.map((edge) => ({
      ...edge,
      id: id(),
      source: idMap.get(edge.source),
      target: idMap.get(edge.target),
      selected: false,
    }))
    setNodes((items) => [...items, ...clones])
    setEdges((items) => [...items, ...clonedEdges])
    setCollabStatus('项目已克隆到画布右侧')
  }

  const createNewProject = () => {
    const nextProject = createWorkspaceProject(`项目 ${projects.length + 1}`)
    const nextProjects = [nextProject, ...projects]
    localStorage.setItem(workspaceIndexKey, JSON.stringify(nextProjects))
    localStorage.setItem(workspaceActiveKey, nextProject.id)
    localStorage.setItem(projectStorageKey(nextProject.id), JSON.stringify({ nodes: [], edges: [], viewport: { x: 360, y: 160, zoom: 0.92 }, time: Date.now() }))
    localStorage.setItem(projectHistoryKey(nextProject.id), JSON.stringify([]))
    setProjects(nextProjects)
    setActiveProjectId(nextProject.id)
  }

  const duplicateProject = () => {
    const nextProject = createWorkspaceProject(`${activeProject?.name || '项目'} 副本`)
    const nextProjects = [nextProject, ...projects]
    localStorage.setItem(workspaceIndexKey, JSON.stringify(nextProjects))
    localStorage.setItem(workspaceActiveKey, nextProject.id)
    localStorage.setItem(
      projectStorageKey(nextProject.id),
      JSON.stringify({ nodes, edges, viewport: getViewport(), time: Date.now() }),
    )
    localStorage.setItem(projectHistoryKey(nextProject.id), JSON.stringify(generationHistory))
    setProjects(nextProjects)
    setActiveProjectId(nextProject.id)
  }

  const updateSettingsField = (group, field, value) => {
    setSettingsForm((current) => ({
      ...current,
      [group]: {
        ...current[group],
        [field]: value,
      },
    }))
  }

  const saveAppSettings = async (event) => {
    event.preventDefault()
    setIsSavingSettings(true)
    setSettingsMessage('')
    try {
      const response = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settingsForm),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '保存失败')
      setSettingsForm(mergeAppSettings(defaultAppSettings, data.settings || {}))
      setSettingsMessage(data.storagePath ? `已保存，长期配置文件：${data.storagePath}` : '已保存')
      setCollabStatus('模型配置已保存')
    } catch (error) {
      setSettingsMessage(error.message || '保存失败')
    } finally {
      setIsSavingSettings(false)
    }
  }

  const deleteProject = () => {
    if (projects.length <= 1) {
      const shouldClear = window.confirm('当前只有一个项目，是否清空这个项目的画布和历史记录？')
      if (!shouldClear) return
      const emptyPayload = { nodes: [], edges: [], viewport: { x: 360, y: 160, zoom: 0.92 }, time: Date.now() }
      localStorage.setItem(projectStorageKey(activeProjectId), JSON.stringify(emptyPayload))
      localStorage.setItem(projectHistoryKey(activeProjectId), JSON.stringify([]))
      setNodes([])
      setEdges([])
      setViewport(emptyPayload.viewport)
      setGenerationHistory([])
      setSelectedNodeId(null)
      setSelectedEdgeId(null)
      setCollabStatus('当前项目已清空')
      return
    }

    const projectName = activeProject?.name || '当前项目'
    const shouldDelete = window.confirm(`确定删除“${projectName}”吗？该项目的画布和历史记录都会删除。`)
    if (!shouldDelete) return

    const nextProjects = projects.filter((project) => project.id !== activeProjectId)
    const nextActiveProject = nextProjects[0]
    localStorage.removeItem(projectStorageKey(activeProjectId))
    localStorage.removeItem(projectHistoryKey(activeProjectId))
    localStorage.setItem(workspaceIndexKey, JSON.stringify(nextProjects))
    localStorage.setItem(workspaceActiveKey, nextActiveProject.id)
    setProjects(nextProjects)
    setActiveProjectId(nextActiveProject.id)
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    setCollabStatus(`已删除 ${projectName}`)
  }

  const undo = () => {
    const previous = history.at(-1)
    if (!previous) return
    setFuture((items) => [...items, { nodes, edges }])
    setHistory((items) => items.slice(0, -1))
    setNodes(previous.nodes)
    setEdges(previous.edges)
  }

  const redo = () => {
    const next = future.at(-1)
    if (!next) return
    setHistory((items) => [...items, { nodes, edges }])
    setFuture((items) => items.slice(0, -1))
    setNodes(next.nodes)
    setEdges(next.edges)
  }

  const optimizeImagePrompt = async () => {
    if (!selectedImageNode) return
    const nodeId = selectedImageNode.id
    const shortPrompt = imagePrompt.trim()
    const basePrompt = upstreamImagePrompt.trim()
    if ((!shortPrompt && !basePrompt) || optimizingImageNodeIds.includes(nodeId)) return

    updateImageNodeData(nodeId, { error: '' })
    setOptimizingImageNodeIds((items) => (items.includes(nodeId) ? items : [...items, nodeId]))

    try {
      const referenceSummary = upstreamReferenceImages.length
        ? upstreamReferenceImages
            .map((reference, index) =>
              [
                `参考图${index + 1}: ${reference.name || '图片节点'}`,
                reference.description ? `图像说明: ${String(reference.description).slice(0, 180)}` : '',
                reference.model ? `来源模型: ${reference.model}` : '',
              ]
                .filter(Boolean)
                .join('，'),
            )
            .join('\uff1b')
        : '\u65e0\u53c2\u8003\u56fe'

      const response = await fetch('/api/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: textGenerationModel,
          messages: [
            {
              role: 'system',
              content:
                [
                  '你是专业商业视觉提示词导演，负责把用户的简短描述升级成可直接用于 GPT Image2 的高质量中文提示词。',
                  '必须先理解用户真实目标，再补齐必要信息，而不是机械堆砌形容词。',
                  '输出只允许是一段最终提示词，不要解释、不要标题、不要 Markdown。',
                  '优化规则：',
                  '1. 保留用户原始意图、主体、产品、动作、场景和限制，不要擅自新增无关人物、无关产品、无关背景。',
                  '2. 根据描述判断任务类型：纯生图、目标图局部编辑、产品替换、风格迁移、构图参考、商业海报、素材延展等。',
                  '3. 自动补齐画面主体、产品身份、场景环境、构图景别、镜头视角、光影氛围、材质纹理、色彩关系、清晰度、商业质感。',
                  '4. 如果有参考图，必须把参考图当作约束：目标图保持构图/人物/姿态/背景/文字排版；产品图保持造型/材质/颜色/结构/细节，不要泛化成相似款。',
                  '5. 如果用户要求替换、佩戴、放入、保持一致，只修改指定区域，其他区域尽量不变。',
                  '6. 写清负向约束：不要重绘无关区域，不要改变主体身份，不要新增杂乱元素，不要过度美颜或卡通化。',
                  '7. 提示词要具体、可执行、适合图像模型理解，长度控制在 180-420 中文字。',
                ].join('\n'),
            },
            {
              role: 'user',
              content: [
                `上游主描述：${basePrompt || '无'}`,
                `当前追加要求：${shortPrompt || '无'}`,
                `参考图信息：${referenceSummary}`,
                `任务模式：${imageTaskModeOptions.find((option) => option.value === imageTaskMode)?.label || '智能判断'}`,
                `当前图片比例：${imageSize}`,
                `输出质量：${safeImageQuality}`,
                '请根据以上内容判断真实任务，并升级成一段专业、清晰、约束明确、可执行的最终生图/图像编辑提示词。',
              ].join('\n'),
            },
          ],
          temperature: 0.25,
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.error || '\u63d0\u793a\u8bcd\u4f18\u5316\u5931\u8d25')
      }
      const optimizedPrompt =
        result.content?.trim() ||
        buildLocalOptimizedImagePrompt({
          basePrompt,
          shortPrompt,
          referenceSummary,
        })
      if (!optimizedPrompt) {
        throw new Error('\u6a21\u578b\u6ca1\u6709\u8fd4\u56de\u53ef\u7528\u63d0\u793a\u8bcd')
      }

      updateImageNodeData(nodeId, { controlPrompt: optimizedPrompt, error: '' })
    } catch (error) {
      updateImageNodeData(nodeId, { error: error.message || '\u63d0\u793a\u8bcd\u4f18\u5316\u5931\u8d25' })
    } finally {
      setOptimizingImageNodeIds((items) => items.filter((id) => id !== nodeId))
    }
  }

  const applyImageTaskTemplate = async (structureType = 'brand_poster') => {
    if (!selectedImageNode) return
    const nodeId = selectedImageNode.id
    if (optimizingImageNodeIds.includes(nodeId)) return
    const basePrompt = [upstreamImagePrompt, imagePrompt].filter((value) => value.trim()).join('\n')
    const modeLabel = imageTaskModeOptions.find((option) => option.value === imageTaskMode)?.label || '智能判断'
    const structure = commercialStructureOptions.find((option) => option.value === structureType) || commercialStructureOptions[1]
    const referenceSummary = upstreamReferenceImages.length
      ? upstreamReferenceImages
          .map((reference, index) =>
            [
              `参考图${index + 1}: ${reference.name || '图片节点'}`,
              reference.description ? `图像说明: ${String(reference.description).slice(0, 180)}` : '',
              reference.model ? `来源模型: ${reference.model}` : '',
            ]
              .filter(Boolean)
              .join('，'),
          )
          .join('；')
      : '无参考图'

    updateImageNodeData(nodeId, { error: '' })
    setOptimizingImageNodeIds((items) => (items.includes(nodeId) ? items : [...items, nodeId]))

    try {
      const response = await fetch('/api/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: textGenerationModel,
          messages: [
            {
              role: 'system',
              content: [
                '你是商业级 AI 图像提示词总监，固定使用 gpt-5.5 的高质量推理能力为 GPT Image2 编写最终可执行提示词。',
                '你的任务不是套模板，而是根据用户原文、当前任务模式、商业用途和参考图约束，补全成一段可以直接生成商业级图片的中文提示词。',
                '输出必须是严格 JSON：{"prompt":"最终提示词"}。不要解释、不要 Markdown、不要代码块、不要额外字段。',
                '硬性规则：',
                '1. 必须保留用户原文中的真实意图、主体、产品、动作、限制和禁止项，不得改写成另一个任务。',
                '2. 根据所选商业用途补齐对应渠道需要的构图、镜头、光影、材质、背景、道具、品牌质感和画面层级。',
                '3. 如果有产品参考图，必须强调保持产品的造型、结构、材质、颜色、比例、纹理、边缘和识别细节，不要生成相似款。',
                '4. 如果有目标画面参考图，必须强调保持目标画面的构图、人物姿态、背景、光线、透视和文字排版，只修改用户要求的部分。',
                '5. 如果用户想做商业海报，应让产品成为绝对主角，并创建高级广告场景，而不是走产品替换逻辑。',
                '6. 必须包含明确负向约束：不要无关人物、无关产品、错位佩戴、结构变形、文字乱码、低清晰度、塑料质感、脏乱背景、过度重绘。',
                '7. 长度控制在 220-520 中文字，语义紧凑、指令清晰、适合图像模型执行。',
              ].join('\n'),
            },
            {
              role: 'user',
              content: [
                `用户原文：${basePrompt || '用户尚未填写，请生成一个可继续编辑的专业商业图像提示词框架，但不要虚构具体品牌或具体产品。'}`,
                `选择的商业场景：${structure.label}`,
                `商业场景说明：${structure.description}`,
                `场景专业要求：${buildCommercialStructureDirective(structureType)}`,
                `当前任务模式：${modeLabel}`,
                `参考图信息：${referenceSummary}`,
                `图片比例：${imageSizeOptions.find((option) => option.value === imageSize)?.label || imageSize}`,
                `质量：${safeImageQuality === 'high' ? '高质量' : safeImageQuality}`,
                '请基于用户原文进行专业优化补全，生成最终可直接用于生图或图生图的提示词。',
              ].join('\n'),
            },
          ],
          temperature: 0.2,
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.error || '商业提示词优化失败')
      }
      const optimizedPrompt = extractCommercialPromptText(result.content)
      if (!optimizedPrompt) {
        throw new Error('gpt-5.5 没有返回可用的商业提示词')
      }

      snapshot()
      updateSelectedImageControl({ controlPrompt: optimizedPrompt })
      setCommercialStructureOpen(false)
    } catch (error) {
      updateImageNodeData(nodeId, { error: error.message || '商业提示词优化失败' })
    } finally {
      setOptimizingImageNodeIds((items) => items.filter((id) => id !== nodeId))
    }
  }

  const reverseImagePrompt = async () => {
    if (!selectedImageNode?.data.imageUrl) return
    const nodeId = selectedImageNode.id
    if (reversingImageNodeIds.includes(nodeId)) return

    updateImageNodeData(nodeId, { error: '' })
    setReversingImageNodeIds((items) => (items.includes(nodeId) ? items : [...items, nodeId]))

    try {
      const response = await fetch('/api/images/reverse-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageUrl: selectedImageNode.data.imageUrl,
          model: textGenerationModel,
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.error || '提示词反推失败')
      }
      const reversedPrompt = result.prompt?.trim()
      if (!reversedPrompt || !isUsableReversePromptText(reversedPrompt)) {
        throw new Error('模型没有返回真实可用的反推提示词，请重试')
      }

      snapshot()
      updateImageNodeData(nodeId, { controlPrompt: reversedPrompt, body: reversedPrompt, error: '' })
    } catch (error) {
      updateImageNodeData(nodeId, { error: error.message || '提示词反推失败' })
    } finally {
      setReversingImageNodeIds((items) => items.filter((id) => id !== nodeId))
    }
  }

  const importDesignLabFiles = async (files) => {
    const imageFiles = Array.from(files || []).filter(isImageFile)
    if (!imageFiles.length) return

    setDesignLabStatus('正在导入产品图片...')
    const importedItems = []
    for (const file of imageFiles) {
      try {
        const stored = await storeImportedImageFile(file)
        importedItems.push({
          id: id(),
          name: file.name || '产品图片',
          imageUrl: stored.imageUrl,
          imageWidth: stored.imageWidth,
          imageHeight: stored.imageHeight,
          status: '待学习',
          analysis: '',
          error: '',
        })
      } catch (error) {
        importedItems.push({
          id: id(),
          name: file.name || '产品图片',
          imageUrl: '',
          imageWidth: null,
          imageHeight: null,
          status: '导入失败',
          analysis: '',
          error: error.message || '图片导入失败',
        })
      }
    }

    setDesignLabItems((items) => [...items, ...importedItems])
    setDesignLabStatus(`已导入 ${importedItems.filter((item) => item.imageUrl).length} 张产品图，可开始学习产品 DNA`)
  }

  const runProductDesignLabAnalysis = async ({ allowWhileGenerating = false, resetReport = true } = {}) => {
    const usableItems = designLabItems.filter((item) => item.imageUrl)
    const activeKnowledge = productKnowledgeBase.filter((entry) => entry.enabled !== false)
    if ((!usableItems.length && !activeKnowledge.length) || isDesignLabRunning || (!allowWhileGenerating && isDesignLabGenerating)) {
      setDesignLabStatus('请先上传至少一张产品图，或启用产品知识库里的设计 DNA')
      return ''
    }

    setIsDesignLabRunning(true)
    setDesignLabStatus('正在学习产品设计 DNA，并准备生成设计语言蓝图...')
    if (resetReport) setDesignLabReport('')
    if (resetReport) setDesignLabTrendData(null)

    try {
      const learnedItems = usableItems.filter((item) => item.analysis?.trim())
      const pendingItems = usableItems.filter((item) => !item.analysis?.trim())
      const analysisResults = learnedItems.map((item) => ({
        ...item,
        analysis: item.analysis.trim(),
      }))

      if (learnedItems.length) {
        setDesignLabStatus(
          pendingItems.length
            ? `已复用 ${learnedItems.length} 张产品 DNA，正在补学 ${pendingItems.length} 张新素材...`
            : '正在复用已学习的产品 DNA，生成设计策略...',
        )
      }

      setDesignLabItems((items) =>
        items.map((item) => {
          if (!item.imageUrl) return item
          if (item.analysis?.trim()) return { ...item, status: '已学习', error: '' }
          return { ...item, status: '学习中', error: '' }
        }),
      )
      for (const item of pendingItems) {
        try {
          const result = await fetchDesignLabJson('/api/images/reverse-prompt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageUrl: item.imageUrl,
              model: textGenerationModel,
            }),
          })
          const analysis = [result.positivePrompt, result.negativePrompt]
            .filter(Boolean)
            .join('\n负向约束：')
            .trim()
          if (!analysis) throw new Error('模型没有返回可用的产品 DNA 拆解')
          analysisResults.push({ ...item, analysis })
          setDesignLabItems((items) =>
            items.map((current) => (current.id === item.id ? { ...current, status: '已学习', analysis, error: '' } : current)),
          )
        } catch (error) {
          const message = error.message || '产品图学习失败'
          analysisResults.push({ ...item, analysis: '', error: message })
          setDesignLabItems((items) =>
            items.map((current) => (current.id === item.id ? { ...current, status: '学习失败', error: message } : current)),
          )
        }
      }

      const successfulAnalyses = analysisResults.filter((item) => item.analysis)
      const learnedKnowledgeEntries = successfulAnalyses.map((item) =>
        buildProductKnowledgeEntry({
          item,
          brief: designLabBrief,
          direction: productDesignLabDirectionOptions.find((option) => option.value === designLabDirection)?.label || '全新产品概念',
        }),
      )
      const mergedKnowledge = mergeProductKnowledgeBase(productKnowledgeBase, learnedKnowledgeEntries)
      const activeDesignKnowledge = selectRelevantProductKnowledge({
        entries: mergedKnowledge.filter((entry) => entry.enabled !== false),
        brief: designLabBrief,
        analyses: successfulAnalyses,
        limit: 8,
      })
      if (!successfulAnalyses.length && !activeDesignKnowledge.length) {
        throw new Error('没有可用的产品设计 DNA，请先上传产品图完成学习，或启用知识库条目')
      }
      if (learnedKnowledgeEntries.length) {
        setProductKnowledgeBase(mergedKnowledge)
      }

      const trendData = buildDesignLabSemanticSignals({
        brief: designLabBrief,
        direction: designLabDirection,
        analyses: successfulAnalyses,
        knowledgeEntries: activeDesignKnowledge,
      })
      setDesignLabTrendData(trendData)

      setDesignLabStatus('正在用 gpt-5.5 生成可执行的产品设计语言蓝图...')
      const report = await requestDesignLabStrategyReport({
        brief: designLabBrief,
        direction: designLabDirection,
        benchmark: designLabBenchmark,
        analyses: successfulAnalyses,
        knowledgeEntries: activeDesignKnowledge,
        trendData,
      })

      setDesignLabReport(report)
      setDesignLabStatus('产品 DNA、设计寓意、结构语言与生成蓝图已完成')
      return report
    } catch (error) {
      setDesignLabStatus(formatDesignLabError(error, '产品设计实验室分析失败'))
      throw error
    } finally {
      setIsDesignLabRunning(false)
    }
  }

  const analyzeProductDesignLab = async () => {
    await runProductDesignLabAnalysis()
  }

  const generateDesignLabOutputs = async () => {
    const usableItems = designLabItems.filter((item) => item.imageUrl)
    const activeKnowledge = selectRelevantProductKnowledge({
      entries: productKnowledgeBase.filter((entry) => entry.enabled !== false),
      brief: designLabBrief,
      analyses: usableItems,
      limit: 8,
    })
    if ((!usableItems.length && !activeKnowledge.length) || isDesignLabGenerating || isDesignLabRunning) {
      setDesignLabStatus('请先上传至少一张产品图，或启用产品知识库里的设计 DNA')
      return
    }

    setIsDesignLabGenerating(true)
    setDesignLabResults([])
    setDesignLabProgress({ current: 0, total: designLabOutputCount, status: '准备生成成品图' })
    setDesignLabStatus('正在生成商业级设计成品图...')

    try {
      const report =
        designLabReport.trim() ||
        (await runProductDesignLabAnalysis({ allowWhileGenerating: true, resetReport: false }))
      if (!report?.trim()) throw new Error('请先生成可用的产品设计策略')

      const references = dedupeDesignLabReferences([
        ...usableItems.map((item, index) => ({
          imageUrl: item.imageUrl,
          name: `当前样品 ${index + 1}: ${item.name}`,
        })),
        ...activeKnowledge.map((entry, index) => ({
          imageUrl: entry.imageUrl,
          name: `知识库 DNA ${index + 1}: ${entry.name}`,
        })),
      ]).slice(0, 4)
      const prompt = buildDesignLabGenerationPrompt({
        brief: designLabBrief,
        direction: designLabDirection,
        benchmark: designLabBenchmark,
        report: compactDesignLabReportForGeneration(report),
        itemCount: Math.max(usableItems.length, activeKnowledge.length),
      })
      const conceptBlueprint = buildDesignLabConceptBlueprint({
        brief: designLabBrief,
        report,
        knowledgeEntries: activeKnowledge,
        trendData: designLabTrendData,
      })

      setDesignLabProgress({
        current: 0,
        total: designLabOutputCount,
        status: `准备生成第 1/${designLabOutputCount} 张`,
      })
      let successCount = 0
      const failedMessages = []
      for (let index = 0; index < designLabOutputCount; index += 1) {
        setDesignLabProgress({
          current: successCount,
          total: designLabOutputCount,
          status: `正在生成第 ${index + 1}/${designLabOutputCount} 张`,
        })
        const parallelPrompt = clampPromptLength(
          [
            prompt,
            '',
            formatConceptBlueprintForPrompt(conceptBlueprint),
            '',
            `这是高质量批量生成的第 ${index + 1}/${designLabOutputCount} 张新品方案。`,
            '所有方案必须保持同一核心寓意、情侣关系结构和设计语言，但在戒臂比例、材质组合、细节语言、产品卖点或系列化表达上做可区分的高质量差异化。不要把它们画成同一张图的重复拷贝。',
          ].join('\n'),
          6500,
        )

        try {
          const result = await fetchDesignLabJson('/api/images/route', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: parallelPrompt,
              referenceImages: references,
              size: 'auto',
              quality: 'high',
              taskMode: 'product_concept',
              n: 1,
            }),
          })
          const imageUrl = firstImageUrlFromResult(result)
          if (!imageUrl) throw new Error('上游没有返回可用图片')

          const dimensions = await readImageDimensions(imageUrl)
          const nextResult = {
            id: id(),
            title: `设计成品 ${index + 1}`,
            prompt: parallelPrompt,
            revisedPrompt: result.revisedPrompt || parallelPrompt,
            imageUrl,
            imageWidth: dimensions.width,
            imageHeight: dimensions.height,
            conceptBlueprint,
          }
          setDesignLabResults((items) => [...items, nextResult])
          addGenerationHistory({
            type: 'image',
            title: nextResult.title,
            prompt: parallelPrompt,
            result: nextResult.revisedPrompt,
            imageUrl: nextResult.imageUrl,
            imageWidth: dimensions.width,
            imageHeight: dimensions.height,
            model: 'gpt-image-2',
            size: 'auto',
            quality: 'high',
            taskMode: 'product_concept',
          })
          successCount += 1
          setDesignLabProgress({
            current: successCount,
            total: designLabOutputCount,
            status: `已完成 ${successCount}/${designLabOutputCount} 张`,
          })
        } catch (error) {
          failedMessages.push(error.message || '图片生成失败')
        }
      }

      if (!successCount) {
        throw new Error(`高质量批量生成 ${designLabOutputCount} 张失败：${failedMessages[0] || '没有成功返回图片'}`)
      }

      setDesignLabStatus(
        successCount === designLabOutputCount
          ? `已完成 ${successCount} 张商业级设计成品图`
          : `已完成 ${successCount}/${designLabOutputCount} 张；${failedMessages.length} 张失败，未降低质量或切换弱模型。`,
      )
    } catch (error) {
      setDesignLabStatus(formatDesignLabError(error, '设计实验室生成失败'))
    } finally {
      setIsDesignLabGenerating(false)
      window.setTimeout(() => setDesignLabProgress(null), 1200)
    }
  }

  const createDesignLabWorkflow = () => {
    const usableItems = designLabItems.filter((item) => item.imageUrl)
    const activeKnowledge = productKnowledgeBase.filter((entry) => entry.enabled !== false)
    const report = designLabReport.trim()
    if (!usableItems.length && !activeKnowledge.length && !report) {
      setDesignLabStatus('请先上传产品图并完成分析，或启用产品知识库')
      return
    }

    const bounds = wrapperRef.current?.getBoundingClientRect()
    const center = bounds
      ? screenToFlowPosition({
          x: bounds.left + bounds.width / 2,
          y: bounds.top + bounds.height / 2,
        })
      : { x: 0, y: 0 }
    const seedText = report || designLabBrief.trim() || '学习产品样品 DNA，生成有寓意、有结构语言、有商业卖点的全新产品设计提示词。'
    const reportNode = makeNode('text', { x: center.x - 440, y: center.y - 120 }, '新品设计策略', {
      body: seedText,
      model: textGenerationModel,
      controlPrompt: seedText,
    })
    const productNodes = dedupeDesignLabReferences([
      ...usableItems.map((item) => ({
        imageUrl: item.imageUrl,
        name: item.name,
        body: item.analysis || item.name,
        model: 'Original Asset',
        imageWidth: item.imageWidth,
        imageHeight: item.imageHeight,
      })),
      ...activeKnowledge.map((entry) => ({
        imageUrl: entry.imageUrl,
        name: entry.name,
        body: `${entry.summary}\n${entry.dna}`,
        model: 'Product Knowledge',
        imageWidth: null,
        imageHeight: null,
      })),
    ]).slice(0, 6).map((item, index) =>
      makeNode('upload', { x: center.x - 440, y: center.y + 90 + index * 230 }, `样品 DNA ${index + 1}`, {
        body: item.body || item.name,
        model: item.model || 'Original Asset',
        imageUrl: item.imageUrl,
        imageWidth: item.imageWidth,
        imageHeight: item.imageHeight,
      }),
    )
    const conceptNode = makeNode('image', { x: center.x + 20, y: center.y - 80 }, '新品概念设计图', {
      body: '根据样品 DNA、设计寓意、结构语言和礼赠卖点生成全新产品概念图。',
      model: 'gpt-image-2',
      controlPrompt: seedText,
      controlTaskMode: 'product_concept',
      controlQuality: 'high',
      controlSize: 'auto',
    })
    const posterNode = makeNode('image', { x: center.x + 430, y: center.y - 80 }, '商业发布渲染图', {
      body: '把新品概念转成可展示的商业级产品发布图。',
      model: 'gpt-image-2',
      controlPrompt: '基于新品概念生成商业级产品发布渲染图，展示全新产品设计、材质、结构、卖点和高级商业质感。',
      controlTaskMode: 'product_concept',
      controlQuality: 'high',
      controlSize: 'auto',
    })

    const nextNodes = [reportNode, ...productNodes, conceptNode, posterNode]
    const nextEdges = [
      { source: reportNode.id, target: conceptNode.id },
      ...productNodes.map((node) => ({ source: node.id, target: conceptNode.id })),
      { source: conceptNode.id, target: posterNode.id },
      { source: reportNode.id, target: posterNode.id },
    ].map((edge) => ({
      id: id(),
      ...edge,
      type: 'tapEdge',
      animated: false,
      markerEnd: { type: MarkerType.ArrowClosed },
    }))

    snapshot()
    setNodes((items) => [...items, ...nextNodes])
    setEdges((items) => [...items, ...nextEdges])
    setSelectedNodeId(conceptNode.id)
    setDesignLabOpen(false)
    setDesignLabStatus('已生成新品设计工作流')
    window.requestAnimationFrame(() => fitView({ padding: 0.24, duration: 560 }))
  }

  const applyImageGenerationResult = async ({ nodeId, prompt, result, imageUrl, title, size, quality }) => {
    const dimensions = await readImageDimensions(imageUrl)
    addGenerationHistory({
      type: 'image',
      title,
      prompt,
      result: result.revisedPrompt || prompt,
      imageUrl,
      imageWidth: dimensions.width,
      imageHeight: dimensions.height,
      model: 'gpt-image-2',
      size,
      quality,
      taskMode: imageTaskMode,
    })

    setNodes((items) =>
      items.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              data: {
                  ...node.data,
                  loading: false,
                  generationProgress: null,
                  generationStatus: '',
                  generationStartedAt: null,
                imageUrl,
                imageWidth: dimensions.width,
                imageHeight: dimensions.height,
                body: result.revisedPrompt || prompt,
                taskPlan: result.taskPlan || null,
                error: '',
              },
            }
          : node,
      ),
    )
  }

  const generateImageNode = async () => {
    const prompt = effectiveImagePrompt
    if (!prompt || !selectedImageNode) return
    const nodeId = selectedImageNode.id
    if (selectedImageNode.data.loading || runningImageNodeIds.includes(nodeId)) return
    const references = effectiveReferenceImagePayload
    const branchCount = imageBatchCount

    snapshot()
    updateImageNodeData(nodeId, { error: '' })
    const branchNodes = branchCount > 1 ? createImageBranchNodes(selectedImageNode, branchCount - 1) : []
    const targetIds = [nodeId, ...branchNodes.map((node) => node.id)]
    const totalTargets = targetIds.length
    const generationStartedAt = Date.now()
    const branchEdges = branchNodes.flatMap((node) =>
      edges
        .filter((edge) => edge.target === nodeId)
        .map((edge) => ({
          ...edge,
          id: id(),
          target: node.id,
          selected: false,
        })),
    )

    setRunningImageNodeIds((items) => [...new Set([...items, ...targetIds])])
    setTaskProgress({
      type: 'image-batch',
      label: totalTargets > 1 ? `高质量批量 ${totalTargets} 张` : '图片生成',
      current: 0,
      total: totalTargets,
      status: '准备生成',
      targetIds,
    })
    setNodes((items) => [
      ...items.map((node) =>
        targetIds.includes(node.id)
          ? {
              ...node,
              data: {
                ...node.data,
                body: prompt,
                model: 'gpt-image-2',
                size: imageSize,
                controlPrompt: imagePrompt,
                controlSize: imageSize,
                controlQuality: safeImageQuality,
                controlTaskMode: imageTaskMode,
                controlBatchCount: branchCount,
                loading: true,
                generationProgress: imageGenerationProgressFloor,
                generationStatus: totalTargets > 1 ? `高质量批量 ${totalTargets} 张` : '正在生成',
                generationStartedAt,
                imageUrl: node.id === nodeId ? node.data.imageUrl : '',
                taskPlan: {
                  label: '\u667a\u80fd\u5224\u65ad\u4e2d',
                  taskType: 'routing',
                  endpoint: 'auto',
                },
                error: '',
              },
            }
          : node,
      ),
      ...branchNodes.map((node) => ({
        ...node,
        data: {
          ...node.data,
          body: prompt,
          model: 'gpt-image-2',
          size: imageSize,
          controlPrompt: imagePrompt,
          controlSize: imageSize,
          controlQuality: safeImageQuality,
          controlTaskMode: imageTaskMode,
          controlBatchCount: branchCount,
          loading: true,
          generationProgress: imageGenerationProgressFloor,
          generationStatus: totalTargets > 1 ? `高质量批量 ${totalTargets} 张` : '正在生成',
          generationStartedAt,
          imageUrl: '',
          imageWidth: null,
          imageHeight: null,
          taskPlan: {
            label: '\u667a\u80fd\u5224\u65ad\u4e2d',
            taskType: 'routing',
            endpoint: 'auto',
          },
          error: '',
        },
      })),
    ])
    if (branchEdges.length) {
      setEdges((items) => [...items, ...branchEdges])
    }

    try {
      setTaskProgress({
        type: 'image-batch',
        label: totalTargets > 1 ? `高质量批量 ${totalTargets} 张` : '图片生成',
        current: 0,
        total: totalTargets,
        status: totalTargets > 1 ? `准备生成第 1/${totalTargets} 张` : '正在生成',
        targetIds,
      })

      let settledCount = 0
      let completedCount = 0
      const runTargetGeneration = async (targetId, index) => {
        setTaskProgress({
          type: 'image-batch',
          label: totalTargets > 1 ? `高质量批量 ${totalTargets} 张` : '图片生成',
          current: settledCount,
          total: totalTargets,
          status: totalTargets > 1 ? `并发生成第 ${index + 1}/${totalTargets} 张` : '正在生成',
          targetIds,
        })
        const branchStartedAt = Date.now()
        setNodes((items) =>
          items.map((node) =>
            node.id === targetId
              ? {
                  ...node,
                  data: {
                    ...node.data,
                    loading: true,
                    generationProgress: imageGenerationProgressFloor,
                    generationStatus: totalTargets > 1 ? `并发任务 ${index + 1}/${totalTargets}` : '正在生成',
                    generationStartedAt: branchStartedAt,
                    error: '',
                  },
                }
            : node,
          ),
        )

        try {
          const result = await fetchImageRouteJsonUntilHighQualityResult(
            {
              prompt: totalTargets > 1 ? buildHighQualityBatchPrompt(prompt, index, totalTargets) : prompt,
              referenceImages: references,
              size: imageSize,
              quality: safeImageQuality,
              taskMode: imageTaskMode,
              n: 1,
            },
            {
              onRetry: (attempt) => {
                setNodes((items) =>
                  items.map((node) =>
                    node.id === targetId
                      ? {
                          ...node,
                          data: {
                            ...node.data,
                            loading: true,
                            generationProgress: imageGenerationProgressFloor,
                            generationStatus:
                              totalTargets > 1
                                ? `并发任务 ${index + 1}/${totalTargets} · 重试 ${attempt}`
                                : `高质量重试 ${attempt}`,
                            generationStartedAt: branchStartedAt,
                            error: '',
                          },
                        }
                      : node,
                  ),
                )
              },
            },
          )
          const imageUrl = firstImageUrlFromResult(result)
          if (!imageUrl) throw new Error('上游没有返回可用图片')

          await applyImageGenerationResult({
            nodeId: targetId,
            title: totalTargets > 1 ? `${selectedImageNode.data.name || '图片生成'} ${index + 1}` : selectedImageNode.data.name || '图片生成',
            prompt,
            result: {
              ...result,
              revisedPrompt: result.revisedPrompt,
            },
            imageUrl,
            size: imageSize,
            quality: safeImageQuality,
          })
          completedCount += 1
          return { ok: true, targetId, index }
        } catch (error) {
          const itemMessage = error.message || '图片生成失败'
          setNodes((items) =>
            items.map((node) =>
              node.id === targetId
                ? {
                    ...node,
                    data: {
                      ...node.data,
                      loading: false,
                      generationProgress: null,
                      generationStatus: '',
                      generationStartedAt: null,
                      error: totalTargets > 1 ? normalizeBatchImageFailure(itemMessage, totalTargets) : itemMessage,
                    },
                  }
                : node,
            ),
          )
          return { ok: false, targetId, index, error: itemMessage }
        } finally {
          settledCount += 1
          setTaskProgress({
            type: 'image-batch',
            label: totalTargets > 1 ? `高质量批量 ${totalTargets} 张` : '图片生成',
            current: settledCount,
            total: totalTargets,
            status: totalTargets > 1 ? `已返回 ${settledCount}/${totalTargets} 张` : '已完成',
            targetIds,
          })
        }
      }

      const results = await Promise.all(targetIds.map((targetId, index) => runTargetGeneration(targetId, index)))
      const failedMessages = results.filter((result) => !result.ok).map((result) => result.error).filter(Boolean)

      if (!completedCount && failedMessages.length) {
        setTaskProgress({
          type: 'image-batch',
          label: totalTargets > 1 ? `高质量批量 ${totalTargets} 张` : '图片生成',
          current: 0,
          total: totalTargets,
          status: '全部失败',
          targetIds,
        })
        return
      }

      setTaskProgress({
        type: 'image-batch',
        label: totalTargets > 1 ? `高质量批量 ${totalTargets} 张` : '图片生成',
        current: completedCount,
        total: totalTargets,
        status: totalTargets > 1 ? `已完成 ${completedCount}/${totalTargets} 张` : '已完成',
        targetIds,
      })
    } catch (error) {
      const message = error.message || '\u56fe\u7247\u751f\u6210\u5931\u8d25'
      setNodes((items) =>
        items.map((node) =>
          targetIds.includes(node.id)
            ? {
                ...node,
                data: {
                  ...node.data,
                  loading: false,
                  generationProgress: null,
                  generationStatus: '',
                  generationStartedAt: null,
                  error: totalTargets > 1 ? normalizeBatchImageFailure(message, totalTargets) : message,
                },
              }
            : node,
        ),
      )
    } finally {
      setRunningImageNodeIds((items) => items.filter((id) => !targetIds.includes(id)))
      window.setTimeout(() => {
        setTaskProgress((progress) => (progress?.targetIds === targetIds ? null : progress))
      }, 900)
    }
  }

  const runWorkflowOnce = async () => {
    if (isWorkflowRunning) return
    const executableIds = getWorkflowExecutableOrder(nodes, edges)
    if (!executableIds.length) {
      setAgentOpen(true)
      setAgentLog((items) => [...items, { role: 'agent', text: '当前画布没有可执行的图片/编辑节点。请先让 Agent 创建工作流。' }])
      return
    }

    const missingUploads = getMissingRequiredUploadNodes(nodes, edges)
    if (missingUploads.length) {
      setAgentOpen(true)
      setSelectedNodeId(missingUploads[0].id)
      setAgentLog((items) => [
        ...items,
        {
          role: 'agent',
          text: `请先上传必需素材：${missingUploads.map((node) => node.data.name).join('、')}。上传后再点“一键执行工作流”。`,
        },
      ])
      return
    }

    snapshot()
    setAgentOpen(true)
    setIsWorkflowRunning(true)
    setTaskProgress({
      type: 'workflow',
      label: '一键执行工作流',
      current: 0,
      total: executableIds.length,
      status: '准备执行',
      targetIds: executableIds,
    })
    setAgentLog((items) => [
      ...items,
      { role: 'agent', text: `开始一键执行工作流：按连线顺序处理 ${executableIds.length} 个高质量图像节点。` },
    ])

    let workingNodes = nodes
    let completed = 0
    let activeNodeId = null

    try {
      for (const nodeId of executableIds) {
        const node = workingNodes.find((item) => item.id === nodeId)
        if (!node || !['image', 'editor'].includes(node.data.nodeType)) continue
        if (node.data.imageUrl && !node.data.error) continue

        const payload = buildWorkflowGenerationPayload(nodeId, workingNodes, edges)
        if (payload.blockedBy.length) {
          setSelectedNodeId(payload.blockedBy[0].id)
          throw new Error(`节点“${node.data.name}”等待上游结果：${payload.blockedBy.map((item) => item.data.name).join('、')}`)
        }
        if (!payload.prompt.trim()) continue

        activeNodeId = nodeId
        const nodeGenerationStartedAt = Date.now()
        setTaskProgress({
          type: 'workflow',
          label: '一键执行工作流',
          current: completed,
          total: executableIds.length,
          status: `正在执行：${node.data.name || '图片节点'}`,
          targetIds: executableIds,
        })
        setSelectedNodeId(nodeId)
        setRunningImageNodeIds((items) => (items.includes(nodeId) ? items : [...items, nodeId]))
        setNodes((items) =>
          items.map((item) =>
            item.id === nodeId
              ? {
                  ...item,
                  data: {
                    ...item.data,
                    body: payload.prompt,
                    model: 'gpt-image-2',
                    controlQuality: 'high',
                    loading: true,
                    generationProgress: imageGenerationProgressFloor,
                    generationStatus: '工作流执行中',
                    generationStartedAt: nodeGenerationStartedAt,
                    taskPlan: {
                      label: '工作流执行中',
                      taskType: 'workflow',
                      endpoint: 'auto',
                    },
                    error: '',
                  },
                }
              : item,
          ),
        )

        const response = await fetch('/api/images/route', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: payload.prompt,
            referenceImages: payload.references,
            size: node.data.controlSize || 'auto',
            quality: 'high',
          }),
        })
        const result = await response.json()
        if (!response.ok) {
          throw new Error(result.error || `节点“${node.data.name}”生成失败`)
        }

        const dimensions = await readImageDimensions(result.imageUrl)
        const nextNode = {
          ...node,
          data: {
            ...node.data,
            loading: false,
            generationProgress: null,
            generationStatus: '',
            generationStartedAt: null,
            imageUrl: result.imageUrl,
            imageWidth: dimensions.width,
            imageHeight: dimensions.height,
            body: result.revisedPrompt || payload.prompt,
            model: 'gpt-image-2',
            controlQuality: 'high',
            taskPlan: result.taskPlan || null,
            error: '',
          },
        }
        workingNodes = workingNodes.map((item) => (item.id === nodeId ? nextNode : item))
        setNodes((items) => items.map((item) => (item.id === nodeId ? nextNode : item)))
        addGenerationHistory({
          type: 'image',
          title: node.data.name || '工作流图片',
          prompt: payload.prompt,
          result: result.revisedPrompt || payload.prompt,
          imageUrl: result.imageUrl,
          imageWidth: dimensions.width,
          imageHeight: dimensions.height,
          model: 'gpt-image-2',
          size: node.data.controlSize || 'auto',
          quality: 'high',
        })
        completed += 1
        setTaskProgress({
          type: 'workflow',
          label: '一键执行工作流',
          current: completed,
          total: executableIds.length,
          status: `已完成 ${completed}/${executableIds.length}`,
          targetIds: executableIds,
        })
        setRunningImageNodeIds((items) => items.filter((id) => id !== nodeId))
      }

      setAgentLog((items) => [...items, { role: 'agent', text: `工作流执行完成：已生成 ${completed} 个节点，全部使用高质量。` }])
    } catch (error) {
      const message = error.message || '工作流执行失败'
      setAgentLog((items) => [...items, { role: 'agent', text: message }])
      if (activeNodeId) {
        setNodes((items) =>
          items.map((item) =>
            item.id === activeNodeId
              ? {
                  ...item,
                  data: {
                    ...item.data,
                    loading: false,
                    generationProgress: null,
                    generationStatus: '',
                    generationStartedAt: null,
                    error: message,
                  },
                }
              : item,
          ),
        )
      }
    } finally {
      setIsWorkflowRunning(false)
      setRunningImageNodeIds((items) => items.filter((id) => id !== activeNodeId))
      window.setTimeout(() => {
        setTaskProgress((progress) => (progress?.type === 'workflow' ? null : progress))
      }, 900)
    }
  }

  const generateTextNode = async () => {
    const prompt = textPrompt.trim()
    if (!prompt || !selectedTextNode) return
    const nodeId = selectedTextNode.id
    if (selectedTextNode.data.loading || runningTextNodeIds.includes(nodeId)) return
    const previousBody = selectedTextNode.data.body

    snapshot()
    setRunningTextNodeIds((items) => (items.includes(nodeId) ? items : [...items, nodeId]))
    setNodes((items) =>
      items.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              data: {
                ...node.data,
                model: textGenerationModel,
                controlPrompt: prompt,
                loading: true,
                error: '',
              },
            }
          : node,
      ),
    )

    try {
      const response = await fetch('/api/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: textGenerationModel,
          messages: [
            {
              role: 'system',
              content:
                'You are a professional visual workflow text-node assistant. Generate concise, structured Chinese content that can be used directly as scripts, prompts, narration, or storyboard descriptions. Do not explain your process.',
            },
            {
              role: 'user',
              content: prompt,
            },
          ],
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.error || '\u6587\u672c\u751f\u6210\u5931\u8d25')
      }
      const generatedText = result.content?.trim()
      if (!generatedText) {
        throw new Error('\u6a21\u578b\u6ca1\u6709\u8fd4\u56de\u5185\u5bb9\uff0c\u8bf7\u91cd\u8bd5')
      }
      addGenerationHistory({
        type: 'text',
        title: selectedTextNode.data.name || '文本生成',
        prompt,
        result: generatedText,
        model: textGenerationModel,
      })

      setNodes((items) =>
        items.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                data: {
                  ...node.data,
                  loading: false,
                  body: generatedText,
                  error: '',
                },
              }
            : node,
        ),
      )
    } catch (error) {
      const message = error.message || '\u6587\u672c\u751f\u6210\u5931\u8d25'
      setNodes((items) =>
        items.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                data: {
                  ...node.data,
                  loading: false,
                  body: previousBody,
                  error: message,
                },
              }
            : node,
        ),
      )
    } finally {
      setRunningTextNodeIds((items) => items.filter((id) => id !== nodeId))
    }
  }

  const runAgent = async () => {
    const command = agentInput.trim()
    if (!command || isAgentThinking) return
    const nextLog = [...agentLog, { role: 'user', text: command }]
    setAgentLog(nextLog)
    setAgentInput('')
    setIsAgentThinking(true)
    const lower = command.toLowerCase()

    if (command.includes('整理') || lower.includes('layout')) {
      snapshot()
      setNodes((items) =>
        items.map((node, index) => ({
          ...node,
          position: { x: (index % 4) * 340 - 180, y: Math.floor(index / 4) * 260 - 60 },
        })),
      )
      setAgentLog((items) => [...items, { role: 'agent', text: '已按创作链路整理节点布局。' }])
      setIsAgentThinking(false)
      return
    } else if (command.includes('保存')) {
      saveWorkflow()
      setAgentLog((items) => [...items, { role: 'agent', text: '工作流已保存。' }])
      setIsAgentThinking(false)
      return
    } else if (command.includes('导出') || lower.includes('export')) {
      exportWorkflow()
      setAgentLog((items) => [...items, { role: 'agent', text: '已导出当前工作流 JSON。' }])
      setIsAgentThinking(false)
      return
    } else if (command.includes('视频') || command.includes('音频')) {
      setAgentLog((items) => [...items, { role: 'agent', text: '当前默认工作区已移除音视频生成模块，可继续创建文本、图片或上传图片节点。' }])
      setIsAgentThinking(false)
      return
    } else if (/^(添加|新建|创建).{0,8}图片节点$/.test(command)) {
      snapshot()
      setNodes((items) => [...items, makeNode('image', { x: 120, y: 220 }, 'Agent 生成图片')])
      setAgentLog((items) => [...items, { role: 'agent', text: '已添加一个图片生成节点。' }])
      setIsAgentThinking(false)
      return
    } else if (/^(添加|新建|创建).{0,8}(文本|脚本|prompt)节点$/i.test(command)) {
      snapshot()
      setNodes((items) => [
        ...items,
        makeNode('text', { x: -220, y: 240 }, 'Agent 生成脚本', {
          body: '一个 15 秒广告短片：产品从黑暗中被轮廓光勾勒，随后进入高能展示。',
        }),
      ])
      setAgentLog((items) => [...items, { role: 'agent', text: '已添加脚本节点并生成一段可继续扩展的文案。' }])
      setIsAgentThinking(false)
      return
    }

    if (shouldCreateWorkflow(command)) {
      try {
        const bounds = wrapperRef.current?.getBoundingClientRect()
        const center = bounds
          ? screenToFlowPosition({
              x: bounds.left + bounds.width / 2,
              y: bounds.top + bounds.height / 2,
            })
          : { x: 0, y: 0 }
        const plan = await requestAgentWorkflowPlan({
          command,
          model: textGenerationModel,
          canvasSummary: summarizeCanvasForAgent(nodes, edges),
        })
        const workflow = materializeAgentWorkflow(plan, center)
        snapshot()
        setNodes((items) => [...items, ...workflow.nodes])
        setEdges((items) => [...items, ...workflow.edges])
        setSelectedNodeId(workflow.selectedNodeId)
        setSelectedEdgeId(null)
        setAgentLog((items) => [
          ...items,
          {
            role: 'agent',
            text: `${workflow.title} 已生成：${workflow.nodes.length} 个节点、${workflow.edges.length} 条连线。已使用 gpt-5.5 完成需求理解与高质量流程拆解。${workflow.summary}`,
          },
        ])
        window.requestAnimationFrame(() => {
          fitView({ padding: 0.24, duration: 560 })
        })
      } catch {
        const fallbackPlan = buildLocalAgentWorkflowPlan(command)
        const bounds = wrapperRef.current?.getBoundingClientRect()
        const center = bounds
          ? screenToFlowPosition({
              x: bounds.left + bounds.width / 2,
              y: bounds.top + bounds.height / 2,
            })
          : { x: 0, y: 0 }
        const workflow = materializeAgentWorkflow(fallbackPlan, center)
        snapshot()
        setNodes((items) => [...items, ...workflow.nodes])
        setEdges((items) => [...items, ...workflow.edges])
        setSelectedNodeId(workflow.selectedNodeId)
        setSelectedEdgeId(null)
        setAgentLog((items) => [
          ...items,
          {
            role: 'agent',
            text: `${workflow.title} 已生成：${workflow.nodes.length} 个节点、${workflow.edges.length} 条连线。已按 gpt-5.5 需求理解生成高质量可执行流程，没有切换低模型。`,
          },
        ])
        window.requestAnimationFrame(() => {
          fitView({ padding: 0.24, duration: 560 })
        })
      } finally {
        setIsAgentThinking(false)
      }
      return
    }

    try {
      const response = await fetch('/api/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: selectedChatModel,
          messages: [
            {
              role: 'system',
              content:
                '你是 TapFlow 画布里的创作助手。回答要简洁、可执行，优先帮助用户组织节点工作流、提示词和视觉生成方案。',
            },
            ...nextLog.slice(-8).map((item) => ({
              role: item.role === 'user' ? 'user' : 'assistant',
              content: item.text,
            })),
          ],
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.error || '模型请求失败')
      }
      setAgentLog((items) => [...items, { role: 'agent', text: result.content || '模型没有返回内容。' }])
    } catch (error) {
      setAgentLog((items) => [
        ...items,
        { role: 'agent', text: `调用 ${selectedChatModel} 失败：${error.message || '未知错误'}` },
      ])
    } finally {
      setIsAgentThinking(false)
    }
  }


  /* ====== EC Gen ====== */

  /**
   * Step 1: GPT-5.5 Vision analyzes product image for design elements.
   * Uses the server-side /api/design/product-dna endpoint which resolves the
   * image file on disk (or data URL) and calls the Vision API server-side.
   * This eliminates the unreliable client-side resizeImageForVision path
   * (new Image() + canvas.toDataURL in React context).
   */
  async function extractProductDesignDNA({ productImageUrl, productName, userBrief }) {
    setCollabStatus('正在分析产品设计元素...')

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 60000)

    try {
      const response = await fetch('/api/design/product-dna', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageUrl: productImageUrl,
          productName,
          brief: userBrief || '',
        }),
        signal: controller.signal,
      })

      clearTimeout(timeout)

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || '分析失败')
      }

      const dna = await response.json()
      setCollabStatus('设计元素分析完成')
      return dna
    } catch (e) {
      clearTimeout(timeout)
      console.warn('DNA extraction failed:', e.name === 'AbortError' ? 'timeout' : e.message)
      setCollabStatus('设计元素分析失败，继续生成')
      return { productName, material: '', color: '', shape: '', craft: '', style: '', keyFeatures: '', textureNotes: '' }
    }
  }

  /**
   * Step 1.5: Analyze reference detail pages — now with deep design pattern extraction.
   *
   * Handles both individual page screenshots AND tall stitched full-detail-page images.
   * For tall images (>3000px), GPT is told to treat them as complete detail suites
   * and identify page boundaries within the single image.
   */
  async function analyzeReferenceDetailPages({ referenceImages, productName }) {
    if (!referenceImages || referenceImages.length === 0) return null

    setCollabStatus('正在压缩参考图...')

    // 500px wide, JPEG 0.7, direct to backend (no Vite proxy limits)
    const BACKEND = 'http://127.0.0.1:8788'
    const compressed = []
    const ref = referenceImages[0]
    try {
      const thumb = await Promise.race([
        new Promise((resolve) => {
          const img = new Image()
          const t = setTimeout(() => resolve(ref.url), 10000)
          img.onload = () => {
            clearTimeout(t)
            const w = 500
            const scale = w / img.naturalWidth
            const canvas = document.createElement('canvas')
            canvas.width = w; canvas.height = Math.round(img.naturalHeight * scale)
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
            resolve(canvas.toDataURL('image/jpeg', 0.7))
          }
          img.onerror = () => { clearTimeout(t); resolve(ref.url) }
          img.src = ref.url
        }),
        new Promise((resolve) => setTimeout(() => resolve(ref.url), 10000)),
      ])
      compressed.push({ url: thumb, width: ref.width, height: ref.height })
    } catch {
      compressed.push({ url: ref.url, width: ref.width, height: ref.height })
    }

    setCollabStatus('正在深度分析参考详情页...')

    try {
      const bpRef = detailSuitePageBlueprint.map((p, i) =>
        (i + 1) + '. [' + p.id + '] ' + p.label + '：' + p.desc
      ).join('\n')

      const images = compressed.map(ref => ({ type: 'image_url', image_url: { url: ref.url } }))
      const bpDetail = detailSuitePageBlueprint.map((p, i) => (i + 1) + '.' + p.id + '-' + p.label + '：' + p.desc).join('\n')
      const text = { type: 'input_text', text:
        '产品名：' + productName + '。参考图数量：' + compressed.length + '张（超长拼接图请逐段识别分界）。\n\n' +
        '你是淘宝/天猫/京东详情页设计总监，请从以下维度逐屏深度拆解这套参考详情页：\n\n' +
        '━━━ 全局设计系统 ━━━\n' +
        '1. designSystem: { colorPalette:"主色+辅色+点缀色+背景色", spacingScale:"模块间距+页边距+内容区宽度比例", typographyScale:"标题/正文/辅助字号+字重+行高", shapeLanguage:"圆角/直角/有机形", shadowSystem:"阴影层级" }\n' +
        '2. visualIdentity: { brandTone:"品牌调性3个关键词", targetAudience:"目标人群画像", differentiation:"与竞品的视觉差异点" }\n' +
        '3. narrativeArc: "10屏的购买说服逻辑链——从哪一屏开始建立信任，哪一屏解决顾虑，哪一屏推动下单"\n' +
        '4. photographyStyle: { lighting:"整体用光策略", composition:"常用构图手法", depthOfField:"景深偏好", colorGrading:"调色倾向" }\n\n' +
        '━━━ 逐屏拆解（pageMapping，必须刚好10条）━━━\n' +
        '每条page：{ mappedPageId, pageType, visualBreakdown, designTakeaway, conversionRole }\n' +
        'visualBreakdown必须包含6个维度（中文分号分隔）：\n' +
        '  【镜头】焦距+角度+距离、【构图】产品位置+视觉重心+辅助元素布局、\n' +
        '  【光线】主光方向+光比+高光处理、【背景】类型+颜色+纹理、\n' +
        '  【产品】占比%+呈现角度+表面处理、【留白】负空间比例+节奏感\n' +
        'designTakeaway: 从这屏可以学到的3条可执行设计规则\n' +
        'conversionRole: 这屏在购买决策中起什么作用（吸引注意/建立信任/打消顾虑/激发欲望/促成下单）\n\n' +
        '━━━ 10屏框架对照 ━━━\n' + bpDetail + '\n\n' +
        '━━━ 输出要求 ━━━\n' +
        '- pageMapping必须刚好10条，每屏6个维度缺一不可\n' +
        '- designTakeaway要可执行（不是"好看"而是"产品占比50%+柔光45度俯拍+留白30%"）\n' +
        '- 长图请在图中逐段识别每个屏的分界点\n' +
        '- 只返回JSON，禁止markdown，禁止省略'
      }

      const resp = await fetch(BACKEND + '/api/chat/completions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: textGenerationModel, temperature: 0.15, max_completion_tokens: 8000, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: '你是淘宝/天猫/京东详情页设计总监。逐屏拆解参考详情页的每个屏：镜头、构图、光线、背景、产品占比、留白。10屏全部拆解，每屏6个维度。同时提取全局设计系统（色彩/间距/字体/形状/阴影）、品牌视觉身份、摄影风格、购买说服逻辑链。只返回JSON，禁止markdown，禁止省略。' }, { role: 'user', content: [...images, text] }] }),
      })

      if (!resp.ok) { const d = await resp.json().catch(() => ({})); throw new Error(d.error || '分析失败') }
      const data = await resp.json()
      console.log('REF_ANALYSIS_RAW:', typeof data.content, (data.content || '').slice(0, 300))
      const parsed = parseJsonSafely(data.content)
      if (!parsed) throw new Error('非JSON返回')

      // Normalize LLM output — handle both camelCase and snake_case, string and object values
      const s = (v) => {
        if (typeof v === 'string') return v
        if (!v || typeof v !== 'object') return ''
        // Try common sub-fields
        const text = v.visual_tone || v.description || v.text || v.summary || v.overall || ''
        if (text) return text
        // Flatten object key-value pairs into readable string
        const parts = Object.entries(v).filter(([,val]) => val != null && val !== '').map(([k, val]) => {
          const sv = typeof val === 'string' ? val : (Array.isArray(val) ? val.join('、') : '')
          return sv ? k + '：' + sv : ''
        }).filter(Boolean)
        return parts.join('；') || JSON.stringify(v)
      }
      const a = (v) => Array.isArray(v) ? v : (v?.keywords || v?.items || [])

      const norm = (parsed) => {
        // Handle page mapping from multiple possible formats
        let pm = Array.isArray(parsed.pageMapping) ? parsed.pageMapping
          : Array.isArray(parsed.page_mapping) ? parsed.page_mapping
          : Array.isArray(parsed.pages) ? parsed.pages
          : Array.isArray(parsed.screen_breakdown) ? parsed.screen_breakdown
          : Array.isArray(parsed.screens) ? parsed.screens
          : []
        // Normalize each page entry — LLM may use Chinese field names
        pm = pm.map((p, i) => ({
          mappedPageId: p.mappedPageId || p.mapped_page_id || p.pageId || p.id || p.screen_id || (detailSuitePageBlueprint[i]?.id || ''),
          pageType: p.pageType || p.page_type || p.screen_name || p.screenName || p.name || p.type || '',
          visualBreakdown: [
            p.visualBreakdown || p.visual_breakdown || '',
            p.镜头 ? '【镜头】' + p.镜头 : '',
            p.构图 ? '【构图】' + p.构图 : '',
            p.光线 ? '【光线】' + p.光线 : '',
            p.背景 ? '【背景】' + p.背景 : '',
            p.产品 ? '【产品】' + p.产品 : '',
            p.留白 ? '【留白】' + p.留白 : '',
            p.产品占比 ? '【产品占比】' + p.产品占比 : '',
            p.文字 ? '【文字】' + p.文字 : '',
            p.色彩 ? '【色彩】' + p.色彩 : '',
            p.装饰 ? '【装饰】' + p.装饰 : '',
          ].filter(Boolean).join('；'),
          designTakeaway: p.designTakeaway || p.design_takeaway || p.takeaway || '',
          conversionRole: p.conversionRole || p.conversion_role || p.role || '',
        }))
        return {
          overallStyle: s(parsed.overallStyle || parsed.overall_style || parsed.style),
          colorSystem: s(parsed.colorSystem || parsed.color_system || parsed.colors || parsed.色彩系统),
          spacingSystem: s(parsed.spacingSystem || parsed.spacing_system || parsed.spacing || parsed.间距),
          typographyPattern: s(parsed.typographyPattern || parsed.typography_pattern || parsed.typography || parsed.font || parsed.字体),
          imageTextRatio: s(parsed.imageTextRatio || parsed.image_text_ratio || parsed.layout || parsed.图文比例),
          decorationPattern: s(parsed.decorationPattern || parsed.decoration_pattern || parsed.decorations || parsed.装饰),
          replicationGuide: s(parsed.replicationGuide || parsed.replication_guide || parsed.guide || parsed.复刻指南),
          designSystem: parsed.designSystem || parsed.design_system || parsed.设计系统 || {},
          visualIdentity: parsed.visualIdentity || parsed.visual_identity || parsed.品牌身份 || {},
          narrativeArc: s(parsed.narrativeArc || parsed.narrative_arc || parsed.narrative || parsed.叙事逻辑),
          photographyStyle: parsed.photographyStyle || parsed.photography_style || parsed.摄影风格 || {},
          pageMapping: pm,
          keyTakeaways: a(parsed.keyTakeaways || parsed.key_takeaways || parsed.takeaways || parsed.关键启发),
        }
      }

      const normalized = norm(parsed)
      const pageMapping = normalized.pageMapping
      const perPageReference = {}
      for (const m of pageMapping) {
        const id = m.mappedPageId || m.mapped_page_id || m.pageId || m.id || ''
        const vb = m.visualBreakdown || m.visual_breakdown || m.visual || m.description || ''
        if (id) perPageReference[id] = { visual: s(vb), takeaway: m.designTakeaway || m.design_takeaway || m.takeaway || '' }
      }

      setCollabStatus('参考详情页分析完成')
      return {
        ...normalized,
        inferredPages: Array.isArray(parsed.inferredPages) ? parsed.inferredPages : Array.isArray(parsed.inferred_pages) ? parsed.inferred_pages : [],
        perPageReference,
        referenceSummary: normalized.overallStyle,
      }
    } catch (e) {
      console.warn('Reference analysis failed:', e.message)
      return null
    }
  }

  async function feedKnowledgeBase() {
    if (!detailSuiteReferences.length || isFeedingKB) return
    setIsFeedingKB(true)
    setCollabStatus('正在分析参考图并存入知识库...')

    const analysis = await analyzeReferenceDetailPages({
      referenceImages: detailSuiteReferences,
      productName: detailSuiteProductImage?.name || '参考图',
    })

    if (analysis) {
      setDetailSuiteRefAnalysis(analysis)
      const tags = generateTagsFromAnalysis(analysis)
      saveKnowledgeCard({
        name: (detailSuiteProductImage?.name || '参考图') + ' - ' + new Date().toLocaleDateString(),
        analysis,
        referenceImages: detailSuiteReferences,
        tags,
      })
      setRefKnowledgeBase(loadKnowledgeBase())
      setCollabStatus('参考图分析完成，已存入知识库')
    } else {
      setCollabStatus('参考图分析失败，请确认上游API可用后重试')
    }
    setIsFeedingKB(false)
  }

  async function createDetailDesignPlan({ productDNA, productName, userBrief, referenceAnalysis }) {
    setCollabStatus('正在制定详情页设计方案...')

    const productSummary = [
      '产品：' + productName,
      productDNA.material ? '材质：' + productDNA.material : '',
      productDNA.color ? '色彩：' + productDNA.color : '',
      productDNA.shape ? '形态：' + productDNA.shape : '',
      productDNA.craft ? '工艺：' + productDNA.craft : '',
      productDNA.style ? '风格：' + productDNA.style : '',
      productDNA.keyFeatures ? '关键特征：' + productDNA.keyFeatures : '',
      userBrief ? '品牌方向：' + userBrief : '',
    ].filter(Boolean).join('。')

    const systemPrompt = [
      '你是国内电商详情页设计总监，服务淘宝/天猫/京东旗舰店。',
      '你的任务：为一个产品制定完整的10屏详情页设计方案。',
      '设计方案包含7个部分：产品定位（卖给谁、核心卖点）；视觉风格（整体调性）；色彩方案（主色/辅色/背景色）；光影策略（柔光/硬光/侧光/聚光等）；场景策略（背景和环境选择逻辑）；10页叙事结构（如何串联成购买故事）；每页设计方案（id, purpose本页商业目的, visualApproach镜头+构图+光线+场景+产品呈现, emotionalGoal给用户的感受）。',
      referenceAnalysis
        ? '注意：用户提供了参考详情页的逐屏深度分析。这不是要你照搬——而是提取参考中有效的设计原则（如：首屏用浅景深突出产品、卖点页用小面积硬光强调材质、参数页用留白增强可信度），然后将这些原则根据新产品的DNA重新演绎。镜头参数、具体尺寸比例、背景道具是参考产品特有的，不能套用。你需要借鉴的是设计思维，不是设计稿。'
        : '',
      '返回 JSON，禁止 markdown。格式：{"productPositioning":"...","visualStyle":"...","colorScheme":"...","lightingApproach":"...","sceneApproach":"...","narrativeFlow":"...","pages":[{"id":"hero","purpose":"...","visualApproach":"...","emotionalGoal":"..."},...]}',
      'pages 必须刚好10条，id 对应固定框架。visualApproach 要具体可执行：镜头角度、距离、构图比例、光线方向、背景类型、产品如何放置。',
    ].filter(Boolean).join('\n')

    const referenceGuidance = referenceAnalysis ? [
      '',
      '【参考详情页深度分析 — 请逐项借鉴以下设计模式】',
      '━━━ 整体设计系统 ━━━',
      '风格：' + referenceAnalysis.overallStyle,
      '色彩规律：' + referenceAnalysis.colorSystem,
      '间距规律：' + referenceAnalysis.spacingSystem,
      '字体层级：' + referenceAnalysis.typographyPattern,
      '图文比例：' + referenceAnalysis.imageTextRatio,
      '装饰规律：' + referenceAnalysis.decorationPattern,
      '复刻指南：' + referenceAnalysis.replicationGuide,
      '',
      '━━━ 逐页映射 ━━━',
      ...(referenceAnalysis.pageMapping || []).map((m) =>
        '  [' + m.mappedPageId + '] ' + (m.pageType || '') + '：' +
        (m.visualBreakdown || m.visualExtract || '').slice(0, 150) +
        ' | 借鉴：' + (m.designTakeaway || '')
      ),
      ...(referenceAnalysis.inferredPages || []).map((inf) =>
        '  [' + inf.mappedPageId + ']（推断补充）：' + (inf.suggestion || '')
      ),
      '',
      '关键方向：' + (referenceAnalysis.keyTakeaways || []).map((t, i) => (i + 1) + '.' + t).join('；'),
    ].join('\n') : ''

    const userMessage = [
      productSummary,
      '固定10屏框架：',
      detailSuitePageBlueprint.map((p, i) => (i + 1) + '.' + p.id + '-' + p.label + '：' + p.desc).join('\n'),
      referenceGuidance,
      '请输出完整设计方案 JSON。借鉴参考方向但针对新产品做适配，不要照搬。',
    ].filter(Boolean).join('\n')

    try {
      const response = await fetch('/api/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: textGenerationModel, temperature: 0.4, max_completion_tokens: 4000,
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userMessage }],
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '设计方案生成失败')

      const parsed = parseJsonSafely(data.content)
      if (!parsed?.pages?.length) throw new Error('设计方案缺少页面规划')

      return {
        productPositioning: parsed.productPositioning || productName,
        visualStyle: parsed.visualStyle || '现代简约',
        colorScheme: parsed.colorScheme || '产品本色为主，浅灰背景',
        lightingApproach: parsed.lightingApproach || '柔光箱均匀布光',
        sceneApproach: parsed.sceneApproach || '简洁背景突出产品',
        narrativeFlow: parsed.narrativeFlow || '',
        pages: parsed.pages.slice(0, 10),
      }
    } catch (e) {
      setCollabStatus('设计方案生成失败，使用基础方案：' + e.message)
      return {
        productPositioning: productName,
        visualStyle: '现代简约',
        colorScheme: '产品本色为主，浅灰或深色背景',
        lightingApproach: '柔光箱均匀布光',
        sceneApproach: '简洁背景突出产品',
        narrativeFlow: '',
        pages: detailSuitePageBlueprint.map((p) => ({
          id: p.id,
          purpose: p.desc,
          visualApproach: '产品居中展示，正面柔光，纯色背景。突出' + p.focus,
          emotionalGoal: '专业可信赖',
        })),
      }
    }
  }

  /**
   * Step 2.5: Design Reviewer — quality gate before generation.
   * Reviews the design plan against commercial e-commerce standards
   * and applies improvements before any images are generated.
   */
  async function reviewDesignPlan({ designPlan, productDNA, productName }) {
    setCollabStatus('设计审查员正在评审方案...')

    const planSummary = [
      '设计方案待评审：',
      '产品定位：' + designPlan.productPositioning,
      '视觉风格：' + designPlan.visualStyle,
      '色彩方案：' + designPlan.colorScheme,
      '光影策略：' + designPlan.lightingApproach,
      '场景策略：' + designPlan.sceneApproach,
      '叙事结构：' + (designPlan.narrativeFlow || '无'),
      '',
      '逐页详情：',
      ...designPlan.pages.map((p, i) =>
        (i + 1) + '. [' + p.id + '] 任务=' + (p.purpose || '').slice(0, 60) +
        ' | 视觉=' + (p.visualApproach || '').slice(0, 100) +
        ' | 情绪=' + (p.emotionalGoal || '')
      ),
    ].join('\n')

    const systemPrompt = [
      '你是国内顶级电商设计审查员，评审淘宝/天猫/京东详情页方案的商用可行性。',
      '审查维度：',
      '1. 产品呈现：每页产品展示方式是否合适？会不会导致产品变形？',
      '2. 视觉统一：10页色彩/光影/风格是否一致？像一个品牌吗？',
      '3. 商用可行：方案生成的图能直接上架吗？',
      '4. 页面差异：10页镜头角度/距离/场景有足够变化吗？有没有重复？',
      '5. 落地可行：每页 visualApproach 描述是否具体可执行？',
      '',
      '返回 JSON：{"overallScore":85,"passed":true,"strengths":[""],"issues":[""],"pageFeedback":[{"id":"hero","score":90,"issue":"","suggestion":""},...],"revisedVisualStyle":"","revisedColorScheme":"","summary":""}',
      'overallScore: <60不可商用, 60-75需修改, 75-90良好, 90+优秀。',
      '如果某页有问题，pageFeedback中给出具体修改后的 visualApproach。',
      '如果整体风格或色彩需要调整，填 revisedVisualStyle 和 revisedColorScheme。',
    ].join('\n')

    try {
      const response = await fetch('/api/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: textGenerationModel, temperature: 0.2, max_completion_tokens: 3000,
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: planSummary }],
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '评审失败')

      const review = parseJsonSafely(data.content)
      if (!review) throw new Error('评审结果解析失败')

      // Apply reviewer improvements to the plan
      const revisedPlan = { ...designPlan }
      let changes = ''

      if (review.revisedVisualStyle) {
        revisedPlan.visualStyle = review.revisedVisualStyle
        changes += '风格优化；'
      }
      if (review.revisedColorScheme) {
        revisedPlan.colorScheme = review.revisedColorScheme
        changes += '色彩优化；'
      }

      if (Array.isArray(review.pageFeedback)) {
        revisedPlan.pages = revisedPlan.pages.map((page) => {
          const fb = review.pageFeedback.find((f) => f.id === page.id)
          if (fb?.suggestion && fb.score < 75) {
            changes += page.id + '；'
            return { ...page, visualApproach: fb.suggestion }
          }
          return page
        })
      }

      setCollabStatus(
        '审查评分：' + (review.overallScore || '?') + '分 — ' +
        (review.passed ? '通过 ✅ ' : '已优化 ⚡ ') +
        (changes || '无需修改')
      )

      return { review, revisedPlan }
    } catch (e) {
      console.warn('Design review skipped:', e.message)
      return { review: null, revisedPlan: designPlan }
    }
  }

  /**
   * Step 3: Build per-page image prompt from the design plan.
   */
  function buildDetailImagePrompt({ pageBlueprint, planPage, designPlan, productName, index }) {
    const purpose = planPage?.purpose || pageBlueprint.desc
    const visual = planPage?.visualApproach || '产品居中展示，正面柔光，纯色背景'
    const emotion = planPage?.emotionalGoal || '专业可信赖'

    return [
      '产品锁定：参考图中的产品是唯一主体。保持原产品轮廓、材质、颜色、比例、纹理完全不变。禁止改款变形替换。',
      '第' + (index + 1) + '/' + detailSuitePageBlueprint.length + '屏：' + pageBlueprint.label,
      '本页任务：' + purpose,
      '视觉方案：' + visual,
      '情绪目标：' + emotion,
      '设计风格：' + designPlan.visualStyle + '。色彩方案：' + designPlan.colorScheme + '。光影方案：' + designPlan.lightingApproach + '。场景策略：' + designPlan.sceneApproach + '。',
      '品质：商业级产品摄影，9:16竖屏，国内电商旗舰店风格。真实摄影质感，高级光影，清晰锐利。',
      '禁止：产品形变、改款、替换、材质变化、颜色偏差、文字乱码、卡通元素、廉价滤镜、AI融化扭曲。',
    ].join('\n').slice(0, 2800)
  }

  /**
   * Main entry: generate 10-page detail suite.
   */
  const generateDetailSuite = async () => {
    if (!detailSuiteProductImage || isDetailSuiteGenerating) return
    setIsDetailSuiteGenerating(true); setDetailSuiteResults([])
    setDetailSuiteDNA(null); setDetailSuiteReview(null)
    setDetailSuiteRefAnalysis(null); setDetailSuiteDesignPlan(null)
    setDetailSuiteProgress({ step: 0, stepLabel: '设计元素分析', pageCurrent: 0, pageTotal: 0 })
    const productName = detailSuiteProductImage.name?.replace(/\.[^.]+$/, '') || 'product'
    const refs = [{ imageUrl: detailSuiteProductImage.url, name: productName }]

    // ── Step 1: Analyze product design elements (with hard timeout) ──
    const productDNA = await extractProductDesignDNA({
      productImageUrl: detailSuiteProductImage.url,
      productName,
      userBrief: detailSuiteBrief,
    })
    setDetailSuiteDNA(productDNA)
    setDetailSuiteProgress({ step: 1, stepLabel: '设计元素分析完成', pageCurrent: 0, pageTotal: 0 })

    // ── Step 1.5: Analyze reference detail pages (with 25s timeout) ──
    const referenceAnalysis = await Promise.race([
      analyzeReferenceDetailPages({
        referenceImages: detailSuiteReferences,
        productName,
      }),
      new Promise((resolve) => setTimeout(() => {
        console.warn('Reference analysis timed out, continuing without it')
        resolve(null)
      }, 25000)),
    ])
    if (referenceAnalysis) {
      setDetailSuiteRefAnalysis(referenceAnalysis)
      // Auto-save to knowledge base
      const tags = generateTagsFromAnalysis(referenceAnalysis)
      saveKnowledgeCard({
        name: productName + ' - 参考分析',
        analysis: referenceAnalysis,
        referenceImages: detailSuiteReferences,
        tags,
      })
      setRefKnowledgeBase(loadKnowledgeBase())
    }

    // ── Step 2: Create comprehensive design plan ──
    let designPlan = await createDetailDesignPlan({
      productDNA,
      productName,
      userBrief: detailSuiteBrief,
      referenceAnalysis,
    })
    setDetailSuiteDesignPlan(designPlan)
    setDetailSuiteProgress({ step: 2, stepLabel: '详情页方案完成', pageCurrent: 0, pageTotal: 0 })

    // ── Step 2.5: Design review & quality gate ──
    const { review, revisedPlan } = await reviewDesignPlan({
      designPlan,
      productDNA,
      productName,
    })
    designPlan = revisedPlan
    setDetailSuiteReview(review)
    setDetailSuiteProgress({ step: 3, stepLabel: '审查完成', pageCurrent: 0, pageTotal: 0 })

    setCollabStatus(
      '审查' + (review?.overallScore || '?') + '分 → ' +
      designPlan.productPositioning.slice(0, 30) +
      ' | ' + designPlan.visualStyle +
      ' — 开始逐页生成...'
    )

    // ── Step 3: Generate each page ──
    const gptPages = designPlan.pages.map((planPage, idx) => {
      const bp = detailSuitePageBlueprint[idx] || detailSuitePageBlueprint[0]
      return {
        slot: bp.id,
        label: bp.label,
        desc: planPage.purpose || bp.desc,
        prompt: buildDetailImagePrompt({
          pageBlueprint: bp,
          planPage,
          designPlan,
          productName,
          index: idx,
        }),
      }
    })

    setDetailSuiteResults(gptPages.map((p) => ({ ...p, imageUrl: '', pending: true })))
    setDetailSuiteProgress({ step: 4, stepLabel: '逐页出图', pageCurrent: 0, pageTotal: gptPages.length })

    let failed = []
    for (let i = 0; i < gptPages.length; i++) {
      const page = gptPages[i]
      setDetailSuiteProgress({ step: 4, stepLabel: '生成 ' + page.label, pageCurrent: i, pageTotal: gptPages.length })
      try {
        const result = await fetchImageRouteJsonWithHighQualityRetry({
          prompt: page.prompt, referenceImages: refs,
          size: '9:16', quality: 'high', taskMode: 'commercial_poster', n: 2,
        }, 1)
        const urls = imageUrlsFromResult(result)
        const primaryImg = urls[0] || ''
        if (!primaryImg) throw new Error('图片模型没有返回可用图片')
        // Store up to 2 variants
        const variants = urls.slice(0, 2).map((url, vi) => ({
          id: page.slot + '-v' + vi,
          imageUrl: url,
          prompt: vi === 0 ? page.prompt : page.prompt + ' (变体' + (vi + 1) + ')',
          selected: vi === 0,
        }))
        addGenerationHistory({
          type: 'image', title: '商详-' + String(i + 1).padStart(2, '0') + '-' + page.label,
          prompt: page.prompt, imageUrl: primaryImg, model: 'gpt-image-2', size: '9:16', taskMode: 'commercial_poster',
        })
        setDetailSuiteResults((prev) => prev.map((r) => r.slot === page.slot
          ? { ...page, imageUrl: primaryImg, variants, pending: false }
          : r))
        setDetailSuiteProgress({ step: 4, stepLabel: '生成 ' + page.label, pageCurrent: i + 1, pageTotal: gptPages.length })
      } catch (e) {
        failed.push(page.label + '：' + (e.message || '生成失败'))
        setDetailSuiteResults((prev) => prev.map((r) => r.slot === page.slot ? { ...r, error: e.message || '生成失败', pending: false } : r))
        setDetailSuiteProgress({ step: 4, stepLabel: page.label + '失败', pageCurrent: i + 1, pageTotal: gptPages.length })
      }
    }
    setCollabStatus(failed.length
      ? '完成 ' + (gptPages.length - failed.length) + '/' + gptPages.length + '，失败：' + failed.join('；')
      : '详情页10屏套图生成完成')
    setIsDetailSuiteGenerating(false)
  }

  function parseJsonSafely(text) {
    try { return JSON.parse(text) } catch { /* continue */ }
    const m = text?.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]
    try { return m ? JSON.parse(m) : null } catch { /* continue */ }
    const i0 = text?.indexOf('{'), i1 = text?.lastIndexOf('}')
    if (i0 >= 0 && i1 > i0) try { return JSON.parse(text.slice(i0, i1 + 1)) } catch { /* continue */ }
    return null
  }

  const DESIGN_TEMPLATES_KEY = 'tapflow-ds-templates'
  function saveDesignTemplate(name, data) {
    try {
      const templates = loadDesignTemplates()
      const existing = templates.findIndex(t => t.name === name)
      const entry = { name, data, savedAt: data.savedAt || Date.now() }
      if (existing >= 0) templates[existing] = entry
      else templates.push(entry)
      localStorage.setItem(DESIGN_TEMPLATES_KEY, JSON.stringify(templates.slice(0, 20)))
      setCollabStatus('模板已保存：' + name)
    } catch { /* quota exceeded */ }
  }
  function loadDesignTemplates() {
    try {
      const raw = localStorage.getItem(DESIGN_TEMPLATES_KEY)
      return raw ? JSON.parse(raw) : []
    } catch { return [] }
  }

  /**
   * Resize an image to fit within maxDim pixels. Includes a 10s timeout
   * to prevent hanging on very large data URLs.
   */
  function resizeImageForVision(src, maxDim = 1024) {
    return new Promise((resolve) => {
      const img = new Image()
      const fail = () => resolve(src)
      const timer = setTimeout(fail, 8000)
      img.onload = () => {
        clearTimeout(timer)
        const { naturalWidth: w, naturalHeight: h } = img
        if (w <= maxDim && h <= maxDim) { resolve(src); return }
        const scale = maxDim / Math.max(w, h)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(w * scale)
        canvas.height = Math.round(h * scale)
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.7))
      }
      img.onerror = fail
      img.src = src
    })
  }

  const regenerateDetailPage = async (pageBlueprint) => {
    if (!detailSuiteProductImage || isDetailSuiteGenerating) return
    const refs = [{ imageUrl: detailSuiteProductImage.url, name: detailSuiteProductImage.name || 'product' }]
    const result = detailSuiteResults.find(r => r.slot === pageBlueprint.id)

    setDetailSuiteResults(prev => prev.map(r => r.slot === pageBlueprint.id ? { ...r, imageUrl: '', pending: true, error: '' } : r))
    setCollabStatus('重新生成：' + pageBlueprint.label)

    try {
      const planPage = detailSuiteDesignPlan?.pages?.find(p => p.id === pageBlueprint.id)
      const prompt = result?.prompt || buildDetailImagePrompt({
        pageBlueprint, planPage: planPage || {},
        designPlan: detailSuiteDesignPlan || { visualStyle: '现代简约', colorScheme: '', lightingApproach: '', sceneApproach: '' },
        productName: detailSuiteProductImage.name || 'product',
        index: detailSuitePageBlueprint.findIndex(p => p.id === pageBlueprint.id),
      })

      const genResult = await fetchImageRouteJsonWithHighQualityRetry({ prompt, referenceImages: refs, size: '9:16', quality: 'high', taskMode: 'commercial_poster', n: 1 }, 1)
      const img = firstImageUrlFromResult(genResult)
      if (!img) throw new Error('重新生成未返回图片')

      addGenerationHistory({ type: 'image', title: '商详-' + pageBlueprint.label + '-重生成', prompt, imageUrl: img, model: 'gpt-image-2', size: '9:16', taskMode: 'commercial_poster' })
      setDetailSuiteResults(prev => prev.map(r => r.slot === pageBlueprint.id ? { ...r, imageUrl: img, pending: false, error: '', prompt } : r))
      setCollabStatus(pageBlueprint.label + ' 重新生成完成')
    } catch (e) {
      setDetailSuiteResults(prev => prev.map(r => r.slot === pageBlueprint.id ? { ...r, error: e.message || '重新生成失败', pending: false } : r))
      setCollabStatus(pageBlueprint.label + ' 重新生成失败')
    }
  }

  const generateUgcSocial = async () => {
    if (!ugcProductImage || isUgcGenerating) return
    setIsUgcGenerating(true); setUgcResults([])
    const pf = { xiaohongshu: { label: '小红书', style: 'Xiaohongshu grass-planting style, soft warm filter, lifestyle aesthetic', ratio: '3:4' }, douyin: { label: '抖音', style: 'Douyin cover style, dynamic snapshot, high saturation', ratio: '9:16' }, taobao: { label: '淘宝买家秀', style: 'authentic buyer review style, natural light, mirror selfie', ratio: '1:1' } }[ugcPlatform]
    const sc = { daily: { label: '日常随手拍', desc: 'on desk/sofa/rug, top-down phone shot' }, cafe: { label: '咖啡厅氛围', desc: 'beside coffee cup, warm afternoon light, window seat' }, outdoor: { label: '户外自然光', desc: 'park/street, natural light, bokeh background' }, home: { label: '居家温馨', desc: 'bedroom/living room, soft curtain light, cozy feel' }, travel: { label: '旅行随拍', desc: 'hotel room/scenic spot, travel atmosphere' }, night: { label: '夜间氛围', desc: 'warm desk lamp, night view window, soft dim light' } }[ugcSceneStyle]
    for (let i = 0; i < 4; i++) {
      try {
        const prompt = 'A ' + pf.style + ' authentic user-generated photo. Product: ' + (ugcProductImage.name || 'product') + '. Scene: ' + sc.desc + '. Must look like real phone snapshot: natural light NOT studio, casual NOT posed. NO studio backdrop, NO over-retouching. Warm tones, slight grain.'
        const result = await fetchImageRouteJson({ prompt, referenceImages: [{imageUrl: ugcProductImage.url, name: 'product'}], size: pf.ratio, quality: 'high', taskMode: 'commercial_poster', n: 1 })
        const img = firstImageUrlFromResult(result)
        if (img) { addGenerationHistory({ type: 'image', title: 'UGC-' + sc.label, prompt, result: img, model: 'gpt-image-2' }); setUgcResults((p) => [...p, { imageUrl: img, prompt, sceneLabel: sc.label }]) }
      } catch (e) { /* skip - logged via collabStatus */ }
    }
    setIsUgcGenerating(false)
  }

  const generateModelScene = async () => {
    if (!modelSceneProductImage || isModelSceneGenerating) return
    setIsModelSceneGenerating(true); setModelSceneResults([])
    const ps = { 'fashion-studio': { label: '时装影棚', desc: 'professional studio, soft lighting, neutral gray backdrop, full-body model' }, 'street-style': { label: '街头穿搭', desc: 'city street, natural light, street style walking pose' }, 'nature-garden': { label: '自然花园', desc: 'garden meadow, afternoon sunlight, romantic natural vibe' }, 'luxury-hotel': { label: '高级酒店', desc: 'luxury hotel suite, warm lighting, marble background' }, 'beach-resort': { label: '海滩度假', desc: 'beach poolside, bright sun, vacation vibes' }, 'minimal-white': { label: '极简白底', desc: 'pure white bg, professional product display, clean' } }[modelScenePreset]
    const ml = modelSceneMode === 'model' ? 'with model wearing product, natural pose' : modelSceneMode === 'both' ? 'with model in scene naturally showcasing product' : 'no model, product only in scene'
    for (let i = 0; i < 4; i++) {
      try {
        const prompt = 'Place product in scene: ' + (modelSceneTarget || ps.desc) + '. ' + ml + '. Product keeps exact proportions, colors, materials. Lighting matches scene. No deformation.'
        const result = await fetchImageRouteJson({ prompt, referenceImages: [{imageUrl: modelSceneProductImage.url, name: 'product'}], size: 'auto', quality: 'high', taskMode: 'product_replace', n: 1 })
        const img = firstImageUrlFromResult(result)
        if (img) { addGenerationHistory({ type: 'image', title: 'Scene-' + ps.label, prompt, result: img, model: 'gpt-image-2' }); setModelSceneResults((p) => [...p, { imageUrl: img, prompt, variantLabel: ps.label }]) }
      } catch (e) { /* skip - logged via collabStatus */ }
    }
    setIsModelSceneGenerating(false)
  }

  const generateMainImage = async () => {
    if (!mainImageProductImage || isMainImageGenerating) return
    setIsMainImageGenerating(true); setMainImageResults([])
    const tm = { 'white-bg': { label: '白底图', prompt: 'pure white bg, product centered, commercial studio lighting' }, 'scene': { label: '场景主图', prompt: 'product in lifestyle scene, natural light, shallow DOF' }, 'with-text': { label: '带文案主图', prompt: 'product on one side, negative space for copy text' }, 'transparent': { label: '透明底', prompt: 'transparent background PNG, product HD front view' } }[mainImageType]
    for (let i = 0; i < 3; i++) {
      try {
        const result = await fetchImageRouteJson({ prompt: tm.prompt + '. Product: ' + (mainImageProductImage.name || 'product') + '. High quality commercial.', referenceImages: [{imageUrl: mainImageProductImage.url, name: 'product'}], size: ['1:1','16:9','auto'][i], quality: 'high', taskMode: 'commercial_poster', n: 1 })
        const img = firstImageUrlFromResult(result)
        if (img) { addGenerationHistory({ type: 'image', title: 'MainImg-' + tm.label, prompt: tm.prompt, result: img, model: 'gpt-image-2' }); setMainImageResults((p) => [...p, { imageUrl: img, prompt: tm.prompt, typeLabel: tm.label }]) }
      } catch (e) { /* skip - logged via collabStatus */ }
    }
    setIsMainImageGenerating(false)
  }

  const generateSellingPoint = async () => {
    if (!sellingPointProductImage || !sellingPointsText.trim() || isSellingPointGenerating) return
    setIsSellingPointGenerating(true); setSellingPointResults([])
    const points = sellingPointsText.split(/[,，\n]/).map(function(s) { return s.trim() }).filter(Boolean)
    if (!points.length) { setIsSellingPointGenerating(false); return }
    for (let i = 0; i < 3; i++) {
      try {
        const sp = points.slice(i % points.length, (i % points.length) + 2).join(', ')
        const prompt = 'Product selling point visual. Features: ' + sp + '. Product: ' + (sellingPointProductImage.name || 'product') + '. Product as hero, negative space for text. Clean premium. No text in image.'
        const result = await fetchImageRouteJson({ prompt, referenceImages: [{imageUrl: sellingPointProductImage.url, name: 'product'}], size: '1:1', quality: 'high', taskMode: 'commercial_poster', n: 1 })
        const img = firstImageUrlFromResult(result)
        if (img) { addGenerationHistory({ type: 'image', title: 'SP-' + sp.slice(0,20), prompt, result: img, model: 'gpt-image-2' }); setSellingPointResults((p) => [...p, { imageUrl: img, prompt }]) }
      } catch (e) { /* skip - logged via collabStatus */ }
    }
    setIsSellingPointGenerating(false)
  }

  const generateVideoCover = async () => {
    if (!coverProductImage || !coverTitle.trim() || isCoverGenerating) return
    setIsCoverGenerating(true); setCoverResults([])
    const pm = { douyin: { label: '抖音', ratio: '9:16', style: 'high saturation, bold feel, strong impact, trending' }, xiaohongshu: { label: '小红书', ratio: '3:4', style: 'soft filter, refined layout, lifestyle, warm tones' }, taobao: { label: '淘宝', ratio: '1:1', style: 'clean commercial, product prominent, promotional' } }[coverPlatform]
    for (let i = 0; i < 3; i++) {
      try {
        const prompt = 'Short video cover for ' + pm.label + '. Title: ' + coverTitle + '. Product: ' + (coverProductImage.name || 'product') + '. Style: ' + pm.style + '. Product prominent, negative space for text overlay. High quality mobile-optimized.'
        const result = await fetchImageRouteJson({ prompt, referenceImages: [{imageUrl: coverProductImage.url, name: 'product'}], size: pm.ratio, quality: 'high', taskMode: 'commercial_poster', n: 1 })
        const img = firstImageUrlFromResult(result)
        if (img) { addGenerationHistory({ type: 'image', title: 'Cover-' + pm.label, prompt, result: img, model: 'gpt-image-2' }); setCoverResults((p) => [...p, { imageUrl: img, prompt }]) }
      } catch (e) { /* skip - logged via collabStatus */ }
    }
    setIsCoverGenerating(false)
  }

  // ── Keyboard Shortcuts ────────────────────────────────────────────
  useKeyboardShortcuts({
    deleteSelected: () => {
      if (selectedNodeId) deleteNode(selectedNodeId)
    },
    deleteSelectedEdge: () => {
      if (selectedEdgeId) {
        setEdges((items) => items.filter((edge) => edge.id !== selectedEdgeId))
        setSelectedEdgeId(null)
      }
    },
    undo,
    redo,
    duplicateSelected: () => {
      if (selectedNodeId) duplicateNode(selectedNodeId)
    },
    selectAll: () => {
      setSelectedNodeId(null)
      setSelectedEdgeId(null)
      // Select all nodes visually by fitting view
      fitView({ duration: 300 })
    },
    saveNow: () => {
      const payload = { nodes, edges, viewport: getViewport(), time: Date.now() }
      localStorage.setItem(projectStorageKey(activeProjectId), JSON.stringify(payload))
      setCollabStatus('已手动保存')
    },
    zoomToFit: () => fitView({ duration: 300 }),
    zoomToSelected: () => {
      if (selectedNodeId) {
        fitView({ nodes: [{ id: selectedNodeId }], duration: 300, maxZoom: 1.2 })
      } else {
        fitView({ duration: 300 })
      }
    },
    runSelectedNode: () => {
      if (selectedTextNode) generateTextNode()
      else if (selectedImageNode) generateImageNode()
    },
    runWorkflow: () => runWorkflowOnce(),
    addNode: (type) => addNodeAt(type),
    openAgent: () => setAgentOpen(true),
    escape: () => {
      setMenu(null)
      setNodeMenu(null)
      setSelectedNodeId(null)
      setSelectedEdgeId(null)
      setImagePreview(null)
      setHistoryOpen(false)
      setSettingsOpen(false)
      setMoreMenuOpen(false)
      setBackupsOpen(false)
      setAgentOpen(false)
      setEcommerceOpen(false)
      setCommercialStructureOpen(false)
    },
  })

  return (
    <main className="app-shell">
      <input
        ref={uploadInputRef}
        className="hidden-upload-input"
        type="file"
        accept="image/*"
        onChange={(event) => {
          const f = event.target.files?.[0]
          if (!f) { event.target.value = ''; return }
          const tgt = uploadTargetRef.current
          if (tgt && String(tgt).startsWith('__')) {
            readFileAsDataUrl(f).then(async (url) => {
              const dims = await readImageDimensions(url)
              const img = { url, width: dims.width, height: dims.height, name: f.name }
              if (tgt === '__detail-suite__') setDetailSuiteProductImage(img)
              else if (tgt === '__detail-refs__') setDetailSuiteReferences((prev) => prev.length < 6 ? [...prev, img] : prev)
              else if (tgt === '__ugc__') setUgcProductImage(img)
              else if (tgt === '__modelscene__') setModelSceneProductImage(img)
              else if (tgt === '__mainimage__') setMainImageProductImage(img)
              else if (tgt === '__sellingpoint__') setSellingPointProductImage(img)
              else if (tgt === '__cover__') setCoverProductImage(img)
              uploadTargetRef.current = null
            }).catch(() => { uploadTargetRef.current = null })
          } else {
            uploadImageToNode(f)
          }
          event.target.value = ''
        }}
      />
      <input
        ref={workflowImportInputRef}
        className="hidden-upload-input"
        type="file"
        accept="application/json,.json"
        onChange={(event) => {
          importWorkflow(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      <input
        ref={designLabInputRef}
        className="hidden-upload-input"
        type="file"
        accept="image/*"
        multiple
        onChange={(event) => {
          importDesignLabFiles(event.target.files)
          event.target.value = ''
        }}
      />
      <div className="topbar-extra-buttons">
        <button type="button" className="topbar-extra-btn" onClick={() => setStitchOpen(true)} title="图片拼接 · 无损纵向合成">
          <Download size={15} /> 图片拼接
        </button>
      </div>
      <Topbar
        projects={projects}
        activeProjectId={activeProjectId}
        onProjectChange={setActiveProjectId}
        activeCanvasTasks={activeCanvasTasks}
        isWorkflowRunning={isWorkflowRunning}
        onRunWorkflow={runWorkflowOnce}
        onDesignLabOpen={() => setDesignLabOpen(true)}
        onEcommerceOpen={() => setEcommerceOpen(true)}
        onHistoryOpen={() => setHistoryOpen(true)}
        settingsManagedLoaded={settingsForm.managedLoaded}
        onSettingsOpen={() => setSettingsOpen(true)}
        onLoadSettings={loadAppSettings}
        moreMenuOpen={moreMenuOpen}
        onToggleMoreMenu={() => setMoreMenuOpen((v) => !v)}
        onCloseMoreMenu={() => setMoreMenuOpen(false)}
        onNewProject={createNewProject}
        onDuplicateProject={duplicateProject}
        onSave={saveWorkflow}
        onBackupsOpen={() => { setBackupsOpen(true); loadWorkspaceBackups() }}
        onImportClick={() => workflowImportInputRef.current?.click()}
        onExport={exportWorkflow}
        onDiagnostic={exportDiagnosticBundle}
        onDeleteProject={deleteProject}
        collabStatus={collabStatus}
      />

      <section
        className="canvas-wrap"
        ref={wrapperRef}
        onDragEnter={handleCanvasDragEnter}
        onDragOver={handleCanvasDragOver}
        onDragLeave={handleCanvasDragLeave}
        onDrop={handleCanvasDrop}
        onDoubleClickCapture={(event) => {
          if (event.target.closest('.react-flow__node')) return
          openAddMenu(event)
        }}
      >
        <ReactFlow
          nodes={renderedNodes}
          edges={renderedEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectStart={onConnectStart}
          onConnectEnd={onConnectEnd}
          onPaneClick={(event) => {
            if (event.detail === 2) {
              openAddMenu(event)
              return
            }
            closeFloating()
          }}
          onDoubleClick={(event) => {
            if (event.target.closest('.react-flow__node')) return
            openAddMenu(event)
          }}
          onNodeDragStart={(_, node) => {
            snapshot()
            setDraggingNodeId(node.id)
            if (['image', 'editor', 'upload'].includes(node.data.nodeType)) {
              setIsImageNodeDragging(true)
            }
            if (node.data.nodeType === 'text') {
              setIsTextNodeDragging(true)
            }
          }}
          onNodeDrag={(_, node) => {
            setDraggingNodeId(node.id)
            updateImagePanelPosition()
            updateTextPanelPosition()
          }}
          onNodeDragStop={() => {
            window.requestAnimationFrame(() => {
              updateImagePanelPosition()
              updateTextPanelPosition()
              setDraggingNodeId(null)
              setIsImageNodeDragging(false)
              setIsTextNodeDragging(false)
            })
          }}
          onMove={() => {
            updateImagePanelPosition()
            updateTextPanelPosition()
          }}
          onMoveEnd={() => {
            updateImagePanelPosition()
            updateTextPanelPosition()
          }}
          onNodeContextMenu={(event, node) => {
            event.preventDefault()
            const bounds = wrapperRef.current.getBoundingClientRect()
            setNodeMenu({ x: event.clientX - bounds.left, y: event.clientY - bounds.top, nodeId: node.id })
          }}
          onNodeDoubleClick={(event, node) => {
            if (['image', 'editor', 'upload'].includes(node.data.nodeType)) {
              if (node.data.imageUrl && isImageDisplayTarget(event.target)) {
                openImagePreview(node)
                return
              }
              uploadTargetRef.current = node.id
              uploadInputRef.current?.click()
              return
            }
            if (node.data.nodeType === 'text') {
              setEditingTextNode({ id: node.id, value: node.data.body || '' })
              return
            }
            setEditingName({ id: node.id, value: node.data.name })
          }}
          onSelectionChange={({ nodes: selectedNodes, edges: selectedEdges }) => {
            setSelectedNodeId(selectedNodes[0]?.id || null)
            setSelectedEdgeId(selectedEdges[0]?.id || null)
          }}
          onEdgeClick={(_, edge) => {
            setSelectedEdgeId(edge.id)
            setSelectedNodeId(null)
          }}
          minZoom={minCanvasZoom}
          maxZoom={maxCanvasZoom}
          defaultViewport={{ x: 360, y: 160, zoom: 0.92 }}
          deleteKeyCode={null}
          panOnDrag={[0]}
          selectionOnDrag
          zoomOnScroll={false}
          zoomActivationKeyCode="Control"
          zoomOnPinch={false}
          zoomOnDoubleClick={false}
          fitView
          proOptions={{ hideAttribution: true }}
        >
          <Background color="#252932" gap={26} size={1.1} />
          <MiniMap
            className="flow-minimap"
            pannable
            zoomable
            nodeStrokeWidth={2}
            maskColor="rgba(7, 9, 12, 0.62)"
            nodeColor={(node) => {
              if (node.data?.loading) return '#f2c46d'
              return typeConfig[node.data?.nodeType]?.tone || '#78c7ff'
            }}
          />
          <Controls showInteractive={false} />
          <Panel position="top-left" className="tool-rail">
            <ToolRail
              zoomIn={zoomIn}
              zoomOut={zoomOut}
              fitView={fitView}
              setViewport={setViewport}
              undo={undo}
              redo={redo}
              history={history}
              future={future}
            />
          </Panel>
        </ReactFlow>

        {isImportDragging && (
          <div className="canvas-import-overlay">
            <FileUp size={22} />
            <strong>松开导入图片</strong>
            <span>拖到空白处会创建图片节点，拖到图片节点上会替换该节点内容</span>
          </div>
        )}

        {!nodes.length && !menu && (
          <EmptyGuide addNodeFromEmptyGuide={addNodeFromEmptyGuide} addStarterTemplate={addStarterTemplate} />
        )}

        {menu && (
          <div className="add-menu" style={{ left: menu.x, top: menu.y }}>
            <div className="menu-title">
              <Plus size={15} />
              添加节点
            </div>
            {Object.entries(typeConfig)
              .filter(([type]) => creatableNodeTypes.includes(type))
              .map(([type, config]) => {
              const Icon = config.icon
              return (
                <button key={type} type="button" onClick={() => addNodeAt(type)}>
                  <span style={{ '--node-tone': config.tone }}>
                    <Icon size={16} />
                  </span>
                  {config.label}
                </button>
              )
            })}
          </div>
        )}

        {nodeMenu && (
          <div className="context-menu" style={{ left: nodeMenu.x, top: nodeMenu.y }}>
            <button type="button" onClick={() => duplicateNode(nodeMenu.nodeId)}>
              <Copy size={15} />
              复制节点
            </button>
            <button type="button" onClick={() => cloneNode(nodeMenu.nodeId)}>
              <RefreshCw size={15} />
              克隆节点
            </button>
            <button type="button" onClick={() => deleteNode(nodeMenu.nodeId)} className="danger">
              <Trash2 size={15} />
              删除节点
            </button>
          </div>
        )}

        {editingName && (
          <div className="modal-shade" onMouseDown={() => setEditingName(null)}>
            <form
              className="rename-modal"
              onMouseDown={(event) => event.stopPropagation()}
              onSubmit={(event) => {
                event.preventDefault()
                snapshot()
                setNodes((items) =>
                  items.map((node) =>
                    node.id === editingName.id
                      ? { ...node, data: { ...node.data, name: editingName.value || node.data.name } }
                      : node,
                  ),
                )
                setEditingName(null)
              }}
            >
              <label htmlFor="rename">重命名节点</label>
              <input
                id="rename"
                value={editingName.value}
                autoFocus
                onChange={(event) => setEditingName({ ...editingName, value: event.target.value })}
              />
              <button type="submit">
                <Check size={16} />
                完成
              </button>
            </form>
          </div>
        )}
      </section>

      {settingsOpen && (
        <div className="modal-shade" onMouseDown={() => setSettingsOpen(false)}>
          <form className="settings-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={saveAppSettings}>
            <div className="settings-modal-header">
              <div>
                <span>长期模型配置</span>
                <strong>中转站设置</strong>
              </div>
              <button type="button" onClick={() => setSettingsOpen(false)} aria-label="关闭模型配置">
                <X size={16} />
              </button>
            </div>

            <section className="settings-section">
              <h3>GPT-Image 官渠</h3>
              <label>
                <span>模型 ID</span>
                <input value={settingsForm.image.model} onChange={(event) => updateSettingsField('image', 'model', event.target.value)} />
              </label>
              <label>
                <span>生图接口</span>
                <input value={settingsForm.image.apiUrl} onChange={(event) => updateSettingsField('image', 'apiUrl', event.target.value)} />
              </label>
              <label>
                <span>图生图 / 编辑接口</span>
                <input value={settingsForm.image.editApiUrl} onChange={(event) => updateSettingsField('image', 'editApiUrl', event.target.value)} />
              </label>
              <label>
                <span>API Key {settingsForm.image.hasApiKey ? `(${settingsForm.image.apiKeyPreview})` : ''}</span>
                <input
                  type="password"
                  value={settingsForm.image.apiKey}
                  placeholder={settingsForm.image.hasApiKey ? '已保存，留空则继续使用原 Key' : '输入图片中转 API Key'}
                  onChange={(event) => updateSettingsField('image', 'apiKey', event.target.value)}
                />
              </label>
            </section>

            <section className="settings-section">
              <h3>Codex / ChatGPT 中转</h3>
              <label>
                <span>模型 ID</span>
                <input value={settingsForm.chat.model} onChange={(event) => updateSettingsField('chat', 'model', event.target.value)} />
              </label>
              <label>
                <span>接口 Base URL</span>
                <input value={settingsForm.chat.baseUrl} onChange={(event) => updateSettingsField('chat', 'baseUrl', event.target.value)} />
              </label>
              <label>
                <span>API Key {settingsForm.chat.hasApiKey ? `(${settingsForm.chat.apiKeyPreview})` : ''}</span>
                <input
                  type="password"
                  value={settingsForm.chat.apiKey}
                  placeholder={settingsForm.chat.hasApiKey ? '已保存，留空则继续使用原 Key' : '输入文本中转 API Key'}
                  onChange={(event) => updateSettingsField('chat', 'apiKey', event.target.value)}
                />
              </label>
            </section>

            {settingsMessage && <p className="settings-message">{settingsMessage}</p>}
            <button type="submit" className="settings-save-button" disabled={isSavingSettings}>
              <Save size={16} />
              {isSavingSettings ? '保存中...' : '保存配置'}
            </button>
          </form>
        </div>
      )}

      {backupsOpen && (
        <div className="modal-shade" onMouseDown={() => setBackupsOpen(false)}>
          <section className="settings-modal backup-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="settings-modal-header">
              <div>
                <span>项目安全</span>
                <strong>备份与恢复</strong>
              </div>
              <button type="button" onClick={() => setBackupsOpen(false)} aria-label="关闭备份">
                <X size={16} />
              </button>
            </div>
            <div className="backup-toolbar">
              <button type="button" onClick={createManualBackup}>
                <Save size={15} />
                立即备份
              </button>
              <button type="button" onClick={loadWorkspaceBackups}>
                <RefreshCw size={15} />
                刷新
              </button>
            </div>
            {backupMessage && <p className="settings-message">{backupMessage}</p>}
            <div className="backup-list">
              {!workspaceBackups.length && (
                <div className="history-empty">
                  <RefreshCw size={24} />
                  <span>暂无备份。系统会自动保留最近 24 个恢复点。</span>
                </div>
              )}
              {workspaceBackups.map((backup) => (
                <article className="backup-item" key={backup.fileName}>
                  <div>
                    <strong>{new Date(backup.createdAt).toLocaleString()}</strong>
                    <span>{backup.reason === 'manual' ? '手动备份' : '自动备份'} · {formatFileSize(backup.size)}</span>
                  </div>
                  <div>
                    <button type="button" onClick={() => restoreWorkspaceBackupFile(backup)}>
                      恢复
                    </button>
                    <button type="button" className="danger" onClick={() => deleteWorkspaceBackupFile(backup)}>
                      删除
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {designLabOpen && (
        <div className="modal-shade" onMouseDown={() => setDesignLabOpen(false)}>
          <section
            className="settings-modal design-lab-modal"
            onMouseDown={(event) => event.stopPropagation()}
            onDragOver={(event) => {
              event.preventDefault()
            }}
            onDrop={(event) => {
              event.preventDefault()
              importDesignLabFiles(event.dataTransfer?.files)
            }}
          >
            <div className="settings-modal-header">
              <div>
              <span>AI Product Innovation Studio</span>
              <strong>新品设计实验室</strong>
            </div>
              <button type="button" onClick={() => setDesignLabOpen(false)} aria-label="关闭设计实验室">
                <X size={16} />
              </button>
            </div>
            <div className="design-lab-header-meta">
              <span>投喂产品样品</span>
              <span>学习设计 DNA</span>
              <span>生成设计语言</span>
              <span>输出新品方案</span>
            </div>

            <div className="design-lab-flow">
              {designLabFlowSteps.map((step, index) => (
                <div
                  key={step.label}
                  className={[
                    'design-lab-flow-step',
                    step.done ? 'done' : '',
                    step.active ? 'active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span>{index + 1}</span>
                  <strong>{step.label}</strong>
                </div>
              ))}
            </div>

            <div className="design-lab-layout">
              <section className="design-lab-assets">
                <div className="design-lab-column-head">
                  <span>01</span>
                  <div>
                    <strong>样品资料库</strong>
                    <p>投喂已有产品、竞品、材质、包装或细节参考，用来学习设计 DNA。</p>
                  </div>
                </div>
                <button type="button" className="design-lab-upload" onClick={() => designLabInputRef.current?.click()}>
                  <FileUp size={18} />
                  <strong>导入产品样品</strong>
                  <span>支持多张拖入，系统会学习结构、材质、配色、工艺和设计思路</span>
                </button>
                <div className="design-lab-thumb-grid">
                  {!designLabItems.length && (
                    <div className="design-lab-empty">
                      <Image size={24} />
                      <span>先放入产品图，系统会学习设计元素、结构逻辑、材质工艺和品牌气质。</span>
                    </div>
                  )}
                  {designLabItems.map((item) => (
                    <article className="design-lab-thumb" key={item.id}>
                      {item.imageUrl ? <img src={item.imageUrl} alt={item.name} /> : <Image size={22} />}
                      <div>
                        <strong>{item.name}</strong>
                        <span>{item.status}</span>
                      </div>
                      <button
                        type="button"
                        aria-label="移除图片"
                        onClick={() => setDesignLabItems((items) => items.filter((current) => current.id !== item.id))}
                      >
                        <X size={14} />
                      </button>
                      {item.error && <p>{item.error}</p>}
                    </article>
                  ))}
                </div>
                <div className="design-lab-knowledge-head">
                  <div>
                    <strong>产品知识库</strong>
                    <span>{productKnowledgeBase.length ? `${enabledProductKnowledge.length}/${productKnowledgeBase.length} 个 DNA 已启用` : '投喂并学习后自动沉淀'}</span>
                  </div>
                  {productKnowledgeBase.length > 0 && (
                    <button type="button" onClick={() => setProductKnowledgeBase([])}>
                      清空
                    </button>
                  )}
                </div>
                <div className="product-knowledge-list">
                  {!productKnowledgeBase.length && (
                    <div className="product-knowledge-empty">
                      系统会长期保存产品类别、造型语言、材质工艺、商业定位和禁改边界，后续新品设计会自动调用。
                    </div>
                  )}
                  {productKnowledgeBase.slice(0, 12).map((entry) => (
                    <article className={['product-knowledge-card', entry.enabled === false ? 'muted' : ''].filter(Boolean).join(' ')} key={entry.id}>
                      {entry.imageUrl ? <img src={entry.imageUrl} alt={entry.name} /> : <Sparkles size={18} />}
                      <div>
                        <strong>{entry.name}</strong>
                        <span>{[entry.category, ...(entry.businessTags || []).slice(0, 2)].filter(Boolean).join(' · ')}</span>
                        <p>{(entry.tags || []).slice(0, 5).join(' / ')}</p>
                      </div>
                      <button
                        type="button"
                        title={entry.enabled === false ? '启用知识' : '停用知识'}
                        onClick={() =>
                          setProductKnowledgeBase((items) =>
                            items.map((item) => (item.id === entry.id ? { ...item, enabled: item.enabled === false } : item)),
                          )
                        }
                      >
                        {entry.enabled === false ? <Plus size={13} /> : <Check size={13} />}
                      </button>
                      <button
                        type="button"
                        title="删除知识"
                        onClick={() => setProductKnowledgeBase((items) => items.filter((item) => item.id !== entry.id))}
                      >
                        <X size={13} />
                      </button>
                    </article>
                  ))}
                </div>
              </section>

              <section className="design-lab-workbench">
                <div className="design-lab-column-head">
                  <span>02</span>
                  <div>
                    <strong>新品设计任务台</strong>
                    <p>告诉系统你想做什么产品、给谁、表达什么情绪，系统会把它转成可执行设计语言。</p>
                  </div>
                </div>
                <label>
                  <span>新品设计方向 / 寓意 / 目标人群</span>
                  <textarea
                    value={designLabBrief}
                    placeholder="例如：情侣对戒，蝴蝶兰寓意，送给恋人的纪念日礼物，想表达陪伴、承诺和情绪价值，风格轻奢日常但要有高级设计语言。"
                    onChange={(event) => setDesignLabBrief(event.target.value)}
                  />
                </label>
                <div className="design-lab-section-title">
                  <strong>商业设计方向</strong>
                  <span>选你要的结果，内部方法由系统自动处理。</span>
                </div>
                <div className="design-lab-direction-grid" aria-label="产品设计任务方向">
                  {productDesignLabDirectionOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={option.value === designLabDirection ? 'active' : ''}
                      onClick={() => setDesignLabDirection(option.value)}
                    >
                      <strong>{option.label}</strong>
                      <span>{option.description}</span>
                    </button>
                  ))}
                </div>
                <div className="design-lab-section-title">
                  <strong>常用语义标签</strong>
                  <span>点一下补充到上面的设计方向里。</span>
                </div>
                <div className="design-lab-intent-chips" aria-label="产品设计语义标签">
                  {designLabBriefChips.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => appendDesignLabBriefChip(item.text)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="design-lab-actions">
                  <select
                    className="design-lab-count"
                    value={designLabOutputCount}
                    disabled={isDesignLabRunning || isDesignLabGenerating}
                    onChange={(event) => setDesignLabOutputCount(normalizeImageBatchCount(event.target.value))}
                    aria-label="实验室生成数量"
                  >
                    {[1, 3, 5, 7, 9].map((count) => (
                      <option key={count} value={count}>
                        {count} 张
                      </option>
                    ))}
                  </select>
                  <button type="button" onClick={generateDesignLabOutputs} disabled={isDesignLabGenerating || isDesignLabRunning || !hasDesignLabSeed}>
                    <WandSparkles size={16} />
                    {isDesignLabGenerating ? '生成中...' : '开始新品设计'}
                  </button>
                  <button type="button" onClick={analyzeProductDesignLab} disabled={isDesignLabRunning || !hasDesignLabSeed}>
                    <Sparkles size={16} />
                    {isDesignLabRunning ? '学习中...' : '只生成设计策略'}
                  </button>
                  <button type="button" onClick={createDesignLabWorkflow} disabled={!hasDesignLabSeed && !designLabReport.trim()}>
                    <Plus size={16} />
                    生成新品工作流
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => {
                      setDesignLabItems([])
                      setDesignLabReport('')
                      setDesignLabTrendData(null)
                      setDesignLabResults([])
                      setDesignLabProgress(null)
                      setDesignLabStatus('')
                    }}
                  >
                    <Trash2 size={16} />
                    清空
                  </button>
                </div>

                {designLabStatus && <p className="settings-message">{designLabStatus}</p>}
                {designLabProgress && (
                  <div className="task-progress-box design-lab-progress">
                    <div className="task-progress-head">
                      <strong>实验室生成进度</strong>
                      <span>{`${designLabProgress.current}/${designLabProgress.total}`}</span>
                    </div>
                    <div className="task-progress-track">
                      <span
                        style={{
                          width: `${Math.round((Math.min(designLabProgress.current, designLabProgress.total) / Math.max(designLabProgress.total, 1)) * 100)}%`,
                        }}
                      />
                    </div>
                    <p>{designLabProgress.status}</p>
                  </div>
                )}
              </section>

              <section className="design-lab-output-panel">
                <div className="design-lab-column-head">
                  <span>03</span>
                  <div>
                    <strong>新品方案输出</strong>
                    <p>新品概念图、设计语言、结构寓意和可复用提示词集中归档。</p>
                  </div>
                </div>
                {latestDesignLabResult ? (
                  <div className="design-lab-featured-output">
                    <button
                      type="button"
                      onClick={() =>
                        setImagePreview({
                          url: latestDesignLabResult.imageUrl,
                          name: latestDesignLabResult.title,
                        })
                      }
                    >
                      <img src={latestDesignLabResult.imageUrl} alt={latestDesignLabResult.title} />
                      <span>{latestDesignLabResult.title}</span>
                    </button>
                    {latestDesignLabResult.conceptBlueprint && (
                      <DesignConceptSummary concept={latestDesignLabResult.conceptBlueprint} />
                    )}
                  </div>
                ) : (
                  <div className="design-lab-featured-empty">
                    <Image size={28} />
                    <strong>等待生成新品概念</strong>
                    <span>完成后这里会展示最新一张新品设计图。</span>
                  </div>
                )}
                <div className="design-lab-results">
                  {!designLabResults.length && (
                    <div className="design-lab-result-empty">新品概念图会在这里显示，可双击预览、下载或打开本地目录。</div>
                  )}
                  {designLabResults.map((item) => (
                    <article className="design-lab-result-card" key={item.id}>
                      <button
                        type="button"
                        onDoubleClick={() =>
                          setImagePreview({
                            url: item.imageUrl,
                            name: item.title,
                          })
                        }
                        onClick={() =>
                          setImagePreview({
                            url: item.imageUrl,
                            name: item.title,
                          })
                        }
                      >
                        <img src={item.imageUrl} alt={item.title} />
                        <span>{item.title}</span>
                      </button>
                      {item.conceptBlueprint && (
                        <small className="design-lab-result-meaning">{item.conceptBlueprint.name} · {item.conceptBlueprint.meaning}</small>
                      )}
                      <button
                        type="button"
                        className="design-lab-learn-result"
                        onClick={() => {
                          const conceptEntry = buildGeneratedConceptKnowledgeEntry({
                            result: item,
                            brief: designLabBrief,
                            report: designLabReport,
                          })
                          setProductKnowledgeBase((entries) => mergeProductKnowledgeBase(entries, [conceptEntry]))
                          setDesignLabStatus('已把这张新品概念加入产品知识库')
                        }}
                      >
                        加入知识库
                      </button>
                    </article>
                  ))}
                </div>
                <textarea
                  className="design-lab-report"
                  value={designLabReport}
                  placeholder="这里会沉淀样品 DNA、核心寓意、符号母题、结构规则、材质工艺、礼赠卖点、生成提示词和负向约束。"
                  onChange={(event) => setDesignLabReport(event.target.value)}
                />
              </section>
            </div>
          </section>
        </div>
      )}

      {commercialStructureOpen && selectedImageNode && (
        <div className="modal-shade" onMouseDown={() => setCommercialStructureOpen(false)}>
          <section className="commercial-structure-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="settings-modal-header">
              <div>
                <span>商业级提示词结构</span>
                <strong>选择生成用途</strong>
              </div>
              <button type="button" onClick={() => setCommercialStructureOpen(false)} aria-label="关闭商业结构">
                <X size={16} />
              </button>
            </div>
            <div className="commercial-structure-grid">
              {commercialStructureOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  disabled={isSelectedImageOptimizing}
                  onClick={() => applyImageTaskTemplate(option.value)}
                >
                  <strong>{option.label}</strong>
                  <span>{option.description}</span>
                </button>
              ))}
            </div>
            <p className="commercial-structure-note">
              {isSelectedImageOptimizing
                ? '正在调用 gpt-5.5 根据所选商业场景优化补全提示词...'
                : '选择后会调用 gpt-5.5，基于你现有原文、当前任务模式和参考图约束生成专业提示词；不会直接生成图片。'}
            </p>
          </section>
        </div>
      )}

      {imagePreview && (
        <div
          className="image-preview-modal"
          onMouseDown={() => {
            setImagePreview(null)
            setPreviewPan({ x: 0, y: 0 })
            setIsPreviewSpaceDown(false)
            setIsPreviewDragging(false)
            previewDragRef.current = null
          }}
        >
          <div
            className="image-preview-stage"
            onMouseDown={(event) => event.stopPropagation()}
            onWheel={(event) => {
              event.preventDefault()
              setPreviewZoom((zoom) => {
                const next = event.deltaY < 0 ? zoom + 0.12 : zoom - 0.12
                return Math.min(4, Math.max(0.25, Number(next.toFixed(2))))
              })
            }}
          >
            <div className="image-preview-toolbar">
              <div>
                <strong>{imagePreview.name}</strong>
                <span>
                  {Math.round(previewZoom * 100)}%
                  {isPreviewSpaceDown ? ' · 空格拖动' : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewZoom(1)
                  setPreviewPan({ x: 0, y: 0 })
                }}
                title="重置视图"
                aria-label="重置视图"
              >
                <RefreshCw size={16} />
              </button>
              <button
                type="button"
                onClick={openPreviewImageFolder}
                title="打开本地图片存储目录"
                aria-label="打开本地图片存储目录"
              >
                <FolderOpen size={16} />
                打开目录
              </button>
              <button type="button" onClick={downloadPreviewImage} title="下载图片" aria-label="下载图片">
                <Download size={16} />
                下载
              </button>
              <button type="button" onClick={() => setImagePreview(null)} title="关闭" aria-label="关闭">
                <X size={16} />
              </button>
            </div>
            <div
              className={[
                'image-preview-scroll',
                isPreviewSpaceDown ? 'space-pan' : '',
                isPreviewDragging ? 'dragging' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onMouseDown={(event) => {
                if (!isPreviewSpaceDown || event.button !== 0) return
                event.preventDefault()
                setIsPreviewDragging(true)
                previewDragRef.current = {
                  startX: event.clientX,
                  startY: event.clientY,
                  originX: previewPan.x,
                  originY: previewPan.y,
                }
              }}
            >
              <img
                src={imagePreview.url}
                alt={imagePreview.prompt || imagePreview.name}
                draggable={false}
                style={{
                  transform: `translate(${previewPan.x}px, ${previewPan.y}px) scale(${previewZoom})`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {selectedImageNode && imagePanelStyle && !isAnyNodeDragging && (
        <section
          className={[
            'image-gen-panel image-gen-panel-attached',
            isImagePanelExpanded ? 'expanded' : '',
            upstreamReferenceImages.length ? 'has-reference-strip' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          style={{
            left: imagePanelStyle.left,
            top: imagePanelStyle.top,
            width: imagePanelStyle.width,
            maxHeight: imagePanelStyle.maxHeight,
          }}
          data-placement={imagePanelStyle.placement}
        >
          <div className="image-console-toolbar">
            <button
              type="button"
              className="image-optimize-btn"
              disabled={isSelectedImageOptimizing || isSelectedImageGenerating || isSelectedImageReversing || (!imagePrompt.trim() && !upstreamImagePrompt.trim())}
              onClick={optimizeImagePrompt}
              title="使用 GPT-5.5 优化提示词"
              aria-label="使用 GPT-5.5 优化提示词"
            >
              <WandSparkles size={15} />
              {isSelectedImageOptimizing ? '优化中...' : '优化提示词'}
            </button>
            <button
              type="button"
              className="image-optimize-btn commercial-template-btn"
              disabled={isSelectedImageGenerating || isSelectedImageReversing || isSelectedImageOptimizing}
              onClick={() => setCommercialStructureOpen(true)}
              title="按当前任务模式生成商业级提示词结构"
              aria-label="商业级提示词结构"
            >
              <Sparkles size={15} />
              商业结构
            </button>
            {selectedImageNode.data.imageUrl && (
              <button
                type="button"
                className="image-reverse-btn image-reverse-toolbar-btn"
                disabled={isSelectedImageReversing || isSelectedImageGenerating}
                onClick={reverseImagePrompt}
              >
                <Focus size={15} />
                {isSelectedImageReversing ? '反推中...' : '反推提示词'}
              </button>
            )}
            <span className={effectiveReferenceImagePayload.length ? 'image-mode-chip active' : 'image-mode-chip'}>
              {imageTaskModeOptions.find((option) => option.value === imageTaskMode)?.label ||
                selectedImageNode.data.taskPlan?.label ||
                (effectiveReferenceImagePayload.length ? '\u667a\u80fd\u7f16\u8f91' : '\u6587\u672c\u751f\u56fe')}
            </span>
            <button
              type="button"
              className="image-console-expand"
              onClick={() => updateSelectedImageControl({ panelExpanded: !isImagePanelExpanded })}
              title="展开面板"
              aria-label="展开面板"
            >
              <Expand size={15} />
            </button>
          </div>
          <label className="field image-prompt-field">
            <textarea
              value={imagePrompt}
              rows={isImagePanelExpanded ? 5 : 3}
              onChange={(event) => updateSelectedImageControl({ controlPrompt: event.target.value })}
              placeholder="描述任何你想要生成的内容"
            />
          </label>
          {!imagePrompt.trim() && upstreamImagePrompt && (
            <div className="upstream-prompt-note">已使用上游文本节点内容作为生图描述</div>
          )}
          {upstreamReferenceImages.length > 0 && (
            <div className="reference-preview-list" aria-label="\u53c2\u8003\u56fe\u9884\u89c8">
              {upstreamReferenceImages.map((reference, index) => (
                <div className="reference-preview-card" key={reference.nodeId}>
                  <div className="reference-preview-thumbline">
                    <img src={reference.imageUrl} alt={`\u53c2\u8003\u56fe ${index + 1}`} />
                    <div className="reference-preview-title">
                      <strong>{`\u53c2\u8003\u56fe ${index + 1}`}</strong>
                      {reference.name && <span>{reference.name}</span>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="task-mode-strip" aria-label="商业生成任务模式">
            {imageTaskModeOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                className={option.value === imageTaskMode ? 'active' : ''}
                onClick={() => updateSelectedImageControl({ controlTaskMode: option.value })}
                title={option.hint}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="image-panel-controls">
            <div className="image-console-meta">
              <span className="model-pill">
                <Sparkles size={14} />
                GPT Image2
              </span>
              <span className="control-divider" />
              <select
                value={imageSize}
                onChange={(event) => updateSelectedImageControl({ controlSize: event.target.value })}
                aria-label="图片尺寸"
                title="图片尺寸"
              >
                {imageSizeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}{option.platform ? ` · ${option.platform}` : ''}
                  </option>
                ))}
              </select>
              <select
                value={safeImageQuality}
                onChange={(event) => updateSelectedImageControl({ controlQuality: normalizeImageQuality(event.target.value) })}
                aria-label="图片质量"
                title="图片质量"
                autoComplete="off"
              >
                {imageQualityOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
                <option value="quality" hidden>
                  高质量
                </option>
                <option value="质量" hidden>
                  高质量
                </option>
                <option value="高的" hidden>
                  高质量
                </option>
              </select>
              <select
                value={imageBatchCount}
                onChange={(event) => updateSelectedImageControl({ controlBatchCount: normalizeImageBatchCount(event.target.value) })}
                aria-label="生成数量"
                title="生成数量"
              >
                {[1, 3, 5, 7, 9].map((count) => (
                  <option key={count} value={count}>
                    {count} 张
                  </option>
                ))}
              </select>
            </div>
            {selectedImageNode.data.error && (
              <p className="image-gen-error">{selectedImageNode.data.error}</p>
            )}
            <div className="image-action-buttons">
              <button
                type="button"
                className="image-generate-btn"
                disabled={!effectiveImagePrompt || isSelectedImageGenerating || isSelectedImageReversing || isSelectedImageOptimizing}
                onClick={generateImageNode}
              >
                <WandSparkles size={17} />
                {isSelectedImageGenerating ? '生成中...' : imageBatchCount > 1 ? `生成 ${imageBatchCount} 张` : '生成'}
              </button>
            </div>
          </div>
        </section>
      )}

      {selectedTextNode && textPanelStyle && !isAnyNodeDragging && (
        <section
          className={[
            'text-gen-panel text-gen-panel-attached',
            isTextPanelExpanded ? 'expanded' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          style={{
            left: textPanelStyle.left,
            top: textPanelStyle.top,
            width: textPanelStyle.width,
            maxHeight: textPanelStyle.maxHeight,
          }}
          data-placement={textPanelStyle.placement}
        >
          <div className="text-console-toolbar">
            <button
              type="button"
              className="image-console-expand"
              onClick={() => updateSelectedTextControl({ panelExpanded: !isTextPanelExpanded })}
              title="展开面板"
              aria-label="展开面板"
            >
              <Expand size={15} />
            </button>
          </div>
          <label className="field text-prompt-field">
            <textarea
              value={textPrompt}
              rows={isTextPanelExpanded ? 5 : 3}
              onChange={(event) => updateSelectedTextControl({ controlPrompt: event.target.value })}
              placeholder="描述任何你想要生成的文本内容"
            />
          </label>
          <div className="text-panel-controls">
            <div className="image-console-meta">
              <span className="model-pill">
                <Type size={14} />
                GPT-5.5
              </span>
            </div>
            {selectedTextNode.data.error && (
              <p className="text-gen-error">{selectedTextNode.data.error}</p>
            )}
            <button
              type="button"
              className="text-generate-btn"
              disabled={!textPrompt.trim() || isSelectedTextGenerating}
              onClick={generateTextNode}
            >
              <WandSparkles size={17} />
              {isSelectedTextGenerating ? '生成中...' : '生成文本'}
            </button>
          </div>
        </section>
      )}

      {historyOpen && (
        <section className="history-panel" aria-label="历史生成内容">
          <div className="history-panel-head">
            <div>
              <span>生成历史</span>
              <strong>{generationHistory.length ? `${generationHistory.length} 条内容` : '暂无内容'}</strong>
            </div>
            <button type="button" onClick={() => setHistoryOpen(false)} aria-label="关闭历史">
              <X size={17} />
            </button>
          </div>
          <div className="history-list">
            {!generationHistory.length && (
              <div className="history-empty">
                <History size={24} />
                <span>生成图片或文本后会自动保存在这里</span>
              </div>
            )}
            {generationHistory.map((item) => {
              const canApply =
                selectedNode &&
                ((item.type === 'image' && ['image', 'editor', 'upload'].includes(selectedNode.data.nodeType)) ||
                  (item.type === 'text' && selectedNode.data.nodeType === 'text'))
              return (
                <article className="history-item" key={item.id}>
                  <div className="history-preview">
                    {item.type === 'image' && item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.title || '历史图片'} />
                    ) : (
                      <Type size={22} />
                    )}
                  </div>
                  <div className="history-content">
                    <div className="history-meta">
                      <strong>{item.title || (item.type === 'image' ? '图片生成' : '文本生成')}</strong>
                      <span>{new Date(item.createdAt).toLocaleString()}</span>
                    </div>
                    <p>{item.type === 'image' ? item.prompt || item.result : item.result}</p>
                    <div className="history-actions">
                      <button type="button" onClick={() => addHistoryItemToCanvas(item)}>
                        放入画布
                      </button>
                      <button type="button" disabled={!canApply} onClick={() => applyHistoryItemToSelectedNode(item)}>
                        应用到当前节点
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
          {generationHistory.length > 0 && (
            <button type="button" className="history-clear" onClick={clearGenerationHistory}>
              清空历史
            </button>
          )}
        </section>
      )}

      {selectedEdge && (
        <div className="edge-float">
          <span>连线已选中</span>
          <button
            type="button"
            onClick={() => {
              snapshot()
              setEdges((items) => items.filter((edge) => edge.id !== selectedEdge.id))
              setSelectedEdgeId(null)
            }}
          >
            <Trash2 size={15} />
            删除
          </button>
        </div>
      )}

      {ecommerceOpen && (
        <div className="modal-shade" onMouseDown={() => setEcommerceOpen(false)}>
          <section className="settings-modal ecommerce-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="settings-modal-header">
              <div><span>电商视觉工坊</span><strong>一站式电商图片生成</strong></div>
              <button type="button" onClick={() => setEcommerceOpen(false)}><X size={16} /></button>
            </div>
            <div className="ecommerce-tabs">
              {[
                { id: 'detail-suite', label: '详情套图', icon: LayoutGrid },
                { id: 'ugc-social', label: '买家秀种草', icon: User },
                { id: 'model-scene', label: '模特&场景', icon: Camera },
                { id: 'main-image', label: '主图优化', icon: Image },
                { id: 'selling-point', label: '卖点标注', icon: Tag },
                { id: 'video-cover', label: '视频封面', icon: Play },
              ].map((tab) => (
                <button key={tab.id} type="button" className={ecommerceActiveTab === tab.id ? 'active' : ''} onClick={() => setEcommerceActiveTab(tab.id)}>
                  <tab.icon size={14} />{tab.label}
                </button>
              ))}
            </div>
            <div className="ecommerce-panel">
              {ecommerceActiveTab === 'detail-suite' && (
                <div className="ecommerce-detail-suite">
                  {/* ── Config Panel ── */}
                  <div className="ds-config-panel">
                    <div className="ds-section-title"><LayoutGrid size={16} /><strong>详情套图</strong><span className="ds-badge">4步AI引擎</span></div>

                    {/* Product upload */}
                    <div className="ds-upload-card" onClick={() => { uploadTargetRef.current = '__detail-suite__'; uploadInputRef.current?.click() }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files?.[0]; if (file) readFileAsDataUrl(file).then((url) => readImageDimensions(url).then(({ width, height }) => setDetailSuiteProductImage({ url, width, height, name: file.name }))) }}>
                      {detailSuiteProductImage ? (
                        <div className="ds-product-preview"><img src={detailSuiteProductImage.url} alt="产品图" /><span className="ds-change-hint">点击更换产品图</span></div>
                      ) : (
                        <div className="ds-upload-placeholder"><FileUp size={22} /><span>上传产品图</span><small>或拖入图片</small></div>
                      )}
                    </div>

                    {/* Description */}
                    <label className="ds-field">
                      <span>产品描述 <small>（可选·帮助AI理解产品）</small></span>
                      <textarea value={detailSuiteBrief} onChange={(e) => setDetailSuiteBrief(e.target.value)} placeholder="描述产品卖点、目标人群、品牌定位..." rows={2} />
                    </label>

                    {/* Reference upload */}
                    <label className="ds-field">
                      <span>参考详情页 <small>（可选·上传竞品截图借鉴布局）</small></span>
                    </label>
                    <div className="ds-reference-zone">
                      {detailSuiteReferences.length > 0 ? (
                        <div className="ds-ref-thumbs">
                          {detailSuiteReferences.map((ref, i) => (
                            <div key={i} className="ds-ref-thumb">
                              <img src={ref.url} alt={'参考' + (i + 1)} />
                              <button className="ds-ref-remove" onClick={() => setDetailSuiteReferences((prev) => prev.filter((_, j) => j !== i))}><X size={10} /></button>
                            </div>
                          ))}
                          {detailSuiteReferences.length < 10 && (
                            <div className="ds-ref-thumb ds-ref-add" onClick={() => { uploadTargetRef.current = '__detail-refs__'; uploadInputRef.current?.click() }}><Plus size={16} /></div>
                          )}
                        </div>
                      ) : (
                        <div className="ds-ref-empty" onClick={() => { uploadTargetRef.current = '__detail-refs__'; uploadInputRef.current?.click() }}>
                          <FileUp size={14} /><span>上传参考详情页截图</span>
                        </div>
                      )}
                    </div>

                    {/* Generate button */}
                    <button
                      className="ds-generate-btn"
                      disabled={isDetailSuiteGenerating || !detailSuiteProductImage}
                      onClick={generateDetailSuite}
                    >
                      <WandSparkles size={16} />
                      {isDetailSuiteGenerating ? '生成中...' : '开始生成详情套图'}
                    </button>

                    {/* Template quick actions */}
                    {detailSuiteDesignPlan && !isDetailSuiteGenerating && (
                      <div className="ds-template-actions">
                        <button className="ds-tpl-btn" onClick={() => {
                          const name = prompt('模板名称：', detailSuiteDesignPlan.productPositioning?.slice(0, 30) || '未命名')
                          if (name) saveDesignTemplate(name, { designPlan: detailSuiteDesignPlan, dna: detailSuiteDNA, review: detailSuiteReview, savedAt: Date.now() })
                        }}><Save size={13} />保存模板</button>
                        <select className="ds-tpl-select" value="" onChange={(e) => {
                          if (!e.target.value) return
                          const tpl = loadDesignTemplates().find(t => t.name === e.target.value)
                          if (tpl) {
                            setDetailSuiteDesignPlan(tpl.data.designPlan)
                            setDetailSuiteDNA(tpl.data.dna)
                            setDetailSuiteReview(tpl.data.review)
                            setCollabStatus('已加载模板：' + tpl.name)
                          }
                        }}>
                          <option value="">加载模板...</option>
                          {loadDesignTemplates().map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
                        </select>
                      </div>
                    )}

                    {/* Progress steps */}
                    {isDetailSuiteGenerating && (
                      <div className="ds-progress">
                        <div className="ds-progress-steps">
                          {[
                            { num: 1, label: '设计元素分析', icon: '🔍' },
                            { num: 2, label: '详情页方案', icon: '📋' },
                            { num: 3, label: '设计审查', icon: '✅' },
                            { num: 4, label: '逐页出图', icon: '🎨' },
                          ].map((s, i) => (
                            <div key={s.num} className={'ds-step' + (detailSuiteProgress.step > i ? ' done' : detailSuiteProgress.step === i ? ' active' : '')}>
                              <span className="ds-step-dot">{detailSuiteProgress.step > i ? '✓' : s.icon}</span>
                              <span className="ds-step-label">{s.label}</span>
                            </div>
                          ))}
                        </div>
                        {detailSuiteProgress.pageTotal > 0 && (
                          <div className="ds-page-progress">
                            <div className="ds-page-bar" style={{ width: Math.round(detailSuiteProgress.pageCurrent / detailSuiteProgress.pageTotal * 100) + '%' }} />
                            <span>{detailSuiteProgress.pageCurrent}/{detailSuiteProgress.pageTotal} 页</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Reference analysis card */}
                    {detailSuiteRefAnalysis && (
                      <div className="ds-ref-analysis-card">
                        <div className="ds-dna-title">📊 参考详情页分析</div>
                        <div className="ds-dna-grid">
                          {detailSuiteRefAnalysis.overallStyle && <div className="ds-dna-item"><span>整体风格</span><strong>{detailSuiteRefAnalysis.overallStyle}</strong></div>}
                          {detailSuiteRefAnalysis.colorSystem && <div className="ds-dna-item"><span>色彩规律</span><strong>{detailSuiteRefAnalysis.colorSystem}</strong></div>}
                          {detailSuiteRefAnalysis.spacingSystem && <div className="ds-dna-item"><span>间距规律</span><strong>{detailSuiteRefAnalysis.spacingSystem}</strong></div>}
                          {detailSuiteRefAnalysis.replicationGuide && <div className="ds-dna-item"><span>复刻指南</span><strong>{detailSuiteRefAnalysis.replicationGuide}</strong></div>}
                        </div>
                      </div>
                    )}

                    {/* Knowledge base — always visible */}
                    <div className="ds-ref-kb">
                      <div className="ds-dna-title">📚 参考知识库 ({refKnowledgeBase.length})</div>

                      {/* Independent feed: analyze ref images → save to KB without generating */}
                      <div className="ds-kb-feed">
                        <div
                          className="ds-kb-feed-zone"
                          onClick={() => { uploadTargetRef.current = '__detail-refs__'; uploadInputRef.current?.click() }}
                        >
                          {detailSuiteReferences.length > 0 ? (
                            <span className="ds-kb-feed-count">已选 {detailSuiteReferences.length} 张参考图</span>
                          ) : (
                            <span>📎 点击上传参考图投喂知识库</span>
                          )}
                        </div>
                        {detailSuiteReferences.length > 0 && (
                          <button
                            className="ds-kb-feed-btn"
                            disabled={isFeedingKB}
                            onClick={feedKnowledgeBase}
                          >
                            {isFeedingKB ? '分析中...' : '投喂分析'}
                          </button>
                        )}
                      </div>

                      {refKnowledgeBase.length === 0 ? (
                        <p className="ds-kb-empty">上传参考详情页并成功分析后，分析结果会自动存入知识库。积累越多，AI 推荐越精准。</p>
                      ) : (
                        <>
                          {/* Auto-match recommendations */}
                          {detailSuiteDNA && (() => {
                            const matches = matchKnowledgeCards({
                              productDNA: detailSuiteDNA,
                              userBrief: detailSuiteBrief,
                              limit: 3,
                            })
                            if (!matches.length) return null
                            return (
                              <div className="ds-kb-matches">
                                <span className="ds-kb-subtitle">🎯 推荐匹配</span>
                                {matches.map(card => (
                                  <div key={card.id} className="ds-kb-match-item" onClick={() => {
                                    setDetailSuiteRefAnalysis(card.analysis)
                                    recordCardUsage(card.id)
                                    setRefKnowledgeBase(loadKnowledgeBase())
                                    setCollabStatus('已引用参考知识：' + card.name)
                                  }}>
                                    <span className="ds-kb-match-name">{card.name}</span>
                                    <span className="ds-kb-match-tags">{(card.tags || []).slice(0, 3).map(t => <i key={t}>{t}</i>)}</span>
                                    <span className="ds-kb-match-stars">{'★'.repeat(card.rating || 0)}{'☆'.repeat(5 - (card.rating || 0))}</span>
                                  </div>
                                ))}
                              </div>
                            )
                          })()}

                          {/* Card list — browse all saved cards */}
                          <div className="ds-kb-card-list">
                            <span className="ds-kb-subtitle">📋 已存卡片</span>
                            {refKnowledgeBase.map(card => (
                              <div key={card.id} className="ds-kb-card-item">
                                <div className="ds-kb-card-header" onClick={() => setKbExpandedCard(kbExpandedCard === card.id ? null : card.id)}>
                                  <span className="ds-kb-card-name">{card.name}</span>
                                  <span className="ds-kb-card-tags">{(card.tags || []).slice(0, 4).map(t => <i key={t}>{t}</i>)}</span>
                                  <span className="ds-kb-card-meta">{new Date(card.savedAt).toLocaleDateString()} · 用{card.useCount || 0}次</span>
                                  <span className="ds-kb-card-stars" onClick={(e) => { e.stopPropagation(); }}>
                                    {[1,2,3,4,5].map(s => (
                                      <span key={s} style={{ cursor: 'pointer', color: s <= (card.rating || 0) ? '#fbbf24' : 'rgba(255,255,255,0.15)' }}
                                        onClick={(e2) => { e2.stopPropagation(); updateCardRating(card.id, s); setRefKnowledgeBase(loadKnowledgeBase()) }}
                                      >★</span>
                                    ))}
                                  </span>
                                  <button className="ds-kb-card-del" onClick={(e) => { e.stopPropagation(); deleteKnowledgeCard(card.id); setRefKnowledgeBase(loadKnowledgeBase()); setKbExpandedCard(null) }}>×</button>
                                </div>
                                {kbExpandedCard === card.id && (
                                  <div className="ds-kb-card-detail">
                                    {card.analysis?.overallStyle && <div className="ds-kb-detail-row"><span>风格</span><strong>{card.analysis.overallStyle}</strong></div>}
                                    {card.analysis?.colorSystem && <div className="ds-kb-detail-row"><span>色彩</span><strong>{card.analysis.colorSystem}</strong></div>}
                                    {card.analysis?.spacingSystem && <div className="ds-kb-detail-row"><span>间距</span><strong>{card.analysis.spacingSystem}</strong></div>}
                                    {card.analysis?.typographyPattern && <div className="ds-kb-detail-row"><span>字体</span><strong>{card.analysis.typographyPattern}</strong></div>}
                                    {card.analysis?.decorationPattern && <div className="ds-kb-detail-row"><span>装饰</span><strong>{card.analysis.decorationPattern}</strong></div>}
                                    {card.analysis?.photographyStyle && <div className="ds-kb-detail-row"><span>摄影</span><strong>{(() => { const v = card.analysis.photographyStyle; return typeof v === 'string' ? v : Object.entries(v || {}).map(([k,val]) => k + '：' + (typeof val === 'string' ? val : JSON.stringify(val))).join('；'); })()}</strong></div>}
                                    {card.analysis?.designSystem && <div className="ds-kb-detail-row"><span>设计系统</span><strong>{(() => { const v = card.analysis.designSystem; return typeof v === 'string' ? v : Object.entries(v || {}).map(([k,val]) => k + '：' + (typeof val === 'string' ? val : JSON.stringify(val))).join('；'); })()}</strong></div>}
                                    {card.analysis?.visualIdentity && <div className="ds-kb-detail-row"><span>品牌身份</span><strong>{(() => { const v = card.analysis.visualIdentity; return typeof v === 'string' ? v : Object.entries(v || {}).map(([k,val]) => k + '：' + (typeof val === 'string' ? val : JSON.stringify(val))).join('；'); })()}</strong></div>}
                                    {card.analysis?.narrativeArc && <div className="ds-kb-detail-row"><span>说服逻辑</span><strong>{card.analysis.narrativeArc}</strong></div>}
                                    {card.analysis?.replicationGuide && <div className="ds-kb-detail-row"><span>复刻</span><strong>{card.analysis.replicationGuide}</strong></div>}
                                    {(card.analysis?.pageMapping || []).length > 0 && (
                                      <div className="ds-kb-detail-row"><span>逐屏</span><strong>{card.analysis.pageMapping.length}屏已分析</strong></div>
                                    )}
                                    <div className="ds-kb-detail-actions">
                                      <button className="ds-kb-btn" onClick={() => { setDetailSuiteRefAnalysis(card.analysis); recordCardUsage(card.id); setRefKnowledgeBase(loadKnowledgeBase()); setCollabStatus('已引用：' + card.name) }}>引用此设计</button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>

                          <div className="ds-kb-actions">
                            {refKnowledgeBase.length >= 2 && (
                              <button className="ds-kb-btn" onClick={() => setRefCompareOpen(true)}>对比卡片</button>
                            )}
                            <button className="ds-kb-btn" onClick={() => setRefBenchmarkOpen(true)}>行业基准</button>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Design DNA preview */}
                    {detailSuiteDNA && (
                      <div className="ds-dna-card">
                        <div className="ds-dna-title">🎯 设计DNA分析</div>
                        <div className="ds-dna-grid">
                          {detailSuiteDNA.material && <div className="ds-dna-item"><span>材质</span><strong>{detailSuiteDNA.material}</strong></div>}
                          {detailSuiteDNA.color && <div className="ds-dna-item"><span>色彩</span><strong>{detailSuiteDNA.color}</strong></div>}
                          {detailSuiteDNA.shape && <div className="ds-dna-item"><span>形态</span><strong>{detailSuiteDNA.shape}</strong></div>}
                          {detailSuiteDNA.style && <div className="ds-dna-item"><span>风格</span><strong>{detailSuiteDNA.style}</strong></div>}
                        </div>
                      </div>
                    )}

                    {/* Review score */}
                    {detailSuiteReview && (
                      <div className={'ds-review-badge' + (detailSuiteReview.overallScore >= 75 ? ' pass' : ' warn')}>
                        <span className="ds-review-score">{detailSuiteReview.overallScore || '?'}分</span>
                        <span className="ds-review-verdict">{detailSuiteReview.overallScore >= 75 ? '✓ 商用可行' : '⚠ 已优化'}</span>
                      </div>
                    )}
                  </div>

                  {/* ── Results Panel ── */}
                  <div className="ds-results-panel">
                    {/* Design plan summary */}
                    {detailSuiteDesignPlan && (
                      <div className="ds-plan-card">
                        <div className="ds-plan-title">📋 设计方案</div>
                        <div className="ds-plan-rows">
                          <div className="ds-plan-row"><span>定位</span><strong>{detailSuiteDesignPlan.productPositioning}</strong></div>
                          <div className="ds-plan-row"><span>风格</span><strong>{detailSuiteDesignPlan.visualStyle} · {detailSuiteDesignPlan.colorScheme?.split('，')[0] || ''}</strong></div>
                          <div className="ds-plan-row"><span>光影</span><strong>{detailSuiteDesignPlan.lightingApproach}</strong></div>
                          {detailSuiteDesignPlan.narrativeFlow && <div className="ds-plan-row"><span>叙事</span><strong>{detailSuiteDesignPlan.narrativeFlow}</strong></div>}
                        </div>
                      </div>
                    )}
                    <div className="ds-results-header">
                      <div className="ds-section-title"><Image size={16} /><strong>生成结果</strong>
                        {detailSuiteResults.filter(r => r.imageUrl).length > 0 && (
                          <span className="ds-result-count">{detailSuiteResults.filter(r => r.imageUrl).length}/{detailSuitePageBlueprint.length} 页</span>
                        )}
                      </div>
                      {detailSuiteResults.filter(r => r.imageUrl).length > 1 && (
                        <div className="ds-batch-actions">
                          <button className="ds-batch-btn" onClick={() => {
                            snapshot()
                            const readyResults = detailSuiteResults.filter(r => r.imageUrl)
                            const newNodes = readyResults.map((r, i) => {
                              const bp = detailSuitePageBlueprint.find(p => p.id === r.slot) || detailSuitePageBlueprint[0]
                              return makeNode('image', { x: 120 + (i % 3) * 340, y: 100 + Math.floor(i / 3) * 520 }, bp.label, { body: r.desc || bp.desc, imageUrl: r.imageUrl, controlPrompt: r.prompt })
                            })
                            setNodes((items) => [...items, ...newNodes])
                          }}><Plus size={12} />全部放入画布</button>
                        </div>
                      )}
                    </div>

                    <div className="ds-results-grid">
                      {detailSuitePageBlueprint.map((page) => {
                        const result = detailSuiteResults.find((r) => r.slot === page.id)
                        const hasImage = result?.imageUrl
                        const isPending = result?.pending
                        const hasError = result?.error

                        return (
                          <div key={page.id} className={'ds-result-card' + (hasImage ? ' has-image' : '') + (isPending ? ' pending' : '') + (hasError ? ' error' : '')}>
                            <div className="ds-card-index">{detailSuitePageBlueprint.findIndex(p => p.id === page.id) + 1}</div>
                            {hasImage ? (
                              <>
                              <div className="ds-card-image" onClick={() => setImagePreview({ url: result.imageUrl, name: page.label })}>
                                <img src={result.imageUrl} alt={page.label} />
                                <div className="ds-card-overlay">
                                  <button className="ds-card-action" onClick={(e) => { e.stopPropagation(); snapshot(); setNodes((items) => [...items, makeNode('image', { x: Math.random() * 300 + 120, y: Math.random() * 200 + 100 }, page.label, { body: page.desc, imageUrl: result.imageUrl, controlPrompt: result.prompt })]) }}><Plus size={12} />放入画布</button>
                                  <button className="ds-card-action" onClick={(e) => { e.stopPropagation(); const a = document.createElement('a'); a.href = result.imageUrl; a.download = page.label + '.png'; a.click() }}><Download size={12} />下载</button>
                                  <button className="ds-card-action ds-card-regen" onClick={(e) => { e.stopPropagation(); regenerateDetailPage(page) }}><RefreshCw size={12} />重生成</button>
                                </div>
                              </div>
                              {/* Variant thumbnails for A/B switching */}
                              {result.variants && result.variants.length > 1 && (
                                <div className="ds-variants-bar">
                                  {result.variants.map((v, vi) => (
                                    <div
                                      key={v.id}
                                      className={'ds-variant-thumb' + (v.imageUrl === result.imageUrl ? ' active' : '')}
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        setDetailSuiteResults(prev => prev.map(r =>
                                          r.slot === page.id ? { ...r, imageUrl: v.imageUrl, prompt: v.prompt || r.prompt } : r
                                        ))
                                      }}
                                    >
                                      <img src={v.imageUrl} alt={'变体' + (vi + 1)} />
                                      <span>V{vi + 1}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              </>
                            ) : isPending ? (
                              <div className="ds-card-loading">
                                <div className="ds-loading-spinner" />
                                <span>生成中...</span>
                              </div>
                            ) : hasError ? (
                              <div className="ds-card-error">
                                <span>生成失败</span>
                                <small>{result.error}</small>
                              </div>
                            ) : (
                              <div className="ds-card-waiting">
                                <span>{page.label}</span>
                                <small>{page.desc}</small>
                              </div>
                            )}
                            <div className="ds-card-label">{page.label}</div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}
              {ecommerceActiveTab === 'ugc-social' && (
                <div className="ecommerce-two-col">
                  <div className="ecommerce-config">
                    <div className="ecommerce-section-title"><User size={16} /><strong>种草配置</strong></div>
                    <div className="ecommerce-upload-zone" onClick={() => { uploadTargetRef.current = '__ugc__'; uploadInputRef.current?.click() }} onDragOver={(e) => { e.preventDefault() }} onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files?.[0]; if (file) readFileAsDataUrl(file).then((url) => { readImageDimensions(url).then(({ width, height }) => { setUgcProductImage({ url, width, height, name: file.name }) }) }) }}>
                      {ugcProductImage ? <img src={ugcProductImage.url} alt="产品图" /> : <><FileUp size={20} /><span>上传产品图</span></>}
                    </div>
                    <div className="ecommerce-section-title" style={{ marginTop: 12 }}><span>平台风格</span></div>
                    <div className="ecommerce-preset-grid">
                      {[{ value: 'xiaohongshu', label: '小红书', desc: '柔和滤镜·暖色调·生活方式' }, { value: 'douyin', label: '抖音', desc: '动态抓拍·高饱和·冲击力' }, { value: 'taobao', label: '淘宝买家秀', desc: '自然光·对镜自拍·真实感' }].map((p) => (<button key={p.value} type="button" className={ugcPlatform === p.value ? 'active' : ''} onClick={() => setUgcPlatform(p.value)}><strong>{p.label}</strong><span>{p.desc}</span></button>))}
                    </div>
                    <div className="ecommerce-section-title" style={{ marginTop: 12 }}><span>场景选择</span></div>
                    <div className="ecommerce-preset-grid">
                      {[{ value: 'daily', label: '日常随手拍', desc: '书桌/沙发上的自然摆放' }, { value: 'cafe', label: '咖啡厅氛围', desc: '暖光下午茶感觉' }, { value: 'outdoor', label: '户外自然光', desc: '公园/街头背景虚化' }, { value: 'home', label: '居家温馨', desc: '卧室客厅柔光窗帘' }, { value: 'travel', label: '旅行随拍', desc: '酒店/风景区氛围' }, { value: 'night', label: '夜间氛围', desc: '暖灯·夜景·朦胧感' }].map((s) => (<button key={s.value} type="button" className={ugcSceneStyle === s.value ? 'active' : ''} onClick={() => setUgcSceneStyle(s.value)}><strong>{s.label}</strong><span>{s.desc}</span></button>))}
                    </div>
                    <button type="button" className="ecommerce-generate-btn" disabled={isUgcGenerating || !ugcProductImage} onClick={generateUgcSocial}><WandSparkles size={15} />{isUgcGenerating ? '生成中...' : '生成买家秀种草套图'}</button>
                  </div>
                  <div className="ecommerce-results">
                    <div className="ecommerce-section-title"><Image size={16} /><strong>种草结果 (4张)</strong></div>
                    <div className="ecommerce-result-grid">
                      {ugcResults.map((item, i) => (<div key={i} className="ecommerce-result-card"><img src={item.imageUrl} alt={'种草' + (i+1)} onDoubleClick={() => setImagePreview({ url: item.imageUrl, name: '种草' + (i+1) })} /><span>{item.sceneLabel || '场景' + (i+1)}</span><button type="button" className="ecommerce-add-canvas-btn" onClick={() => { snapshot(); setNodes((items) => [...items, makeNode('image', { x: Math.random() * 300 + 100, y: Math.random() * 200 + 100 }, '种草' + (i+1), { body: '买家秀种草', imageUrl: item.imageUrl, controlPrompt: item.prompt })]) }}><Plus size={12} />放入画布</button></div>))}
                      {ugcResults.length === 0 && <div className="ecommerce-result-empty">点击生成按钮开始创作种草内容</div>}
                    </div>
                  </div>
                </div>
              )}
              {ecommerceActiveTab === 'model-scene' && (
                <div className="ecommerce-two-col">
                  <div className="ecommerce-config">
                    <div className="ecommerce-section-title"><Camera size={16} /><strong>场景/模特配置</strong></div>
                    <div className="ecommerce-upload-zone" onClick={() => { uploadTargetRef.current = '__modelscene__'; uploadInputRef.current?.click() }} onDragOver={(e) => { e.preventDefault() }} onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files?.[0]; if (file) readFileAsDataUrl(file).then((url) => { readImageDimensions(url).then(({ width, height }) => { setModelSceneProductImage({ url, width, height, name: file.name }) }) }) }}>
                      {modelSceneProductImage ? <img src={modelSceneProductImage.url} alt="产品图" /> : <><FileUp size={20} /><span>上传产品图</span></>}
                    </div>
                    <div className="ecommerce-section-title" style={{ marginTop: 12 }}><span>展示模式</span></div>
                    <div className="ecommerce-mode-switch">
                      {[{ value: 'scene', label: '仅场景', desc: '产品融入场景无模特' }, { value: 'model', label: '模特展示', desc: '模特佩戴/穿着产品' }, { value: 'both', label: '场景+模特', desc: '指定场景中模特展示' }].map((m) => (<button key={m.value} type="button" className={modelSceneMode === m.value ? 'active' : ''} onClick={() => setModelSceneMode(m.value)}><strong>{m.label}</strong><span>{m.desc}</span></button>))}
                    </div>
                    <div className="ecommerce-section-title" style={{ marginTop: 12 }}><span>场景预设</span></div>
                    <div className="ecommerce-preset-grid ecommerce-preset-grid-3col">
                      {[{ value: 'fashion-studio', label: '时装影棚', desc: '中性灰背景全身展示' }, { value: 'street-style', label: '街头穿搭', desc: '城市街头街拍风格' }, { value: 'nature-garden', label: '自然花园', desc: '午后阳光唯美氛围' }, { value: 'luxury-hotel', label: '高级酒店', desc: '奢华套房暖色灯光' }, { value: 'beach-resort', label: '海滩度假', desc: '明亮阳光度假氛围' }, { value: 'minimal-white', label: '极简白底', desc: '纯白背景干净利落' }].map((p) => (<button key={p.value} type="button" className={modelScenePreset === p.value ? 'active' : ''} onClick={() => setModelScenePreset(p.value)}><strong>{p.label}</strong><span>{p.desc}</span></button>))}
                    </div>
                    <label className="field"><span>自定义场景描述（可选）</span><textarea value={modelSceneTarget} onChange={(e) => setModelSceneTarget(e.target.value)} placeholder="自定义场景、模特特征、风格要求..." rows={2} /></label>
                    <button type="button" className="ecommerce-generate-btn" disabled={isModelSceneGenerating || !modelSceneProductImage} onClick={generateModelScene}><WandSparkles size={15} />{isModelSceneGenerating ? '生成中...' : '生成场景图'}</button>
                  </div>
                  <div className="ecommerce-results">
                    <div className="ecommerce-section-title"><Image size={16} /><strong>生成结果 (4张)</strong></div>
                    <div className="ecommerce-result-grid">
                      {modelSceneResults.map((item, i) => (<div key={i} className="ecommerce-result-card"><img src={item.imageUrl} alt={'场景' + (i+1)} onDoubleClick={() => setImagePreview({ url: item.imageUrl, name: '场景' + (i+1) })} /><span>{item.variantLabel || '版本' + (i+1)}</span><button type="button" className="ecommerce-add-canvas-btn" onClick={() => { snapshot(); setNodes((items) => [...items, makeNode('image', { x: Math.random() * 300 + 100, y: Math.random() * 200 + 100 }, '场景' + (i+1), { body: '模特/场景图', imageUrl: item.imageUrl, controlPrompt: item.prompt })]) }}><Plus size={12} />放入画布</button></div>))}
                      {modelSceneResults.length === 0 && <div className="ecommerce-result-empty">选择场景预设后点击生成按钮</div>}
                    </div>
                  </div>
                </div>
              )}
              {ecommerceActiveTab === 'main-image' && (
                <div className="ecommerce-two-col">
                  <div className="ecommerce-config">
                    <div className="ecommerce-section-title"><Image size={16} /><strong>主图优化</strong></div>
                    <div className="ecommerce-upload-zone" onClick={() => { uploadTargetRef.current = '__mainimage__'; uploadInputRef.current?.click() }} onDragOver={(e) => { e.preventDefault() }} onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files?.[0]; if (file) readFileAsDataUrl(file).then((url) => { readImageDimensions(url).then(({ width, height }) => { setMainImageProductImage({ url, width, height, name: file.name }) }) }) }}>
                      {mainImageProductImage ? <img src={mainImageProductImage.url} alt="产品图" /> : <><FileUp size={20} /><span>上传产品图</span></>}
                    </div>
                    <div className="ecommerce-section-title" style={{ marginTop: 12 }}><span>主图类型</span></div>
                    <div className="ecommerce-preset-grid ecommerce-preset-grid-2col">
                      {[{ value: 'white-bg', label: '白底图', desc: '纯白背景产品居中' }, { value: 'scene', label: '场景主图', desc: '自动匹配合适场景' }, { value: 'with-text', label: '带文案主图', desc: '留白区域适合加文字' }, { value: 'transparent', label: '透明底', desc: '透明背景方便合成' }].map((t) => (<button key={t.value} type="button" className={mainImageType === t.value ? 'active' : ''} onClick={() => setMainImageType(t.value)}><strong>{t.label}</strong><span>{t.desc}</span></button>))}
                    </div>
                    <button type="button" className="ecommerce-generate-btn" disabled={isMainImageGenerating || !mainImageProductImage} onClick={generateMainImage}><WandSparkles size={15} />{isMainImageGenerating ? '生成中...' : '优化主图'}</button>
                  </div>
                  <div className="ecommerce-results">
                    <div className="ecommerce-section-title"><Image size={16} /><strong>优化结果</strong></div>
                    <div className="ecommerce-result-grid">
                      {mainImageResults.map((item, i) => (<div key={i} className="ecommerce-result-card"><img src={item.imageUrl} alt={'主图' + (i+1)} onDoubleClick={() => setImagePreview({ url: item.imageUrl, name: '主图' + (i+1) })} /><span>{item.typeLabel}</span><button type="button" className="ecommerce-add-canvas-btn" onClick={() => { snapshot(); setNodes((items) => [...items, makeNode('image', { x: Math.random() * 300 + 100, y: Math.random() * 200 + 100 }, '主图' + (i+1), { body: '优化主图', imageUrl: item.imageUrl, controlPrompt: item.prompt })]) }}><Plus size={12} />放入画布</button></div>))}
                      {mainImageResults.length === 0 && <div className="ecommerce-result-empty">上传产品图后点击优化主图</div>}
                    </div>
                  </div>
                </div>
              )}
              {ecommerceActiveTab === 'selling-point' && (
                <div className="ecommerce-two-col">
                  <div className="ecommerce-config">
                    <div className="ecommerce-section-title"><Tag size={16} /><strong>卖点标注</strong></div>
                    <div className="ecommerce-upload-zone" onClick={() => { uploadTargetRef.current = '__sellingpoint__'; uploadInputRef.current?.click() }} onDragOver={(e) => { e.preventDefault() }} onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files?.[0]; if (file) readFileAsDataUrl(file).then((url) => { readImageDimensions(url).then(({ width, height }) => { setSellingPointProductImage({ url, width, height, name: file.name }) }) }) }}>
                      {sellingPointProductImage ? <img src={sellingPointProductImage.url} alt="产品图" /> : <><FileUp size={20} /><span>上传产品图</span></>}
                    </div>
                    <label className="field"><span>产品卖点（逗号分隔或每行一个）</span><textarea value={sellingPointsText} onChange={(e) => setSellingPointsText(e.target.value)} placeholder="例如：天然乳胶, 透气防螨, 人体工学分区, 可水洗" rows={4} /></label>
                    <button type="button" className="ecommerce-generate-btn" disabled={isSellingPointGenerating || !sellingPointProductImage || !sellingPointsText.trim()} onClick={generateSellingPoint}><WandSparkles size={15} />{isSellingPointGenerating ? '生成中...' : '生成卖点标注图'}</button>
                  </div>
                  <div className="ecommerce-results">
                    <div className="ecommerce-section-title"><Image size={16} /><strong>标注结果 (3张)</strong></div>
                    <div className="ecommerce-result-grid">
                      {sellingPointResults.map((item, i) => (<div key={i} className="ecommerce-result-card"><img src={item.imageUrl} alt={'卖点' + (i+1)} onDoubleClick={() => setImagePreview({ url: item.imageUrl, name: '卖点' + (i+1) })} /><span>卖点图{i+1}</span><button type="button" className="ecommerce-add-canvas-btn" onClick={() => { snapshot(); setNodes((items) => [...items, makeNode('image', { x: Math.random() * 300 + 100, y: Math.random() * 200 + 100 }, '卖点' + (i+1), { body: '卖点标注', imageUrl: item.imageUrl, controlPrompt: item.prompt })]) }}><Plus size={12} />放入画布</button></div>))}
                      {sellingPointResults.length === 0 && <div className="ecommerce-result-empty">上传产品图并填写卖点后生成</div>}
                    </div>
                  </div>
                </div>
              )}
              {ecommerceActiveTab === 'video-cover' && (
                <div className="ecommerce-two-col">
                  <div className="ecommerce-config">
                    <div className="ecommerce-section-title"><Play size={16} /><strong>视频封面</strong></div>
                    <div className="ecommerce-upload-zone" onClick={() => { uploadTargetRef.current = '__cover__'; uploadInputRef.current?.click() }} onDragOver={(e) => { e.preventDefault() }} onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files?.[0]; if (file) readFileAsDataUrl(file).then((url) => { readImageDimensions(url).then(({ width, height }) => { setCoverProductImage({ url, width, height, name: file.name }) }) }) }}>
                      {coverProductImage ? <img src={coverProductImage.url} alt="产品图" /> : <><FileUp size={20} /><span>上传产品图</span></>}
                    </div>
                    <div className="ecommerce-section-title" style={{ marginTop: 12 }}><span>发布平台</span></div>
                    <div className="ecommerce-preset-grid">
                      {[{ value: 'douyin', label: '抖音', desc: '9:16 竖版·高饱和·大标题' }, { value: 'xiaohongshu', label: '小红书', desc: '3:4 竖版·柔和滤镜·排版' }, { value: 'taobao', label: '淘宝主图视频', desc: '1:1 方形·商业感·促销' }].map((p) => (<button key={p.value} type="button" className={coverPlatform === p.value ? 'active' : ''} onClick={() => setCoverPlatform(p.value)}><strong>{p.label}</strong><span>{p.desc}</span></button>))}
                    </div>
                    <label className="field"><span>封面标题文案</span><input value={coverTitle} onChange={(e) => setCoverTitle(e.target.value)} placeholder="例如：这个戒指真的太绝了！" /></label>
                    <button type="button" className="ecommerce-generate-btn" disabled={isCoverGenerating || !coverProductImage || !coverTitle.trim()} onClick={generateVideoCover}><WandSparkles size={15} />{isCoverGenerating ? '生成中...' : '生成视频封面'}</button>
                  </div>
                  <div className="ecommerce-results">
                    <div className="ecommerce-section-title"><Image size={16} /><strong>封面结果 (3张)</strong></div>
                    <div className="ecommerce-result-grid">
                      {coverResults.map((item, i) => (<div key={i} className="ecommerce-result-card"><img src={item.imageUrl} alt={'封面' + (i+1)} onDoubleClick={() => setImagePreview({ url: item.imageUrl, name: '封面' + (i+1) })} /><span>版本{i+1}</span><button type="button" className="ecommerce-add-canvas-btn" onClick={() => { snapshot(); setNodes((items) => [...items, makeNode('image', { x: Math.random() * 300 + 100, y: Math.random() * 200 + 100 }, '封面' + (i+1), { body: '视频封面', imageUrl: item.imageUrl, controlPrompt: item.prompt })]) }}><Plus size={12} />放入画布</button></div>))}
                      {coverResults.length === 0 && <div className="ecommerce-result-empty">上传产品图并填写标题后生成</div>}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      <StitchPanel open={stitchOpen} onClose={() => setStitchOpen(false)} />

      {/* Reference Knowledge — Compare Modal */}
      {refCompareOpen && (
        <div className="modal-shade" onMouseDown={() => setRefCompareOpen(false)}>
          <section className="settings-modal stitch-modal" onMouseDown={e => e.stopPropagation()} style={{ maxWidth: 700 }}>
            <div className="settings-modal-header">
              <div><span>知识卡片对比</span><strong>选择要对比的卡片</strong></div>
              <button type="button" onClick={() => setRefCompareOpen(false)}><X size={16} /></button>
            </div>
            <div className="stitch-body">
              {(() => {
                const toggle = (id) => setRefCompareSelected(prev => prev.includes(id) ? prev.filter(i => i !== id) : prev.length < 3 ? [...prev, id] : prev)
                const comparison = refCompareSelected.length >= 2 ? compareCards(refKnowledgeBase.filter(c => refCompareSelected.includes(c.id))) : null
                return (
                  <>
                    <div className="ds-kb-compare-list">
                      {refKnowledgeBase.map(card => (
                        <div key={card.id} className={'ds-kb-compare-item' + (refCompareSelected.includes(card.id) ? ' selected' : '')} onClick={() => toggle(card.id)}>
                          <strong>{card.name}</strong>
                          <span>{card.tags?.slice(0, 3).join(' · ')}</span>
                          <span>{'★'.repeat(card.rating || 0)}</span>
                        </div>
                      ))}
                    </div>
                    {comparison && (
                      <div className="ds-kb-compare-result">
                        {Object.entries(comparison).map(([dim, values]) => (
                          <div key={dim} className="ds-kb-compare-dim">
                            <span className="ds-kb-compare-label">{dim}</span>
                            {values.map((v, i) => <div key={i} className="ds-kb-compare-val"><i>{v.name}:</i> {v.value?.slice(0, 120)}</div>)}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )
              })()}
            </div>
          </section>
        </div>
      )}

      {/* Reference Knowledge — Benchmark Modal */}
      {refBenchmarkOpen && (
        <div className="modal-shade" onMouseDown={() => setRefBenchmarkOpen(false)}>
          <section className="settings-modal stitch-modal" onMouseDown={e => e.stopPropagation()} style={{ maxWidth: 600 }}>
            <div className="settings-modal-header">
              <div><span>行业基准</span><strong>高分卡片统计规律</strong></div>
              <button type="button" onClick={() => setRefBenchmarkOpen(false)}><X size={16} /></button>
            </div>
            <div className="stitch-body">
              {(() => {
                const benchmarks = getIndustryBenchmarks(detailSuiteDNA?.category || '')
                if (!benchmarks) return <p className="stitch-hint">暂无足够数据生成基准（需≥2个评分≥3的卡片）</p>
                return (
                  <div className="ds-kb-benchmark">
                    <div className="ds-kb-bench-stat"><span>样本数</span><strong>{benchmarks.poolSize}</strong></div>
                    <div className="ds-kb-bench-stat"><span>均分</span><strong>{benchmarks.avgRating}★</strong></div>
                    <div className="ds-kb-bench-stat"><span>常见风格</span><strong>{benchmarks.commonStyle}</strong></div>
                    <div className="ds-kb-bench-stat"><span>常见色彩</span><strong>{benchmarks.commonColor}</strong></div>
                    <div className="ds-kb-bench-stat"><span>常见间距</span><strong>{benchmarks.commonSpacing}</strong></div>
                    <div className="ds-kb-bench-stat"><span>热门标签</span><strong>{benchmarks.topTags?.join(' · ')}</strong></div>
                  </div>
                )
              })()}
            </div>
          </section>
        </div>
      )}
      <button
        type="button"
        className={['agent-orb', isAgentThinking ? 'thinking' : ''].filter(Boolean).join(' ')}
        onClick={() => setAgentOpen((open) => !open)}
      >
        <Bot size={25} />
      </button>
      <section className={agentOpen ? 'agent-panel open' : 'agent-panel'}>
        <div className="panel-head">
          <div>
            <span>AI Agent</span>
            <h2>自然语言操作画布</h2>
          </div>
          <button type="button" onClick={() => setAgentOpen(false)}>
            <X size={16} />
          </button>
        </div>
        <div className="agent-log">
          {agentLog.map((item, index) => (
            <p key={`${item.role}-${index}`} className={item.role}>
              {item.text}
            </p>
          ))}
          {isAgentThinking && <p className="agent">正在调用 {selectedChatModel}...</p>}
        </div>
        <div className="agent-model-switch" aria-label="切换聊天模型">
          {chatModelOptions.map((model) => (
            <button
              key={model}
              type="button"
              className={model === selectedChatModel ? 'active' : ''}
              onClick={() => setSelectedChatModel(model)}
            >
              {model}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="workflow-run-button"
          onClick={runWorkflowOnce}
          disabled={isWorkflowRunning || isAgentThinking || activeCanvasTasks > 0}
        >
          <WandSparkles size={15} />
          {isWorkflowRunning ? '工作流执行中...' : '一键执行当前工作流'}
        </button>
        <form
          className="agent-input"
          onSubmit={(event) => {
            event.preventDefault()
            runAgent()
          }}
        >
          <input value={agentInput} onChange={(event) => setAgentInput(event.target.value)} placeholder="描述目标，Agent 会生成节点工作流" />
          <button type="submit" disabled={isAgentThinking || !agentInput.trim()}>
            <Sparkles size={16} />
          </button>
        </form>
      </section>
      <TaskProgressBar
        progress={taskProgress}
        onDismiss={() => setTaskProgress(null)}
      />
    </main>
  )
}

function shouldCreateWorkflow(command) {
  return /工作流|流程|节点|画布|生成|生图|图片|海报|广告|产品|商品|参考|上传|模板|方案|分支|版本|搭建|创建|制作|设计|规划|拆解|优化|升级|完善|帮我|做一个|做一套/i.test(
    command,
  )
}

async function requestAgentWorkflowPlan({ command, model, canvasSummary }) {
  const response = await fetch('/api/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: [
            '你是 TapFlow 无限画布里的 AI 工作流规划器。',
            '你要把用户的自然语言创作需求拆成工整、可执行的节点画布工作流。',
            '只允许使用这些节点类型：text、image、upload、editor。不要创建 audio/video。',
            '节点数量保持 6 到 10 个，优先形成：需求拆解 -> 产品/场景上传 -> 提示词工程 -> 主图/卖点图/细节图生成 -> 一致性精修 -> 成品输出。',
            '所有 image/editor 节点都必须固定为高质量生成思路，不允许低质量或降级方案。',
            '每个 image/editor 节点都要有可直接用于生图的 controlPrompt，并说明输入来自哪些上游节点。',
            'upload 节点用于用户后续上传目标画面、产品图、风格参考图或素材；产品类任务必须包含产品图上传节点。',
            '连接关系必须表达可执行数据流：需求文本/提示词 + 上传参考素材 -> 主图生成 -> 精修 -> 成品输出。',
            '用户上传完对应素材后，应只需要选中图片/编辑节点点击生成即可继续执行流程。',
            '请只返回 JSON，不要 Markdown，不要解释。',
            'JSON 格式：{"title":"", "summary":"", "nodes":[{"key":"","type":"text|image|upload|editor","name":"","body":"","controlPrompt":"","model":"","column":0,"row":0}], "edges":[{"source":"","target":""}]}',
          ].join('\n'),
        },
        {
          role: 'user',
          content: [
            `用户需求：${command}`,
            `当前画布概况：${canvasSummary}`,
            '请输出一个视觉上横向展开、连接清晰、适合直接落到画布上的工作流 JSON。',
          ].join('\n\n'),
        },
      ],
    }),
  })
  const result = await response.json()
  if (!response.ok) {
    throw new Error(result.error || 'Agent 工作流规划失败')
  }

  const plan = parseAgentWorkflowJson(result.content)
  return normalizeAgentWorkflowPlan(plan, command)
}

function parseAgentWorkflowJson(content) {
  const value = String(content || '').trim()
  if (!value) throw new Error('Agent 没有返回工作流方案')

  const direct = parseJsonSafe(value)
  if (direct) return direct

  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]
  const fencedJson = parseJsonSafe(fenced)
  if (fencedJson) return fencedJson

  const start = value.indexOf('{')
  const end = value.lastIndexOf('}')
  if (start >= 0 && end > start) {
    const slicedJson = parseJsonSafe(value.slice(start, end + 1))
    if (slicedJson) return slicedJson
  }

  throw new Error('Agent 返回内容不是可解析的工作流 JSON')
}

function normalizeAgentWorkflowPlan(plan, command) {
  if (!plan || typeof plan !== 'object') throw new Error('工作流方案为空')
  const validTypes = new Set(creatableNodeTypes)
  const seen = new Set()
  const nodes = Array.isArray(plan.nodes)
    ? plan.nodes
        .map((node, index) => {
          const type = validTypes.has(node?.type) ? node.type : 'text'
          const fallbackKey = `${type}_${index + 1}`
          const key = sanitizeWorkflowKey(node?.key || node?.id || fallbackKey, seen)
          const config = typeConfig[type]
          return {
            key,
            type,
            name: String(node?.name || config.label).trim().slice(0, 24),
            body: String(node?.body || node?.description || config.preview).trim(),
            controlPrompt: String(node?.controlPrompt || node?.prompt || node?.body || '').trim(),
            model: defaultAgentNodeModel(type),
            column: clampAgentNumber(node?.column, 0, 4, index),
            row: clampAgentNumber(node?.row, 0, 8, index),
          }
        })
        .slice(0, 10)
    : []

  if (nodes.length < 2 || !nodes.some((node) => node.type === 'image')) {
    return buildLocalAgentWorkflowPlan(command)
  }

  const nodeKeys = new Set(nodes.map((node) => node.key))
  const edges = Array.isArray(plan.edges)
    ? plan.edges
        .map((edge) => ({
          source: String(edge?.source || '').trim(),
          target: String(edge?.target || '').trim(),
        }))
        .filter((edge) => nodeKeys.has(edge.source) && nodeKeys.has(edge.target) && edge.source !== edge.target)
        .slice(0, 16)
    : []
  const workflowEdges = edges.length ? edges : buildDefaultAgentEdges(nodes)

  if (needsExecutableAgentTemplate(command) && !isExecutableAgentPlan(nodes, workflowEdges, command)) {
    return buildLocalAgentWorkflowPlan(command)
  }

  return {
    title: String(plan.title || 'AI 工作流').trim().slice(0, 28),
    summary: String(plan.summary || '已根据描述拆解为可编辑、可生成、可延展的节点链路。').trim().slice(0, 120),
    nodes,
    edges: workflowEdges,
  }
}

function needsExecutableAgentTemplate(command) {
  return /高质量|精细|精细化|工作流程|工作流|产品|商品|上传|直接跑|可执行|一键|节点拆解|连线|参考图|目标图|成品/i.test(
    command,
  )
}

function isExecutableAgentPlan(nodes, rawEdges, command) {
  const requiresUpload = /(产品|商品|上传|参考|目标图|场景图|素材|戒指|珠宝|首饰|product|reference)/i.test(command)
  const hasText = nodes.some((node) => node.type === 'text' && node.body.length > 12)
  const hasImage = nodes.some((node) => ['image', 'editor'].includes(node.type) && node.controlPrompt.length > 24)
  const hasEditor = nodes.some((node) => node.type === 'editor')
  const hasUpload = nodes.some((node) => node.type === 'upload')
  const nodeKeys = new Set(nodes.map((node) => node.key))
  const edges = Array.isArray(rawEdges)
    ? rawEdges.filter((edge) => nodeKeys.has(String(edge?.source || '')) && nodeKeys.has(String(edge?.target || '')))
    : []
  const hasDataFlow = edges.some((edge) => {
    const source = nodes.find((node) => node.key === edge.source)
    const target = nodes.find((node) => node.key === edge.target)
    return ['text', 'upload'].includes(source?.type) && ['image', 'editor'].includes(target?.type)
  })

  return hasText && hasImage && hasEditor && (!requiresUpload || hasUpload) && hasDataFlow && nodes.length >= 6
}

function buildLocalAgentWorkflowPlan(command) {
  const intent = String(command || '').trim()
  const isReplacementTask = /(替换|换成|更换|戴上|带上|佩戴|放到|放进|融合|合成|只改|局部|replace|swap|wear|put|insert|composite)/i.test(
    intent,
  )
  const isCommerceDetailTask = /(商详|详情页|详情图|电商|套图|主图|卖点图|场景图|细节图|白底图|详情|listing|amazon|shopify|taobao|tmall)/i.test(
    intent,
  )
  const hasProduct = /(产品|商品|戒指|钻戒|首饰|珠宝|手表|包|鞋|服装|香水|logo|包装|ring|jewelry|product)/i.test(intent)
  if (isCommerceDetailTask) {
    return buildCommerceDetailWorkflowPlan({ intent, hasProduct })
  }

  const productUploadName = hasProduct ? '产品图上传' : '主体素材上传'
  const sceneUploadName = isReplacementTask ? '目标画面上传' : '场景参考上传'
  const optimizedPrompt = buildLocalOptimizedImagePrompt({
    basePrompt: intent,
    shortPrompt: '',
    referenceSummary:
      '产品图上传节点用于锁定主体/产品外观；目标画面或场景参考节点用于锁定构图、人物姿态、背景、光线和视觉风格。',
  })
  const masterPrompt = [
    '【可执行高质量提示词】',
    optimizedPrompt,
    '执行顺序：先上传产品图与目标/场景参考图，再选中“主图生成”点击生成；生成后继续选中“局部一致性精修”和“成品输出”逐步生成。',
    '质量要求：永远使用高质量输出，不允许压缩参考图、不允许改走低质量方案、不允许生成与上游参考无关的画面。',
  ].join('\n')

  const nodes = [
    {
      key: 'brief',
      type: 'text',
      name: '需求拆解',
      body: intent || '写下创作目标、产品卖点、目标画面、参考图角色和输出规格。',
      controlPrompt: intent,
      model: textGenerationModel,
      column: 0,
      row: 0,
    },
    {
      key: 'product_reference',
      type: 'upload',
      name: productUploadName,
      body: '在这里上传必须保持一致的产品/主体图。后续生图会把它作为核心参考，不做低质量降级。',
      controlPrompt: '',
      model: 'Original Asset',
      column: 0,
      row: 1,
    },
    {
      key: 'scene_reference',
      type: 'upload',
      name: sceneUploadName,
      body: isReplacementTask
        ? '在这里上传要保持构图、人物姿态、背景、文字和光线的目标画面。'
        : '在这里上传场景、风格、构图或光影参考图；没有参考图也可以先留空。',
      controlPrompt: '',
      model: 'Original Asset',
      column: 0,
      row: 2,
    },
    {
      key: 'prompt_architect',
      type: 'text',
      name: '提示词工程',
      body: masterPrompt,
      controlPrompt: intent,
      model: textGenerationModel,
      column: 1,
      row: 1,
    },
    {
      key: 'main_image',
      type: 'image',
      name: '主图生成',
      body: '上传产品图/目标图后，选中此节点点击生成第一版高质量主图。',
      controlPrompt: [
        masterPrompt,
        isReplacementTask
          ? '主图任务：以目标画面为底图，保留构图、人物、背景、文字排版和光线，只把指定产品/主体融合进去。'
          : '主图任务：根据需求文本和参考素材生成高质量商业主图，主体明确，画面干净。',
        '产品一致性：严格保持产品参考的结构比例、轮廓、材质、颜色、纹理、关键装饰和识别点。',
      ].join('\n'),
      model: 'gpt-image-2',
      column: 2,
      row: 1,
    },
    {
      key: 'final_edit',
      type: 'editor',
      name: '局部一致性精修',
      body: '主图生成后，选中此节点继续生成，用于修正产品一致性、边缘融合、遮挡和光影。',
      controlPrompt: [
        masterPrompt,
        '精修任务：基于上游主图进行局部修正，只处理产品融合、边缘、透视、遮挡、阴影、反光和清晰度。',
        '禁止事项：不要重绘整张图，不要更换主体，不要改变人物姿态、背景、文字排版或产品核心外观。',
      ].join('\n'),
      model: 'gpt-image-2',
      column: 3,
      row: 1,
    },
    {
      key: 'final_output',
      type: 'image',
      name: '成品输出',
      body: '最后选中此节点生成最终可用版本；保持高质量、高清晰、商业成品质感。',
      controlPrompt: [
        masterPrompt,
        '成品任务：基于精修结果输出最终画面，保持参考产品和目标画面的一致性，提升清晰度、材质质感和商业完成度。',
        '输出要求：干净、真实、高级、可直接用于展示；不要新增无关人物、无关产品或杂乱背景。',
      ].join('\n'),
      model: 'gpt-image-2',
      column: 4,
      row: 1,
    },
  ]
  const edges = [
    { source: 'brief', target: 'prompt_architect' },
    { source: 'prompt_architect', target: 'main_image' },
    { source: 'product_reference', target: 'main_image' },
    { source: 'scene_reference', target: 'main_image' },
    { source: 'main_image', target: 'final_edit' },
    { source: 'product_reference', target: 'final_edit' },
    { source: 'prompt_architect', target: 'final_edit' },
    { source: 'final_edit', target: 'final_output' },
    { source: 'product_reference', target: 'final_output' },
    { source: 'prompt_architect', target: 'final_output' },
  ]

  return {
    title: isReplacementTask ? '高质量产品替换工作流' : '高质量可执行生图工作流',
    summary: '已生成可执行链路：上传产品图和目标/场景参考后，从主图生成开始按连线逐步生成到成品输出。',
    nodes,
    edges,
  }
}

function buildDefaultAgentEdges(nodes) {
  const main = nodes.find((node) => node.key === 'main_image') || nodes.find((node) => node.type === 'image')
  if (!main) return []

  const edges = nodes
    .filter((node) => node.key !== main.key && node.column <= main.column)
    .map((node) => ({ source: node.key, target: main.key }))

  nodes
    .filter((node) => node.column > main.column)
    .forEach((node) => {
      edges.push({ source: main.key, target: node.key })
    })

  return edges
}

function buildCommerceDetailWorkflowPlan({ intent, hasProduct }) {
  const productUploadName = hasProduct ? '产品图上传' : '主体产品上传'
  const productType = inferProductType(intent)
  const masterPrompt = [
    '【gpt-5.5 高质量电商商详图生产提示词】',
    `核心需求：${intent || '根据上传产品生成一整套电商商详图。'}`,
    `产品类型：${productType}`,
    '总目标：基于同一张产品图生成一整套风格统一、信息清晰、质感高级、可直接用于电商详情页的图片工作流。',
    '产品一致性：所有图片必须严格保持产品的外形结构、比例、颜色、材质、纹理、品牌识别点和关键装饰，不允许变成相似款。',
    '质量要求：永远高质量，高清晰，商业广告级光影；不允许降级、不允许压缩参考、不允许生成低清晰或无关画面。',
    '执行顺序：先上传产品图，再补充品牌/卖点文本和风格参考；随后按连线依次生成主视觉、卖点场景、细节特写，最后进入详情页成品整理。',
  ].join('\n')

  const nodes = [
    {
      key: 'product_reference',
      type: 'upload',
      name: productUploadName,
      body: '在这里上传唯一产品原图。后续所有生成节点都以它作为产品一致性来源。',
      controlPrompt: '',
      model: 'Original Asset',
      column: 0,
      row: 1,
    },
    {
      key: 'brand_brief',
      type: 'text',
      name: '品牌卖点输入',
      body: intent || '填写产品卖点、目标人群、品牌调性、价格带、材质、尺寸、活动信息。',
      controlPrompt: intent,
      model: textGenerationModel,
      column: 0,
      row: 0,
    },
    {
      key: 'style_reference',
      type: 'upload',
      name: '风格参考上传',
      body: '可选：上传想要对齐的详情页风格、场景、光影或排版参考。',
      controlPrompt: '',
      model: 'Original Asset',
      column: 0,
      row: 2,
    },
    {
      key: 'prompt_architect',
      type: 'text',
      name: '商详提示词工程',
      body: [
        masterPrompt,
        '输出结构：1. 首屏主视觉；2. 核心卖点场景图；3. 材质/工艺细节特写；4. 详情页成品整理。',
        '统一规范：同一产品、同一色彩系统、同一光影方向、同一商业质感。',
      ].join('\n'),
      controlPrompt: intent,
      model: textGenerationModel,
      column: 1,
      row: 1,
    },
    {
      key: 'hero_image',
      type: 'image',
      name: '首屏主视觉',
      body: '生成电商详情页首屏主视觉，突出产品、质感和购买欲。',
      controlPrompt: [
        masterPrompt,
        '节点任务：生成首屏主视觉图。画面需要产品居中或黄金构图，背景干净高级，光影真实，产品边缘清晰，可作为电商详情页第一屏。',
        '严格保持上游产品图的外观、材质、比例和识别细节。',
      ].join('\n'),
      model: 'gpt-image-2',
      column: 2,
      row: 0,
    },
    {
      key: 'selling_scene',
      type: 'image',
      name: '卖点场景图',
      body: '生成体现使用场景、情绪价值或卖点利益的详情页场景图。',
      controlPrompt: [
        masterPrompt,
        '节点任务：生成卖点场景图。围绕产品核心卖点设计真实使用场景，人物/道具/环境只能服务产品，不得抢主体。',
        '产品必须来自上游产品图，并保持一比一的造型和材质识别。',
      ].join('\n'),
      model: 'gpt-image-2',
      column: 2,
      row: 1,
    },
    {
      key: 'detail_closeup',
      type: 'image',
      name: '材质细节特写',
      body: '生成材质、工艺、纹理、结构或关键装饰的高质量特写图。',
      controlPrompt: [
        masterPrompt,
        '节点任务：生成产品细节特写。突出材质纹理、工艺结构、边缘、反光、镶嵌、接口或关键装饰。',
        '只放大真实存在的产品细节，不得重新设计产品。',
      ].join('\n'),
      model: 'gpt-image-2',
      column: 2,
      row: 2,
    },
    {
      key: 'consistency_edit',
      type: 'editor',
      name: '一致性精修',
      body: '对主视觉、卖点图、细节图做产品一致性、光影和边缘融合精修。',
      controlPrompt: [
        masterPrompt,
        '节点任务：统一三张图的产品外观、色彩、光影、清晰度和商业质感。',
        '禁止重绘产品核心外观；只修正边缘、反光、透视、遮挡、纹理和清晰度。',
      ].join('\n'),
      model: 'gpt-image-2',
      column: 3,
      row: 1,
    },
    {
      key: 'final_detail_page',
      type: 'image',
      name: '详情页成品输出',
      body: '输出一张可用的商详成品预览，统一产品、卖点、场景和细节表达。',
      controlPrompt: [
        masterPrompt,
        '节点任务：整合上游主视觉、卖点场景、细节特写和品牌卖点，生成一张高质量详情页成品预览。',
        '保持版式干净、层级清晰、产品一致、商业完成度高；不要新增无关产品或低质量元素。',
      ].join('\n'),
      model: 'gpt-image-2',
      column: 4,
      row: 1,
    },
  ]

  return {
    title: '高质量电商商详图工作流',
    summary: '已搭建商详套图链路：上传产品图和风格参考后，依次生成首屏主视觉、卖点场景、细节特写，再统一精修并输出详情页成品。',
    nodes,
    edges: [
      { source: 'product_reference', target: 'hero_image' },
      { source: 'product_reference', target: 'selling_scene' },
      { source: 'product_reference', target: 'detail_closeup' },
      { source: 'product_reference', target: 'consistency_edit' },
      { source: 'brand_brief', target: 'prompt_architect' },
      { source: 'style_reference', target: 'prompt_architect' },
      { source: 'style_reference', target: 'hero_image' },
      { source: 'prompt_architect', target: 'hero_image' },
      { source: 'prompt_architect', target: 'selling_scene' },
      { source: 'prompt_architect', target: 'detail_closeup' },
      { source: 'hero_image', target: 'consistency_edit' },
      { source: 'selling_scene', target: 'consistency_edit' },
      { source: 'detail_closeup', target: 'consistency_edit' },
      { source: 'consistency_edit', target: 'final_detail_page' },
      { source: 'prompt_architect', target: 'final_detail_page' },
      { source: 'product_reference', target: 'final_detail_page' },
    ],
  }
}

function inferProductType(intent) {
  if (/戒指|钻戒|首饰|珠宝|ring|jewelry/i.test(intent)) return '珠宝首饰'
  if (/手表|watch/i.test(intent)) return '腕表'
  if (/鞋|sneaker|shoe/i.test(intent)) return '鞋履'
  if (/包|bag/i.test(intent)) return '箱包'
  if (/香水|perfume/i.test(intent)) return '香水美妆'
  if (/服装|衣服|apparel|clothing/i.test(intent)) return '服装'
  return '电商产品'
}

function getWorkflowExecutableOrder(nodes, edges) {
  const executable = nodes
    .filter((node) => ['image', 'editor'].includes(node.data?.nodeType))
    .sort((left, right) => left.position.x - right.position.x || left.position.y - right.position.y)
  const executableIds = new Set(executable.map((node) => node.id))
  const indegree = new Map(executable.map((node) => [node.id, 0]))
  const outgoing = new Map(executable.map((node) => [node.id, []]))

  edges.forEach((edge) => {
    if (!executableIds.has(edge.source) || !executableIds.has(edge.target)) return
    indegree.set(edge.target, (indegree.get(edge.target) || 0) + 1)
    outgoing.get(edge.source)?.push(edge.target)
  })

  const queue = executable.filter((node) => indegree.get(node.id) === 0).map((node) => node.id)
  const order = []
  while (queue.length) {
    const nodeId = queue.shift()
    order.push(nodeId)
    ;(outgoing.get(nodeId) || []).forEach((targetId) => {
      indegree.set(targetId, (indegree.get(targetId) || 0) - 1)
      if (indegree.get(targetId) === 0) queue.push(targetId)
    })
  }

  return order.length === executable.length ? order : executable.map((node) => node.id)
}

function getMissingRequiredUploadNodes(nodes, edges) {
  const connectedUploadIds = new Set(edges.map((edge) => edge.source))
  return nodes.filter((node) => {
    if (node.data?.nodeType !== 'upload') return false
    if (!connectedUploadIds.has(node.id)) return false
    if (node.data.imageUrl) return false
    return !/可选/.test(`${node.data.name || ''}${node.data.body || ''}`)
  })
}

function buildWorkflowGenerationPayload(nodeId, nodes, edges) {
  const node = nodes.find((item) => item.id === nodeId)
  const upstreamNodes = edges
    .filter((edge) => edge.target === nodeId)
    .map((edge) => nodes.find((item) => item.id === edge.source))
    .filter(Boolean)
  const blockedBy = upstreamNodes.filter((item) => ['image', 'editor'].includes(item.data?.nodeType) && !item.data.imageUrl)
  const upstreamText = upstreamNodes
    .filter((item) => item.data?.nodeType === 'text')
    .map((item) => String(item.data.body || item.data.controlPrompt || item.data.name || '').trim())
    .filter(Boolean)
  const prompt = [
    ...upstreamText,
    String(node?.data?.controlPrompt || '').trim(),
    String(node?.data?.body || '').trim(),
  ]
    .filter(Boolean)
    .join('\n\n追加要求：')
  const references = upstreamNodes
    .filter((item) => ['image', 'editor', 'upload'].includes(item.data?.nodeType) && item.data.imageUrl)
    .map((item) => ({
      imageUrl: item.data.imageUrl,
      name: item.data.name || '参考图',
    }))

  return { prompt, references, blockedBy }
}

function repairBrokenAgentWorkflowEdges(nodes, edges) {
  if (!nodes.length || !edges.length) return null
  const nodeIds = new Set(nodes.map((node) => node.id))
  const invalidCount = edges.filter((edge) => !nodeIds.has(edge.source) || !nodeIds.has(edge.target)).length
  if (!invalidCount) return null

  const findNode = (...patterns) =>
    nodes.find((node) => patterns.some((pattern) => pattern.test(String(node.data?.name || ''))))
  const product = findNode(/产品图上传/, /主体产品上传/, /主体素材上传/)
  const brand = findNode(/品牌卖点输入/, /需求拆解/)
  const style = findNode(/风格参考上传/, /目标画面上传/, /场景参考上传/)
  const prompt = findNode(/商详提示词工程/, /提示词工程/)
  const hero = findNode(/首屏主视觉/, /主图生成/)
  const selling = findNode(/卖点场景图/)
  const detail = findNode(/材质细节特写/)
  const edit = findNode(/一致性精修/, /局部一致性精修/)
  const output = findNode(/详情页成品输出/, /成品输出/)

  const pairs = []
  const connect = (source, target) => {
    if (source?.id && target?.id && source.id !== target.id) pairs.push([source.id, target.id])
  }

  connect(brand, prompt)
  connect(style, prompt)
  connect(product, hero)
  connect(style, hero)
  connect(prompt, hero)

  if (selling && detail) {
    connect(product, selling)
    connect(prompt, selling)
    connect(product, detail)
    connect(prompt, detail)
    connect(hero, edit)
    connect(selling, edit)
    connect(detail, edit)
  } else {
    connect(hero, edit)
  }

  connect(product, edit)
  connect(prompt, edit)
  connect(edit, output)
  connect(product, output)
  connect(prompt, output)

  if (!pairs.length) return null
  const seen = new Set()
  return pairs
    .filter(([source, target]) => {
      const key = `${source}->${target}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map(([source, target]) => ({
      id: id(),
      source,
      target,
      type: 'tapEdge',
      animated: false,
      markerEnd: { type: MarkerType.ArrowClosed },
    }))
}

function materializeAgentWorkflow(plan, center) {
  const normalizedPlan = normalizeAgentWorkflowPlan(plan, plan?.summary || 'AI 工作流')
  const columns = normalizedPlan.nodes.map((node) => node.column)
  const rows = normalizedPlan.nodes.map((node) => node.row)
  const minColumn = Math.min(...columns)
  const maxColumn = Math.max(...columns)
  const minRow = Math.min(...rows)
  const maxRow = Math.max(...rows)
  const columnMid = (minColumn + maxColumn) / 2
  const rowMid = (minRow + maxRow) / 2
  const keyToId = new Map()

  const materializedNodes = normalizedPlan.nodes.map((node) => {
    const nodeId = id()
    keyToId.set(node.key, nodeId)
    return {
      ...makeNode(node.type, {
        x: Math.round(center.x + (node.column - columnMid) * 380),
        y: Math.round(center.y + (node.row - rowMid) * 250),
      }, node.name, {
        body: node.body,
        model: node.model,
        controlPrompt: node.controlPrompt,
        controlSize: 'auto',
        controlQuality: 'high',
      }),
      id: nodeId,
    }
  })

  const materializedEdges = normalizedPlan.edges
    .map((edge) => {
      const source = keyToId.get(edge.source)
      const target = keyToId.get(edge.target)
      if (!source || !target) return null
      return {
        id: id(),
        source,
        target,
        type: 'tapEdge',
        animated: false,
        markerEnd: { type: MarkerType.ArrowClosed },
      }
    })
    .filter(Boolean)

  const selectedNodeId =
    [...normalizedPlan.nodes]
      .sort((left, right) => right.column - left.column || right.row - left.row)
      .map((node) => keyToId.get(node.key))
      .find(Boolean) || materializedNodes.at(-1)?.id

  return {
    title: normalizedPlan.title,
    summary: normalizedPlan.summary,
    nodes: materializedNodes,
    edges: materializedEdges,
    selectedNodeId,
  }
}

function summarizeCanvasForAgent(nodes, edges) {
  if (!nodes.length) return '空画布'
  const counts = nodes.reduce((acc, node) => {
    const type = node.data?.nodeType || 'unknown'
    acc[type] = (acc[type] || 0) + 1
    return acc
  }, {})
  const typeSummary = Object.entries(counts)
    .map(([type, count]) => `${type}:${count}`)
    .join(', ')
  return `${nodes.length} 个节点，${edges.length} 条连线；类型统计：${typeSummary}`
}

function defaultAgentNodeModel(type) {
  if (type === 'text') return textGenerationModel
  if (type === 'upload') return 'Original Asset'
  return 'gpt-image-2'
}

function sanitizeWorkflowKey(value, seen) {
  const base =
    String(value || 'node')
      .trim()
      .replace(/[^\w-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'node'
  let key = base
  let index = 2
  while (seen.has(key)) {
    key = `${base}_${index}`
    index += 1
  }
  seen.add(key)
  return key
}

function clampAgentNumber(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(min, Math.min(max, Math.round(number)))
}

function parseJsonSafe(value) {
  try {
    return value ? JSON.parse(value) : null
  } catch {
    return null
  }
}

function ToolButton({ icon: Icon, label, onClick, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={label} aria-label={label}>
      <Icon size={17} />
    </button>
  )
}

function createWorkspaceProject(name = '未命名项目') {
  const now = Date.now()
  return {
    id: id(),
    name,
    createdAt: now,
    updatedAt: now,
  }
}

function mergeAppSettings(base, override) {
  return {
    image: {
      ...base.image,
      ...(override?.image || {}),
      apiKey: '',
    },
    chat: {
      ...base.chat,
      ...(override?.chat || {}),
      apiKey: '',
    },
    managed: Boolean(override?.managed),
    managedLoaded: true,
  }
}


function loadProductKnowledgeBase() {
  try {
    const saved = localStorage.getItem(productKnowledgeKey)
    const parsed = saved ? JSON.parse(saved) : []
    return Array.isArray(parsed) ? parsed.map(normalizeProductKnowledgeEntry).filter(Boolean) : []
  } catch {
    localStorage.removeItem(productKnowledgeKey)
    return []
  }
}

function saveProductKnowledgeBase(entries) {
  try {
    localStorage.setItem(productKnowledgeKey, JSON.stringify((Array.isArray(entries) ? entries : []).slice(0, 120)))
  } catch {
    // Keep the in-memory knowledge base available even if local storage quota is reached.
  }
}

function normalizeProductKnowledgeEntry(entry) {
  if (!entry || typeof entry !== 'object') return null
  return {
    id: entry.id || id(),
    name: String(entry.name || '产品 DNA').trim(),
    imageUrl: String(entry.imageUrl || '').trim(),
    category: String(entry.category || '产品').trim(),
    summary: String(entry.summary || '').trim(),
    dna: String(entry.dna || '').trim(),
    tags: Array.isArray(entry.tags) ? entry.tags.slice(0, 16).map(String) : [],
    businessTags: Array.isArray(entry.businessTags) ? entry.businessTags.slice(0, 10).map(String) : [],
    source: entry.source || 'sample',
    enabled: entry.enabled !== false,
    createdAt: Number(entry.createdAt) || Date.now(),
    updatedAt: Number(entry.updatedAt) || Date.now(),
  }
}

function buildProductKnowledgeEntry({ item, brief, direction }) {
  const text = [item.name, item.analysis, brief, direction].filter(Boolean).join('\n')
  const profile = inferProductKnowledgeProfile(text)
  const tags = uniqueCompact([
    profile.category,
    ...profile.shapeTags,
    ...profile.materialTags,
    ...profile.colorTags,
    ...profile.styleTags,
    ...profile.businessTags,
  ])

  return {
    id: id(),
    name: item.name || `${profile.category} DNA`,
    imageUrl: item.imageUrl || '',
    category: profile.category,
    summary: profile.summary,
    dna: String(item.analysis || '').trim(),
    tags,
    businessTags: profile.businessTags,
    source: 'sample',
    enabled: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
}

function buildGeneratedConceptKnowledgeEntry({ result, brief, report }) {
  const text = [result.title, result.revisedPrompt, result.prompt, brief, report].filter(Boolean).join('\n')
  const profile = inferProductKnowledgeProfile(text)
  return {
    id: id(),
    name: result.title || '新品概念 DNA',
    imageUrl: result.imageUrl || '',
    category: profile.category,
    summary: `由新品设计实验室生成的概念方向：${profile.summary}`,
    dna: [result.revisedPrompt || result.prompt || '', report || ''].filter(Boolean).join('\n\n').slice(0, 3600),
    tags: uniqueCompact([profile.category, ...profile.shapeTags, ...profile.materialTags, ...profile.colorTags, ...profile.styleTags, ...profile.businessTags]),
    businessTags: profile.businessTags,
    source: 'generated-concept',
    enabled: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
}

function inferProductKnowledgeProfile(text) {
  const value = String(text || '')
  const categoryRules = [
    ['戒指/珠宝首饰', /(戒指|钻戒|对戒|项链|吊坠|手链|耳环|耳饰|珠宝|首饰|jewelry|ring|necklace|bracelet|pendant|earring)/i],
    ['香氛/美妆包装', /(香水|香氛|口红|护肤|美妆|彩妆|包装|perfume|fragrance|beauty|skincare|cosmetic|packaging)/i],
    ['时尚配饰', /(包|鞋|服装|配饰|眼镜|fashion|bag|shoe|apparel|accessory)/i],
    ['消费电子/穿戴设备', /(耳机|手表|手机|穿戴|设备|电子|watch|headphone|wearable|device|electronics)/i],
  ]
  const category = categoryRules.find(([, pattern]) => pattern.test(value))?.[0] || '产品'
  const shapeTags = collectRuleTags(value, [
    ['流线', /(流线|曲线|弧线|fluid|curved)/i],
    ['雕塑感', /(雕塑|立体|sculptural)/i],
    ['几何', /(几何|方形|圆形|对称|geometric)/i],
    ['模块化', /(模块|组合|可拆|叠戴|modular|stackable)/i],
    ['自然仿生', /(自然|海洋|水纹|花|叶|星|雪花|organic|ocean|floral)/i],
  ])
  const materialTags = collectRuleTags(value, [
    ['银色金属', /(银|925|铂|silver|platinum)/i],
    ['金色金属', /(金色|黄金|玫瑰金|gold)/i],
    ['宝石/水晶', /(钻|宝石|水晶|晶体|gem|diamond|crystal)/i],
    ['珐琅/彩色填充', /(珐琅|enamel|彩色填充)/i],
    ['透明/半透明', /(透明|半透明|translucent|transparent)/i],
    ['镜面高光', /(镜面|抛光|高反射|polished|mirror)/i],
  ])
  const colorTags = collectRuleTags(value, [
    ['蓝色系', /(蓝|海蓝|湖蓝|blue|aqua)/i],
    ['白色/银白', /(白|银白|white)/i],
    ['暖金色', /(金|暖|gold|warm)/i],
    ['低饱和', /(低饱和|柔和|muted|soft)/i],
  ])
  const styleTags = collectRuleTags(value, [
    ['轻奢', /(轻奢|高级|premium|luxury)/i],
    ['未来感', /(未来|科技|futuristic|tech)/i],
    ['浪漫', /(浪漫|love|romantic)/i],
    ['日常佩戴', /(日常|daily|everyday)/i],
    ['礼品感', /(礼品|礼赠|gift)/i],
  ])
  const businessTags = uniqueCompact([
    ...collectRuleTags(value, [
      ['情侣', /(情侣|对戒|伴侣|恋人|couple|pair|lover)/i],
      ['情绪价值', /(情绪价值|治愈|陪伴|纪念|仪式感|祝福|幸运|promise|meaningful)/i],
      ['礼赠', /(礼赠|礼物|送礼|生日|节日|纪念日|gift|present)/i],
      ['婚庆/订婚', /(婚|订婚|结婚|婚庆|wedding|engagement)/i],
      ['年轻女性', /(女性|女生|少女|年轻|girl|women|female)/i],
      ['轻奢日常', /(轻奢|日常|通勤|everyday|daily)/i],
    ]),
    category === '戒指/珠宝首饰' ? '情绪价值' : '',
  ])

  return {
    category,
    shapeTags,
    materialTags,
    colorTags,
    styleTags,
    businessTags,
    summary: uniqueCompact([category, ...materialTags.slice(0, 2), ...shapeTags.slice(0, 2), ...businessTags.slice(0, 2)]).join(' · '),
  }
}

function collectRuleTags(text, rules) {
  return rules.filter(([, pattern]) => pattern.test(text)).map(([label]) => label)
}

function uniqueCompact(values) {
  return Array.from(new Set((values || []).map((value) => String(value || '').trim()).filter(Boolean)))
}

function mergeProductKnowledgeBase(existingEntries, incomingEntries) {
  const merged = [...(Array.isArray(existingEntries) ? existingEntries : [])].map(normalizeProductKnowledgeEntry).filter(Boolean)
  for (const incoming of incomingEntries.map(normalizeProductKnowledgeEntry).filter(Boolean)) {
    const existingIndex = merged.findIndex(
      (entry) => (incoming.imageUrl && entry.imageUrl === incoming.imageUrl) || entry.name === incoming.name,
    )
    if (existingIndex >= 0) {
      merged[existingIndex] = {
        ...merged[existingIndex],
        ...incoming,
        id: merged[existingIndex].id,
        createdAt: merged[existingIndex].createdAt,
        enabled: merged[existingIndex].enabled !== false,
        updatedAt: Date.now(),
        tags: uniqueCompact([...(merged[existingIndex].tags || []), ...(incoming.tags || [])]),
        businessTags: uniqueCompact([...(merged[existingIndex].businessTags || []), ...(incoming.businessTags || [])]),
      }
    } else {
      merged.unshift(incoming)
    }
  }
  return merged.sort((left, right) => right.updatedAt - left.updatedAt).slice(0, 120)
}

function selectRelevantProductKnowledge({ entries, brief, analyses, limit = 8 }) {
  const query = [brief, ...(analyses || []).map((item) => `${item.name || ''} ${item.analysis || ''} ${item.body || ''}`)]
    .join(' ')
    .toLowerCase()
  const queryTokens = new Set(
    query
      .split(/[\s,，。；;、/|]+/)
      .map((token) => token.trim())
      .filter((token) => token.length >= 2),
  )
  const weightedNeedles = [
    ['情侣', 5],
    ['对戒', 5],
    ['情绪价值', 5],
    ['礼赠', 5],
    ['婚庆/订婚', 4],
    ['蝴蝶兰', 5],
    ['海洋', 4],
    ['蓝色系', 3],
    ['银色金属', 3],
    ['自然仿生', 3],
    ['宝石/水晶', 2],
  ]

  return (entries || [])
    .map((entry) => {
      const text = [entry.name, entry.category, entry.summary, ...(entry.tags || []), ...(entry.businessTags || [])]
        .join(' ')
        .toLowerCase()
      const tokenScore = Array.from(queryTokens).reduce((score, token) => score + (text.includes(token) ? 1 : 0), 0)
      const weightedScore = weightedNeedles.reduce((score, [needle, weight]) => {
        const hitQuery = query.includes(needle.toLowerCase())
        const hitEntry = text.includes(needle.toLowerCase())
        return score + (hitQuery && hitEntry ? weight : 0)
      }, 0)
      return {
        ...entry,
        _score: tokenScore + weightedScore + (entry.source === 'generated-concept' ? 0.6 : 0) + (entry.updatedAt || 0) / 1e14,
      }
    })
    .sort((left, right) => right._score - left._score)
    .slice(0, limit)
    .map((entry) => {
      const nextEntry = { ...entry }
      delete nextEntry._score
      return nextEntry
    })
}

function compactDesignLabReportForGeneration(report) {
  const value = String(report || '')
  const sections = ['核心寓意', '双戒呼应', '母题转译', '材质逻辑', '礼赠卖点', '新品图像生成蓝图', '负向约束']
  const picked = sections
    .map((label) => {
      const index = value.indexOf(label)
      if (index < 0) return ''
      return value.slice(index, index + 520)
    })
    .filter(Boolean)
    .join('\n\n')
  return (picked || value).slice(0, 2400)
}

function formatProductKnowledgeForPrompt(entries, { maxEntries = 6, maxDnaLength = 360 } = {}) {
  return (entries || [])
    .slice(0, maxEntries)
    .map(
      (entry, index) =>
        `知识库 DNA ${index + 1}：${entry.name}\n类别：${entry.category}\n标签：${(entry.tags || []).slice(0, 8).join('、')}\n商业定位：${(entry.businessTags || []).slice(0, 5).join('、') || '未标注'}\n摘要：${entry.summary}\nDNA：${String(entry.dna || '').slice(0, maxDnaLength)}`,
    )
    .join('\n\n---\n\n')
}

function dedupeDesignLabReferences(references) {
  const seen = new Set()
  return (references || []).filter((reference) => {
    if (!reference.imageUrl) return false
    if (seen.has(reference.imageUrl)) return false
    seen.add(reference.imageUrl)
    return true
  })
}

function createImageBranchNodes(sourceNode, count) {
  const sourceName = sourceNode.data?.name || '图片节点'
  return Array.from({ length: count }, (_, index) => {
    const column = Math.floor(index / 3) + 1
    const row = index % 3
    return {
      ...sourceNode,
      id: id(),
      selected: false,
      position: {
        x: sourceNode.position.x + 340 * column,
        y: sourceNode.position.y + (row - 1) * 260,
      },
      data: {
        ...sourceNode.data,
        name: `${sourceName} 分支 ${index + 2}`,
        imageUrl: '',
        imageWidth: null,
        imageHeight: null,
        body: sourceNode.data?.controlPrompt || sourceNode.data?.body || '',
        error: '',
        loading: false,
        generationProgress: null,
        generationStatus: '',
        generationStartedAt: null,
      },
    }
  })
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

function isTransientImageGenerationError(error) {
  return /官方算力限制|请求数量过多|No image was returned|上游没有返回|没有返回可用图片|图片通道|生成通道|503|502|504|rate limit|capacity|timeout|超时|稍后再试/i.test(
    String(error || ''),
  )
}

function buildWorkspaceSnapshot({ projects, activeProjectId, nodes, edges, viewport, generationHistory }) {
  const normalizedProjects = Array.isArray(projects) && projects.length ? projects : [createWorkspaceProject('默认项目')]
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
    activeProjectId: normalizedProjects.some((project) => project.id === activeProjectId)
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
    const history = Array.isArray(snapshot.histories?.[project.id]) ? snapshot.histories[project.id] : []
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

function formatFileSize(bytes) {
  const value = Number(bytes) || 0
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`
  if (value >= 1024) return `${Math.round(value / 1024)} KB`
  return `${value} B`
}

function buildCommercialStructureDirective(structureType) {
  const directives = {
    ecommerce_main:
      '画面结构：产品占画面主导位置，背景干净高级，卖点一眼可见，边缘清晰，适合电商缩略图；不要复杂故事化场景，不要喧宾夺主的道具。',
    brand_poster:
      '画面结构：品牌广告主视觉，产品是视觉中心，构图有高级留白和视觉节奏，背景、道具、光影围绕产品形成记忆点，适合海报和首屏头图。',
    social_ad:
      '画面结构：社媒广告感，前 1 秒抓眼，主体大而明确，色彩和光影有冲击力，画面信息简洁，适合移动端竖屏浏览和信息流投放。',
    detail_scene:
      '画面结构：详情页场景图，突出真实使用环境、尺寸感、材质触感和功能卖点，镜头更贴近产品细节，适合承接购买决策。',
    product_mood:
      '画面结构：产品氛围图，强调情绪、质感、光影和生活方式联想，背景和道具更克制，整体像高端品牌画册。',
    campaign_keyvisual:
      '画面结构：Campaign 主视觉，具备完整广告大片感，可延展成一组系列视觉，主题明确、构图完整、视觉语言统一。',
  }
  return directives[structureType] || directives.brand_poster
}

function buildDesignLabSemanticSignals({ brief, direction, analyses, knowledgeEntries }) {
  const source = [brief, direction, ...(analyses || []).map((item) => item.analysis || item.name), ...(knowledgeEntries || []).map((entry) => `${entry.summary} ${(entry.tags || []).join(' ')}`)].join('\n')
  const profile = inferProductKnowledgeProfile(source)
  const coupleMode = /(情侣|对戒|伴侣|恋人|婚|订婚|礼赠|情绪价值|couple|pair|lover|wedding|engagement|gift)/i.test(source)
  const orchidMode = /(蝴蝶兰|兰花|orchid)/i.test(source)
  const oceanMode = /(海洋|水纹|浪|蓝|ocean|wave|blue|aqua)/i.test(source)
  const signals = [
    {
      label: '关系寓意',
      designUse: coupleMode
        ? '把“两个人同源不同形、靠近成完整意义”作为结构骨架，而不是只做两枚相似戒指。'
        : '先定义产品代表的情绪和人群，再让造型、材质和细节为这个故事服务。',
      evidence: ['情侣、情绪价值、礼赠类产品需要可讲述的关系结构。'],
    },
    {
      label: '符号母题',
      designUse: orchidMode
        ? '蝴蝶兰必须转译成戒臂开合曲线、花蕊点位、茎线交汇和花瓣层次，形成可见设计语言。'
        : oceanMode
        ? '海洋/水纹必须转译成流动曲线、半透明蓝色材质、潮汐层次和光影折射。'
        : '从样品里提取最有辨识度的轮廓、纹理或材质秩序，转成新的结构系统。',
      evidence: [...profile.shapeTags, ...profile.colorTags].slice(0, 3),
    },
    {
      label: '材质工艺',
      designUse: '明确金属、宝石、珐琅/水晶、镶嵌和表面纹理的职责，避免只生成普通银戒。材质要服务寓意。',
      evidence: profile.materialTags.slice(0, 4),
    },
    {
      label: '佩戴与礼赠',
      designUse: '保证产品真实可佩戴、比例舒服，同时保留纪念日/告白/礼赠场景的一句话卖点。',
      evidence: profile.businessTags.slice(0, 4),
    },
    {
      label: '禁用平庸',
      designUse: '禁止普通婚戒、随机波纹、无意义蓝线、同款换色、只堆钻或只换背景；每个细节都要有解释。',
      evidence: ['必须输出有设计语言的新品，而不是泛化相似款。'],
    },
  ]

  return {
    query: '设计语言语义引擎',
    windowDays: 0,
    signals,
    sources: [],
  }
}

async function requestDesignLabStrategyReport({ brief, direction, benchmark, analyses, knowledgeEntries, trendData }) {
  const directionOption =
    productDesignLabDirectionOptions.find((option) => option.value === direction) || productDesignLabDirectionOptions[0]
  const localReport = buildProductDesignLabLocalReport({
    brief,
    direction,
    benchmark,
    analyses,
    knowledgeEntries,
    trendData,
  })
  const compactReport = compactDesignLabStrategyInput(localReport)
  const messages = [
    {
      role: 'system',
      content: [
        '你是行业大拿级珠宝产品设计总监，负责把样品 DNA 转成真正可落地的新品设计语言。',
        '必须输出严格 JSON，不要 Markdown，不要解释，不要额外字段。',
        'JSON schema: {"coreMeaning":"","symbolMotif":"","pairStructure":"","formRules":"","materialCraft":"","emotionalGiftValue":"","generationBlueprint":"","negativePrompt":""}',
        '每个字段必须是中文，60-180 字，具体、可执行，不能写空泛趋势词。',
        '情侣/对戒/礼赠/情绪价值任务必须有成对关系结构：共同 DNA、男女差异、靠近后的完整符号、分开佩戴的独立意义。',
        '自然、花卉、海洋、星光等元素必须转译成戒臂曲线、宝石点位、镶口、纹理、材质分区，不能只是贴图案。',
        'generationBlueprint 必须能直接喂给图像模型，写清主体、可见结构、材质、光影、背景、视角和商业质感。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `用户新品方向：${String(brief || '').trim() || '根据样品 DNA 设计全新产品'}`,
        `选择的商业设计方向：${directionOption.label}。${directionOption.description}`,
        `样品和知识库数量：${(analyses || []).length} 张新样品，${(knowledgeEntries || []).length} 条长期 DNA。`,
        '已压缩整理的产品 DNA 和语义信号如下：',
        compactReport,
        '请输出严格 JSON 蓝图。必须保持高质量设计语言，不要本地兜底，不要降低标准。',
      ].join('\n\n'),
    },
  ]

  let lastError = ''
  for (const attempt of [
    { stream: true, maxCompletionTokens: 1300, report: compactReport },
    { stream: true, maxCompletionTokens: 1000, report: clampPromptLength(compactReport, 2200) },
  ]) {
    try {
      const response = await fetch('/api/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: textGenerationModel,
          temperature: 0.12,
          response_format: { type: 'json_object' },
          max_completion_tokens: attempt.maxCompletionTokens,
          stream: attempt.stream,
          messages: messages.map((message) =>
            message.role === 'user'
              ? {
                  ...message,
                  content: String(message.content).replace(compactReport, attempt.report),
                }
              : message,
          ),
        }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(result.error || 'gpt-5.5 设计语言生成失败')
      }
      const blueprint = parseDesignBlueprintJson(result.content)
      if (!isValidDesignBlueprint(blueprint)) {
        throw new Error('gpt-5.5 没有返回完整的设计语言 JSON 蓝图')
      }
      return buildDesignLabReportFromBlueprint({
        brief,
        directionOption,
        benchmark,
        analyses,
        knowledgeEntries,
        trendData,
        blueprint,
      })
    } catch (error) {
      lastError = error.message || 'gpt-5.5 设计语言生成失败'
    }
  }

  throw new Error(`gpt-5.5 设计语言蓝图生成失败，没有切换模型、没有本地兜底、没有降质量。最后一次错误：${lastError}`)
}

function compactDesignLabStrategyInput(report) {
  const value = String(report || '')
  const sections = [
    '用户输入',
    '1. 样品产品 DNA 学习',
    '1.1 长期产品知识库调用',
    '2. 设计语言语义信号',
    '3. 可迁移设计元素',
    '4. 全新产品设计策略',
    '5. 新品图像生成蓝图',
    '6. 负向约束',
  ]

  const picked = sections
    .map((label) => {
      const index = value.indexOf(label)
      if (index < 0) return ''
      return value.slice(index, index + (label.includes('DNA') ? 700 : 460))
    })
    .filter(Boolean)
    .join('\n\n')

  return clampPromptLength(picked || value, 3400)
}

function parseDesignBlueprintJson(content) {
  const value = String(content || '').trim()
  const direct = parseJsonSafe(value)
  if (direct) return direct
  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]
  const fencedJson = parseJsonSafe(fenced)
  if (fencedJson) return fencedJson
  const start = value.indexOf('{')
  const end = value.lastIndexOf('}')
  if (start >= 0 && end > start) {
    return parseJsonSafe(value.slice(start, end + 1))
  }
  return null
}

function isValidDesignBlueprint(blueprint) {
  if (!blueprint || typeof blueprint !== 'object') return false
  return [
    'coreMeaning',
    'symbolMotif',
    'pairStructure',
    'formRules',
    'materialCraft',
    'emotionalGiftValue',
    'generationBlueprint',
    'negativePrompt',
  ].every((key) => String(blueprint[key] || '').trim().length >= 12)
}

function buildDesignLabReportFromBlueprint({ brief, directionOption, benchmark, analyses, knowledgeEntries, trendData, blueprint }) {
  const visibleBrief = String(brief || '').trim() || '学习投喂样品的设计 DNA，生成有寓意、有结构语言、有商业卖点的全新产品。'
  const semanticSignals = (trendData?.signals || [])
    .map((signal, index) => `${index + 1}. ${signal.label}：${signal.designUse}`)
    .join('\n')
  const knowledgeSummary = (knowledgeEntries || [])
    .slice(0, 6)
    .map((entry, index) => `${index + 1}. ${entry.name}：${entry.summary}；标签：${(entry.tags || []).slice(0, 6).join('、')}`)
    .join('\n')

  return clampPromptLength(
    [
      `用户输入 / 产品关键词 / 设计元素：${visibleBrief}`,
      `设计任务方向：${directionOption.label}。${directionOption.description}`,
      `参考工作法：${formatDesignBenchmarkCase(benchmark)}`,
      `已学习样品数量：${(analyses || []).length} 张；启用长期知识：${(knowledgeEntries || []).length} 条`,
      '',
      '1. 样品 DNA 与知识库摘要',
      knowledgeSummary || '本次主要使用当前上传样品 DNA。',
      '',
      '2. 设计语言语义信号',
      semanticSignals || '以用户输入的情侣、情绪价值、礼赠和产品 DNA 作为主设计信号。',
      '',
      '核心寓意',
      blueprint.coreMeaning,
      '',
      '符号母题',
      blueprint.symbolMotif,
      '',
      '双戒关系结构',
      blueprint.pairStructure,
      '',
      '造型与比例',
      blueprint.formRules,
      '',
      '材质与工艺',
      blueprint.materialCraft,
      '',
      '情绪价值与礼赠卖点',
      blueprint.emotionalGiftValue,
      '',
      '图像生成蓝图',
      blueprint.generationBlueprint,
      '',
      '负向约束',
      blueprint.negativePrompt,
    ].join('\n'),
    5600,
  )
}

function buildDesignLabGenerationPrompt({ brief, direction, benchmark, report, itemCount }) {
  const directionOption =
    productDesignLabDirectionOptions.find((option) => option.value === direction) || productDesignLabDirectionOptions[0]
  return clampPromptLength([
    '任务：基于用户投喂的产品样品图、长期产品知识库和设计语言蓝图，设计一个全新的商业级产品概念图。',
    `用户目标 / 关键词 / 设计元素：${String(brief || '').trim() || '学习样品设计 DNA，生成有寓意、有结构语言、有商业卖点的全新产品。'}`,
    `设计任务方向：${directionOption.label}。${directionOption.description}`,
    `参考工作法：${formatDesignBenchmarkCase(benchmark)}`,
    `已投喂产品样品数量：${itemCount} 张。`,
    '核心要求：不要复刻样品，不要只把原产品换背景；要学习样品的设计 DNA、材质语言、结构思路和品牌气质，再把用户输入的寓意转译成可见结构。',
    '新品必须有清晰的造型创新、材质组合、结构细节、卖点和商业发布质感；必须能看出设计语言，不允许生成普通戒指或随机装饰。',
    '如果是情侣对戒：画面必须是一对产品，能看出同源不同形、男女差异、共同符号和靠近后的完整关系结构。',
    '如果有自然/花卉/海洋/星光等母题：必须落实到戒臂曲线、宝石点位、纹理走向、镶口结构和材质分区，不能只做表面花纹。',
    '生成方向：输出单张高级产品概念渲染/商业发布图，产品为绝对主角，背景简洁高级，光影真实，细节清晰，可作为新品设计提案首图。',
    '负向约束：不要生成原产品复制品、不要简单同款换色、不要普通婚戒、不要无意义波纹、不要只加蓝色线条、不要廉价塑料质感、不要结构混乱、不要乱码文字、不要低清晰度、不要无关人物或杂乱道具。',
    `设计策略报告：${String(report || '').trim()}`,
  ].join('\n'), 3400)
}

function buildDesignLabConceptBlueprint({ brief, report, knowledgeEntries, trendData }) {
  const source = [brief, report, formatProductKnowledgeForPrompt(knowledgeEntries || [], { maxEntries: 4, maxDnaLength: 180 })].join('\n')
  const coupleMode = /(情侣|对戒|伴侣|恋人|婚|订婚|礼赠|情绪价值|couple|pair|lover|wedding|engagement|gift)/i.test(source)
  const orchidMode = /(蝴蝶兰|兰花|orchid)/i.test(source)
  const oceanMode = /(海洋|水纹|浪|蓝|ocean|wave|blue|aqua)/i.test(source)
  const trendLabels = (trendData?.signals || []).map((signal) => signal.label).slice(0, 4).join('、')
  const name = coupleMode
    ? orchidMode
      ? '并蒂兰语情侣对戒'
      : oceanMode
      ? '潮汐共生情侣对戒'
      : '双向奔赴情侣对戒'
    : oceanMode
    ? '潮汐生长新品概念'
    : '共生序列新品概念'

  return {
    name,
    mode: coupleMode ? 'couple-ring' : 'new-product',
    meaning: coupleMode
      ? '以“两个独立个体在同一条生命线中相遇”为核心寓意，表达陪伴、承诺、情绪价值与礼赠仪式感。'
      : '以样品 DNA 为基础，把材质、结构和趋势元素转译为具有市场识别度的全新产品。',
    coupleStructure: coupleMode
      ? '必须是一对戒：男戒更克制稳重，女戒更轻盈精致；两枚戒指共享同一条隐藏曲线/纹理，靠近时形成完整符号，分开佩戴也各自成立。'
      : '产品需要有清晰主结构和可解释的细节系统，不能只是装饰堆叠。',
    motifTranslation: orchidMode
      ? '蝴蝶兰花瓣转译为戒臂外侧的柔和开合曲线，花蕊转译为主石/点钻位置，兰花茎线转译为两枚戒指的交汇线。'
      : oceanMode
      ? '海浪与潮汐转译为戒臂内外双曲线，蓝色半透明材质作为情感记忆点，表达关系的流动和陪伴。'
      : '把样品中的材质、纹理、比例和细节密度转译为新的结构语言，不直接复制原造型。',
    materialLogic: oceanMode
      ? '银色高抛光金属代表理性承诺，蓝色半透明珐琅/水晶纹理代表情绪记忆，小钻作为关系节点而非普通装饰。'
      : '高反射金属负责高级感，局部宝石/珐琅负责记忆点，细密纹理负责工艺可信度。',
    giftValue: coupleMode
      ? '适合作为情侣纪念日、告白、订婚前礼赠或长期陪伴信物，卖点应围绕“同源不同形、靠近成完整寓意、分开也彼此呼应”。'
      : '适合新品发布、系列扩展和礼赠场景，卖点围绕独特材质、结构创新和情绪价值。',
    trendUse: trendLabels || '模块化、个性化、情绪价值、自然材质与精致微距细节',
    checklist: [
      coupleMode ? '必须是一对戒，并有男戒/女戒差异与共同 DNA' : '必须是全新产品，不是原样复刻',
      '必须能解释设计寓意和结构来源',
      '必须有可识别的材质逻辑和工艺细节',
      '必须体现礼赠/情绪价值/商业卖点',
      '避免普通婚戒、普通花纹戒、随意加花、同款换色',
    ],
  }
}

function formatConceptBlueprintForPrompt(concept) {
  if (!concept) return ''
  return clampPromptLength([
    'MANDATORY PRODUCT DESIGN BLUEPRINT:',
    `Product name: ${concept.name}`,
    `Meaning: ${concept.meaning}`,
    `Couple / structure logic: ${concept.coupleStructure}`,
    `Motif translation: ${concept.motifTranslation}`,
    `Material logic: ${concept.materialLogic}`,
    `Gift and emotional value: ${concept.giftValue}`,
    `Trend usage: ${concept.trendUse}`,
    `Self-check: ${concept.checklist.join('；')}`,
    'The generated product must visibly express this concept. Do not output generic rings or decorative objects without meaning.',
  ].join('\n'), 1700)
}


function buildProductDesignLabLocalReport({ brief, direction, benchmark, analyses, knowledgeEntries, trendData }) {
  const directionOption =
    productDesignLabDirectionOptions.find((option) => option.value === direction) || productDesignLabDirectionOptions[0]
  const visibleBrief = String(brief || '').trim() || '学习投喂样品的设计 DNA，生成有寓意、有结构语言、有商业卖点的全新产品。'
  const productDna = analyses
    .map(
      (item, index) =>
        `产品图 ${index + 1}：${item.name}\n尺寸：${item.imageWidth || '?'}x${item.imageHeight || '?'}\n${String(item.analysis || '').trim()}`,
    )
    .join('\n\n')
  const knowledgeDna = (knowledgeEntries || [])
    .slice(0, 12)
    .map(
      (entry, index) =>
        `知识库 ${index + 1}：${entry.name}\n类别：${entry.category}\n标签：${(entry.tags || []).join('、')}\n商业定位：${(entry.businessTags || []).join('、') || '未标注'}\n摘要：${entry.summary}\nDNA：${entry.dna}`,
    )
    .join('\n\n')
  const trendSignals = (trendData?.signals || [])
    .map((signal, index) => {
      const evidence = (signal.evidence || []).slice(0, 2).join('；')
      return `${index + 1}. ${signal.label}：${signal.designUse}${evidence ? `\n   趋势证据：${evidence}` : ''}`
    })
    .join('\n')
  const trendSources = (trendData?.sources || [])
    .slice(0, 8)
    .map((source, index) => `${index + 1}. ${source.title}${source.source ? ` / ${source.source}` : ''}`)
    .join('\n')

  return [
    `用户输入 / 产品关键词 / 设计元素：${visibleBrief}`,
    `设计任务方向：${directionOption.label}。${directionOption.description}`,
    `参考工作法：${formatDesignBenchmarkCase(benchmark)}`,
    `设计语义来源：${trendData?.query || '根据产品 DNA 和用户关键词自动生成'}`,
    '',
    '1. 样品产品 DNA 学习',
    productDna || '当前没有新上传样品，本次将调用已启用的长期产品知识库。',
    '',
    '1.1 长期产品知识库调用',
    knowledgeDna || '暂无已启用的长期知识库条目。',
    '',
    '2. 设计语言语义信号',
    trendSignals || '未提取到明确设计语言标签，请重新输入更具体的产品关键词、寓意或目标人群。',
    '',
    '3. 可迁移设计元素',
    [
      '从样品中迁移：高级感、材质精度、结构秩序、细节密度、品牌气质、工艺可信度。',
      '从用户目标中迁移：情侣关系、情绪价值、礼赠仪式感、自然母题、材质记忆点和系列化表达。',
      '不能迁移：原产品的一比一轮廓、完全相同装饰、相同结构比例、直接复制的旧款设计。',
    ].join('\n'),
    '',
    '4. 全新产品设计策略',
    [
      '设计一个全新产品，而不是把样品做海报，也不是复制原产品。',
      '新品需要保留样品的品牌气质和材质可信度，同时把用户输入的寓意转译成新的造型、结构、功能或系列化卖点。',
      '如果用户输入包含情侣、对戒、礼赠、婚恋或情绪价值，必须进入情侣产品设计逻辑：一对产品要有共同 DNA、差异化角色、互补结构和可讲述寓意。',
      '设计元素不能只是装饰词。比如蝴蝶兰必须被转译为花瓣曲线、花蕊点位、兰花茎线或共生寓意，而不是简单贴花。',
      '产品本体必须清晰可见，适合用于产品提案、商业发布、众测或新品方向评审。',
      '画面呈现为高级产品概念渲染：干净背景、真实光影、精致材质、细节锐利、构图专业。',
    ].join('\n'),
    '',
    '5. 新品图像生成蓝图',
    [
      `基于已投喂的 ${analyses.length} 张样品图学习设计 DNA，结合设计语言蓝图，设计一款全新的${directionOption.label}。`,
      `同时调用 ${knowledgeEntries?.length || 0} 条长期产品知识库，把历史沉淀的设计语言、商业定位和禁改边界纳入新品设计。`,
      `重点商业定位：${uniqueCompact((knowledgeEntries || []).flatMap((entry) => entry.businessTags || [])).join('、') || '情侣、情绪价值、礼赠、轻奢日常'}`,
      '新品应体现样品的高级材质、精密工艺和品牌气质，但造型、结构、装饰细节和卖点必须有明确创新。',
      '画面为单品高级概念渲染/商业发布图，主体居中突出，材质真实，光影自然，背景干净，细节可检查。',
      `用户输入的关键词/设计元素：${visibleBrief}`,
    ].join('\n'),
    '',
    '6. 负向约束',
    '避免直接复制原样品、简单换背景、同款换色、无创新设计、无寓意、无情侣呼应、普通婚戒、普通花纹戒、随意加花、材质错误、结构混乱、廉价塑料感、比例变形、过度装饰、无关人物、无关道具、乱码文字、低清晰度、脏乱背景。',
    '',
    '7. 参考备注',
    trendSources || '本次重点采用样品 DNA、长期知识库和用户商业语义；外部趋势不再作为主链路。',
  ].join('\n')
}

function formatDesignBenchmarkCase(value) {
  const benchmark = productDesignBenchmarkCases.find((item) => item.value === value) || productDesignBenchmarkCases[0]
  return `${benchmark.source} / ${benchmark.label}：${benchmark.description}`
}

async function fetchDesignLabJson(url, options, retries = 2) {
  let lastError

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, options)
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(result.error || result.message || `请求失败(${response.status})`)
      }
      return result
    } catch (error) {
      lastError = error
      const message = String(error?.message || '')
      const canRetry = attempt < retries && /503|502|504|aborted|abort|fetch failed|network|timeout|超时|No image was returned|没有返回可用图片|没有图片输出|请求数量过多|限流|稍后再试/i.test(message)
      if (!canRetry) break
      await appWait(1600 + attempt * 1400)
    }
  }

  throw lastError || new Error('设计实验室请求失败')
}

function formatDesignLabError(error, fallback) {
  const message = String(error?.message || fallback || '任务失败')
  if (/aborted|abort|timed out/i.test(message)) {
    return `gpt-5.5 设计语言蓝图请求超时或被中断。系统没有切换模型、没有本地兜底、没有降低质量；请重新点击“开始新品设计”。原始错误：${message}`
  }
  if (/fetch failed|network|timeout/i.test(message)) {
    return `gpt-5.5 设计语言蓝图连接失败。系统没有切换模型、没有本地兜底、没有降低质量；请稍后重新点击“开始新品设计”。原始错误：${message}`
  }
  return message
}

function normalizeBatchImageFailure(message, count) {
  const text = String(message || '图片生成失败')
  if (/并发|请求数量过多|同步多图|n>1|rate limit|concurrent|throttle|限流/i.test(text)) {
    return `高质量批量生成 ${count} 张失败：${text}。当前请求仍保持 gpt-image-2 high，没有降质量、没有切换弱模型。`
  }
  return text
}

function buildHighQualityBatchPrompt(prompt, index, count) {
  if (count <= 1) return prompt
  return [
    prompt,
    '',
    `这是高质量批量生成的第 ${index + 1}/${count} 张候选方案。`,
    '必须保持同一核心创意、同一产品约束和同一商业风格；只允许在构图、镜头距离、光影层次、背景细节、广告卖点表达上做自然差异，不能降低产品质感，不能变成廉价风格。',
  ].join('\n')
}


function readImageDimensions(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve({ width: null, height: null })
      return
    }

    const image = new window.Image()
    image.onload = () => {
      resolve({ width: image.naturalWidth, height: image.naturalHeight })
    }
    image.onerror = () => {
      resolve({ width: null, height: null })
    }
    image.src = src
  })
}


function hasImageDataTransfer(dataTransfer) {
  if (!dataTransfer) return false
  return (
    Array.from(dataTransfer.files || []).some(isImageFile) ||
    Array.from(dataTransfer.items || []).some((item) => item.kind === 'file' && item.type.startsWith('image/'))
  )
}

function getImageFilesFromClipboard(clipboardData) {
  if (!clipboardData) return []

  const directFiles = Array.from(clipboardData.files || [])
    .filter(isImageFile)
    .map((file, index) => normalizeImportedImageFile(file, `clipboard-file-${index + 1}`))
    .filter(Boolean)
  if (directFiles.length) return directFiles

  if (!clipboardData.items) return []

  return Array.from(clipboardData.items)
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item, index) => normalizeImportedImageFile(item.getAsFile(), `clipboard-image-${index + 1}`))
    .filter(Boolean)
}

function getReactFlowNodeIdFromTarget(target) {
  if (!(target instanceof Element)) return ''
  return target.closest('.react-flow__node')?.dataset.id || ''
}

async function storeImportedImageFile(file) {
  const previewUrl = URL.createObjectURL(file)
  const dimensions = await readImageDimensions(previewUrl)
  URL.revokeObjectURL(previewUrl)

  let imageUrl
  try {
    const form = new FormData()
    form.append('file', file)
    const response = await fetch('/api/assets/upload', {
      method: 'POST',
      body: form,
    })
    const result = await response.json()
    if (!response.ok || !result.imageUrl) {
      throw new Error(result.error || 'Upload failed')
    }
    imageUrl = result.imageUrl
  } catch {
    imageUrl = await readFileAsDataUrl(file)
  }

  return {
    imageUrl,
    imageWidth: dimensions.width,
    imageHeight: dimensions.height,
  }
}

function safeFileName(name) {
  return (
    String(name || 'image')
      .replace(/\.[^.]+$/, '')
      .normalize('NFKD')
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'image'
  )
}

function extractCommercialPromptText(content) {
  const text = String(content || '').trim()
  if (!text) return ''

  const jsonText = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  try {
    const parsed = JSON.parse(jsonText)
    const prompt = String(parsed?.prompt || parsed?.optimizedPrompt || parsed?.positivePrompt || '').trim()
    if (prompt) return prompt
  } catch {
    // Some model gateways ignore JSON response_format and return plain text. Plain text is still acceptable.
  }

  return jsonText
}

function buildLocalOptimizedImagePrompt({ basePrompt, shortPrompt, referenceSummary }) {
  const intent = [basePrompt, shortPrompt].filter(Boolean).join('\n')
  if (!intent.trim()) return ''
  const normalizedIntent = intent.trim()
  const isReplacementTask = /(替换|换成|更换|戴上|带上|佩戴|放到|放进|融合|合成|保持一致|只改|replace|swap|wear|put|insert|composite)/i.test(
    normalizedIntent,
  )
  const isProductTask = /(产品|商品|戒指|钻戒|首饰|珠宝|包|鞋|服装|香水|手表|ring|jewelry|product)/i.test(
    normalizedIntent,
  )
  const taskLine = isReplacementTask
    ? '任务类型：参考图约束下的局部图像编辑/产品替换。'
    : '任务类型：根据描述进行商业级图像生成或视觉升级。'
  const productLine = isProductTask
    ? '产品要求：严格保持产品参考的造型、材质、颜色、结构比例、关键装饰和识别细节，不要泛化成相似款。'
    : '主体要求：明确主体关系和视觉重点，避免生成无关人物、无关物体或杂乱背景。'
  return [
    taskLine,
    `核心需求：${normalizedIntent}`,
    `参考图信息：${referenceSummary || '无参考图'}`,
    productLine,
    '画面要求：构图清晰，主体突出，镜头角度自然，光影真实，材质纹理细腻，色彩统一，具备高级商业广告质感。',
    isReplacementTask
      ? '编辑约束：以目标画面为底图，只修改用户指定区域，保持人物/手部姿态、背景、文字排版、光线方向和整体构图尽量不变。'
      : '生成约束：围绕核心描述补齐合理场景、氛围、景别、镜头和细节，不偏离原始意图。',
    '负向约束：不要重绘无关区域，不要改变主体身份，不要新增杂乱元素，不要过度美颜、卡通化、低清晰度、畸形结构或不真实光影。',
  ].join('\n')
}

function isUsableReversePromptText(prompt) {
  const value = String(prompt || '').trim()
  if (value.length < 12) return false
  if (value === '[object Object]') return false
  if (/^[?\s]+$/.test(value)) return false
  if (/基于当前图片内容生成商业级图像提示词/.test(value)) return false
  if (/^(基于当前图片内容|画面核心描述|当前图片|图片节点|image)$/i.test(value)) return false
  if (/\.(png|jpe?g|webp|gif)\b/i.test(value) && value.length < 120) return false
  if (/^(抱歉|无法|不能|我不能|作为)/.test(value)) return false
  return true
}

function isEditableTarget(target) {
  if (!(target instanceof HTMLElement)) return false
  const tagName = target.tagName.toLowerCase()
  return (
    tagName === 'input' ||
    tagName === 'textarea' ||
    tagName === 'select' ||
    target.isContentEditable ||
    Boolean(target.closest('[contenteditable="true"]'))
  )
}

function isImageDisplayTarget(target) {
  return target instanceof HTMLElement && Boolean(target.closest('.generated-image-frame, .generated-image'))
}

function getClientPoint(event) {
  if ('clientX' in event && 'clientY' in event) {
    return { x: event.clientX, y: event.clientY }
  }

  const touch = event.changedTouches?.[0] || event.touches?.[0]
  return touch ? { x: touch.clientX, y: touch.clientY } : null
}

export default function App() {
  return (
    <ReactFlowProvider>
      <FlowApp />
    </ReactFlowProvider>
  )
}

