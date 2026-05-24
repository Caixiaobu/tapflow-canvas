// @ts-check

/**
 * @typedef {import('./types').TapNode} TapNode
 * @typedef {import('./types').TapNodeData} TapNodeData
 * @typedef {import('./types').NodeType} NodeType
 * @typedef {import('./types').ImageQuality} ImageQuality
 * @typedef {import('./types').ImageTaskMode} ImageTaskMode
 * @typedef {import('./types').ReferenceImage} ReferenceImage
 * @typedef {import('./types').ImageGenerationResult} ImageGenerationResult
 */

import {
  imageBranchRetryMaxAttempts,
  imageGenerationProgressCeiling,
  imageGenerationProgressFloor,
  imageTaskModeOptions,
  modelOptions,
  typeConfig,
} from './constants'

function id() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)
}

function clampProgress(value, min = 0, max = 100) {
  const number = Number(value)
  if (!Number.isFinite(number)) return min
  return Math.min(max, Math.max(min, Math.round(number)))
}

function getEstimatedImageProgress(startedAt, now = Date.now()) {
  const start = Number(startedAt) || now
  const elapsedSeconds = Math.max(0, now - start) / 1000
  const easedProgress = imageGenerationProgressFloor + (1 - Math.exp(-elapsedSeconds / 18)) * 88
  return clampProgress(easedProgress, imageGenerationProgressFloor, imageGenerationProgressCeiling)
}

async function fetchImageRouteJson(payload, options = {}) {
  const response = await fetch('/api/images/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: options.signal,
  })
  const responseText = await response.text()
  let result
  try {
    result = responseText ? JSON.parse(responseText) : {}
  } catch {
    result = {}
  }
  if (!response.ok) {
    throw new Error(result.error || responseText || `图片生成失败(${response.status})`)
  }
  return result
}

async function fetchImageRouteJsonWithHighQualityRetry(payload, retries = 1, options = {}) {
  let lastError
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      throwIfAborted(options.signal)
      return await fetchImageRouteJson(payload, options)
    } catch (error) {
      lastError = error
      if (isAbortError(error) || options.signal?.aborted) break
      if (attempt >= retries || !isHighQualityImageRetryableError(error)) break
      await appWait(5000 + attempt * 5000, options.signal)
    }
  }
  if (options.signal?.aborted || isAbortError(lastError)) {
    throw new Error('图片生成请求已中断。系统没有降质量、没有切换弱模型。')
  }
  throw lastError || new Error('图片生成失败')
}

async function fetchImageRouteJsonUntilHighQualityResult(payload, options = {}) {
  let lastError
  for (let attempt = 1; attempt <= imageBranchRetryMaxAttempts; attempt += 1) {
    try {
      return await fetchImageRouteJsonWithHighQualityRetry(payload, 1, options)
    } catch (error) {
      lastError = error
      if (options.signal?.aborted || isAbortError(error) || !isHighQualityImageRetryableError(error)) {
        throw error
      }
      options.onRetry?.(attempt, error)
      await appWait(highQualityBranchRetryDelayMs(attempt), options.signal)
    }
  }
  throw lastError || new Error('图片生成失败')
}

function isAbortError(error) {
  return error?.name === 'AbortError' || /aborted|abort/i.test(String(error?.message || ''))
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw new Error('图片生成请求已取消')
  }
}

function isHighQualityImageRetryableError(error) {
  return /503|502|504|timeout|超时|fetch failed|network|No image was returned|没有返回可用图片|没有图片输出|请求数量过多|限流|稍后再试|upstream did not return/i.test(
    String(error?.message || ''),
  )
}

function highQualityBranchRetryDelayMs(attempt) {
  return Math.min(45000, 8000 + attempt * 3000)
}

/**
 * @param {ImageGenerationResult} result
 * @returns {string}
 */
function firstImageUrlFromResult(result) {
  return imageUrlsFromResult(result)[0] || ''
}

/**
 * @param {ImageGenerationResult} result
 * @returns {string[]}
 */
function imageUrlsFromResult(result) {
  const imageUrls = Array.isArray(result?.imageUrls) ? result.imageUrls.filter(Boolean) : []
  return imageUrls.length ? imageUrls : [result?.imageUrl].filter(Boolean)
}

/**
 * @param {string} value
 * @returns {ImageQuality}
 */
function normalizeImageQuality(value) {
  if (['high', 'quality', '质量', '高的', '高质量'].includes(value)) return 'high'
  if (['medium', '中等的', '中等'].includes(value)) return 'medium'
  if (['low', '低的', '低质量'].includes(value)) return 'low'
  return 'high'
}

function normalizeImageBatchCount(value) {
  const numeric = Number(value)
  return [1, 3, 5, 7, 9].includes(numeric) ? numeric : 1
}

function normalizeImageTaskMode(value) {
  const mode = String(value || 'auto').trim()
  return imageTaskModeOptions.some((option) => option.value === mode) ? mode : 'auto'
}

function clampNumber(value, min, max) {
  if (max < min) return min
  return Math.min(Math.max(value, min), max)
}

function overlapArea(rectA, rectB) {
  const width = Math.max(0, Math.min(rectA.right, rectB.right) - Math.max(rectA.left, rectB.left))
  const height = Math.max(0, Math.min(rectA.bottom, rectB.bottom) - Math.max(rectA.top, rectB.top))
  return width * height
}

function attachedPanelStyle({
  nodeId,
  selector,
  expanded,
  expandedWidth,
  collapsedWidth,
  expandedHeight,
  collapsedHeight,
  topAccessoryHeight = 0,
}) {
  const nodeElement = document.querySelector(`.react-flow__node[data-id="${nodeId}"]`)
  if (!nodeElement) return null

  const anchor = nodeElement.getBoundingClientRect()
  const panelElement = document.querySelector(selector)
  const gap = 14
  const safe = { top: 76 + topAccessoryHeight, right: 12, bottom: 12, left: 12 }
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const width = Math.min(expanded ? expandedWidth : collapsedWidth, viewportWidth - safe.left - safe.right)
  const measuredHeight = panelElement?.offsetHeight || panelElement?.scrollHeight
  const preferredHeight = measuredHeight || (expanded ? expandedHeight : collapsedHeight)
  const height = Math.min(preferredHeight, viewportHeight - safe.top - safe.bottom)
  const maxLeft = viewportWidth - safe.right - width
  const maxTop = viewportHeight - safe.bottom - height
  const centerX = anchor.left + anchor.width / 2
  const centerY = anchor.top + anchor.height / 2
  const candidates = [
    { placement: 'below', preference: 0, left: centerX - width / 2, top: anchor.bottom + gap },
    { placement: 'right', preference: 800, left: anchor.right + gap, top: centerY - height / 2 },
    { placement: 'left', preference: 900, left: anchor.left - gap - width, top: centerY - height / 2 },
    { placement: 'above', preference: 1000, left: centerX - width / 2, top: anchor.top - gap - height },
    { placement: 'dock', preference: 1400, left: viewportWidth / 2 - width / 2, top: viewportHeight - safe.bottom - height },
  ]
  const otherNodeRects = Array.from(document.querySelectorAll('.react-flow__node'))
    .filter((element) => element.dataset.id !== nodeId)
    .map((element) => element.getBoundingClientRect())

  return candidates
    .map((candidate) => {
      const left = clampNumber(candidate.left, safe.left, maxLeft)
      const top = clampNumber(candidate.top, safe.top, maxTop)
      const rect = { left, top, right: left + width, bottom: top + height }
      const selectedOverlap = overlapArea(rect, anchor)
      const otherOverlap = otherNodeRects.reduce((total, nodeRect) => total + overlapArea(rect, nodeRect), 0)

      return {
        ...candidate,
        left,
        top,
        width,
        maxHeight: height,
        score: candidate.preference + selectedOverlap * 200 + otherOverlap,
      }
    })
    .sort((left, right) => left.score - right.score)[0]
}

/**
 * @param {NodeType} type
 * @param {{ x: number, y: number }} position
 * @param {string} [name]
 * @param {Partial<TapNodeData>} [overrides]
 * @returns {TapNode}
 */
function makeNode(type, position, name, overrides = {}) {
  const config = typeConfig[type]
  return {
    id: id(),
    type: 'tapNode',
    position,
    data: {
      nodeType: type,
      name: name || config.label,
      body: overrides.body || config.preview,
      model: overrides.model || modelOptions[config.modelGroup][0],
      cameraMove: overrides.cameraMove || '推',
      focalLength: overrides.focalLength || 35,
      aperture: overrides.aperture || 2.8,
      depth: overrides.depth || 52,
      focusTracking: overrides.focusTracking ?? true,
      lightAngle: overrides.lightAngle || 45,
      size: overrides.size || '16:9',
      runs: overrides.runs || 2,
      loading: overrides.loading || false,
      generationProgress: overrides.generationProgress ?? null,
      generationStatus: overrides.generationStatus || '',
      generationStartedAt: overrides.generationStartedAt || null,
      imageUrl: overrides.imageUrl || '',
      imageWidth: overrides.imageWidth || null,
      imageHeight: overrides.imageHeight || null,
      controlPrompt: overrides.controlPrompt || '',
      controlSize: overrides.controlSize || 'auto',
      controlQuality: overrides.controlQuality || 'high',
      controlTaskMode: overrides.controlTaskMode || 'auto',
      panelExpanded: overrides.panelExpanded || false,
      error: overrides.error || '',
    },
  }
}

function appWait(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }
    const timer = window.setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
  })
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error || new Error('File read failed'))
    reader.readAsDataURL(file)
  })
}

async function dataUrlToFile(dataUrl, fileName) {
  const response = await fetch(dataUrl)
  const blob = await response.blob()
  return new File([blob], fileName, { type: blob.type || 'image/png' })
}

function isImageFile(file) {
  return Boolean(file && typeof file.type === 'string' && file.type.startsWith('image/'))
}

function extensionFromMimeType(mimeType) {
  if (/jpe?g/i.test(mimeType)) return 'jpg'
  if (/webp/i.test(mimeType)) return 'webp'
  if (/gif/i.test(mimeType)) return 'gif'
  if (/avif/i.test(mimeType)) return 'avif'
  return 'png'
}

function normalizeImportedImageFile(file, fallbackName = 'pasted-image') {
  if (!file) return null
  const extension = extensionFromMimeType(file.type || 'image/png')
  if (file.name) return file
  return new File([file], `${fallbackName}-${Date.now()}.${extension}`, { type: file.type || 'image/png' })
}

function getImageFilesFromDataTransfer(dataTransfer) {
  if (!dataTransfer) return []

  const files = Array.from(dataTransfer.files || [])
    .filter(isImageFile)
    .map((file, index) => normalizeImportedImageFile(file, `dragged-image-${index + 1}`))
    .filter(Boolean)

  if (files.length || !dataTransfer.items) return files

  return Array.from(dataTransfer.items)
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter(Boolean)
    .map((file, index) => normalizeImportedImageFile(file, `dragged-image-${index + 1}`))
    .filter(Boolean)
}

function clampPromptLength(value, maxLength = 6000) {
  const text = String(value || '').trim()
  return text.length > maxLength ? `${text.slice(0, maxLength)}\n[已自动压缩超长设计上下文]` : text
}

export {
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
}
