import { existsSync, openAsBlob, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { statSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { dirname, extname, isAbsolute, join, normalize, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'
import { getRuntimeSettings } from './runtimeSettings.mjs'

const defaultUpstreamUrl = 'https://dm-fox.rjj.cc/codex/v1/images/generations'
const defaultUpstreamEditUrl = 'https://dm-fox.rjj.cc/codex/v1/images/edits'
const defaultChatBaseUrl = 'https://code.newcli.com/codex/v1'
const defaultChatModel = 'gpt-5.4'
const maxBodyBytes = 96 * 1024 * 1024
const maxUploadBytes = 48 * 1024 * 1024
const upstreamTimeoutMs = Number(process.env.IMAGE_UPSTREAM_TIMEOUT_MS || 180000)
const batchImageTaskTimeoutMs = Number(process.env.IMAGE_BATCH_TASK_TIMEOUT_MS || 260000)
const imageChannelRetryRounds = readPositiveIntegerEnv('IMAGE_CHANNEL_RETRY_ROUNDS', 10)
const imageChannelRetryBaseDelayMs = readPositiveIntegerEnv('IMAGE_CHANNEL_RETRY_BASE_DELAY_MS', 8000)
const imageChannelRetryMaxDelayMs = readPositiveIntegerEnv('IMAGE_CHANNEL_RETRY_MAX_DELAY_MS', 30000)
const maxUpstreamAttempts = 5
const rootDir = fileURLToPath(new URL('.', import.meta.url))
const publicDir = join(rootDir, 'public')
const writableRootDir = process.env.TAPFLOW_DATA_DIR || rootDir
const writablePublicDir = process.env.TAPFLOW_DATA_DIR ? join(writableRootDir, 'public') : publicDir
const uploadsDir = join(writablePublicDir, 'uploads')
const generatedDir = process.env.TAPFLOW_DATA_DIR ? join(writableRootDir, 'generated') : join(publicDir, 'generated')
const referenceCacheDir = join(writableRootDir, '.tmp', 'references')
const imageSizeMap = {
  auto: '1024x1024',
  '1:1': '1024x1024',
  '1536x1536': '1024x1024',
  '1024x1024': '1024x1024',
  '16:9': '1536x1024',
  '1536x864': '1536x1024',
  '9:16': '1024x1536',
  '864x1536': '1024x1536',
  '4:3': '1536x1024',
  '1536x1152': '1536x1024',
  '3:4': '1024x1536',
  '1152x1536': '1024x1536',
  '3:2': '1536x1024',
  '1536x1024': '1536x1024',
  '2:3': '1024x1536',
  '1024x1536': '1024x1536',
}
loadLocalEnv()

export async function handleImageGeneration(req, res) {
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return
    }

    const settings = getRuntimeSettings()
    const imageSettings = settings.image || {}
    const chatSettings = settings.chat || {}
    const imageApiKey = imageSettings.apiKey || process.env.IMAGE_API_KEY || process.env.OPENAI_API_KEY
    const chatApiKey = chatSettings.apiKey || process.env.CHAT_API_KEY || process.env.CODEX_API_KEY
    if (!imageApiKey && !chatApiKey) {
      sendJson(res, 500, { error: 'Missing IMAGE_API_KEY on the server' })
      return
    }

    const body = await readJsonBody(req)
    const prompt = String(body.prompt || '').trim()
    const referenceImages = orderReferenceImages(normalizeReferenceImages(body))
    const explicitTaskMode = normalizeRequestedTaskMode(body.taskMode)
    if (!prompt) {
      sendJson(res, 400, { error: 'Prompt is required' })
      return
    }
    if (prompt.length > 8000) {
      sendJson(res, 400, { error: 'Prompt is too long' })
      return
    }

    const referencesWithDataUrls = []
    for (const reference of referenceImages.slice(0, 4)) {
      referencesWithDataUrls.push({
        ...reference,
        ...(await resolveReferenceImage(reference.imageUrl)),
      })
    }

    const taskPlan = normalizeImageTaskPlan(
      explicitTaskMode
        ? taskPlanFromExplicitMode(explicitTaskMode, referencesWithDataUrls)
        : referencesWithDataUrls.length
        ? await planImageTask(prompt, referencesWithDataUrls)
        : fallbackImageTaskPlan(prompt, referencesWithDataUrls),
      referencesWithDataUrls,
      prompt,
      explicitTaskMode,
    )
    const referenceRolePlan =
      taskPlan.taskType === 'reference_edit' && referencesWithDataUrls.length > 1
        ? await planReferenceRoles(prompt, referencesWithDataUrls)
        : null
    const orderedReferences =
      taskPlan.endpoint === 'edits' ? orderReferencesForEdit(referencesWithDataUrls, referenceRolePlan) : referencesWithDataUrls
    const promptWithReferences = referencesWithDataUrls.length
      ? await buildReferenceLockedPrompt(prompt, orderedReferences, taskPlan, referenceRolePlan)
      : normalizeImagePrompt(prompt)
    const requestedSize = String(body.size || 'auto').trim()
    const upstreamUrl = normalizeHttpsUrl(taskPlan.endpoint === 'edits'
      ? imageSettings.editApiUrl || process.env.IMAGE_EDIT_API_URL || deriveImageEditUrl(imageSettings.apiUrl || process.env.IMAGE_API_URL || defaultUpstreamUrl)
      : imageSettings.apiUrl || process.env.IMAGE_API_URL || defaultUpstreamUrl)
    const imageCount = normalizeImageCount(body.n)
    const payload = {
      model: imageSettings.model || process.env.IMAGE_MODEL || 'gpt-image-2',
      prompt: appendAspectInstruction(promptWithReferences, requestedSize),
      size: normalizeImageSize(requestedSize),
      quality: normalizeImageQuality(body.quality),
      n: imageCount,
    }
    const imageChannels = buildImageChannelCandidates({
      endpoint: taskPlan.endpoint,
      primaryUrl: upstreamUrl,
      imageApiKey,
      imageSettings,
      chatApiKey,
      chatSettings,
    })

    if (imageCount > 1) {
      const batchResult = await requestImageBatchAtFullQuality({
        candidates: imageChannels,
        payload,
        multipartImages: taskPlan.endpoint === 'edits' ? orderedReferences : [],
      })
      sendJson(res, 200, {
        imageUrl: batchResult.imageUrls[0],
        imageUrls: batchResult.imageUrls,
        revisedPrompt: batchResult.revisedPrompts[0] || '',
        revisedPrompts: batchResult.revisedPrompts,
        rawModel: payload.model,
        taskPlan: {
          ...taskPlan,
          referenceRolePlan,
        },
        uploadMode: batchResult.uploadMode,
        channelLabel: batchResult.channelLabel,
        attemptedChannels: batchResult.attemptedChannels,
        batchErrors: batchResult.batchErrors,
        requestedCount: batchResult.requestedCount,
        completedCount: batchResult.completedCount,
        partialBatch: batchResult.completedCount < batchResult.requestedCount,
        batchMode: 'full-quality-controlled-batch',
      })
      return
    }

    const {
      response: upstreamResponse,
      responseText,
      uploadMode,
      upstreamJson,
      normalized,
      attemptedChannels,
      channelLabel,
      retryRounds,
    } = await requestNormalizedImageFromImageChannels({
      candidates: imageChannels,
      payload,
      multipartImages: taskPlan.endpoint === 'edits' ? orderedReferences : [],
    })

    if (!upstreamResponse.ok) {
      const upstreamError = upstreamJson?.error?.message || upstreamJson?.error || responseText || 'Image generation failed'
      const error = normalizeImageChannelFailure(upstreamError, payload.n, attemptedChannels, retryRounds)
      sendJson(res, upstreamResponse.status, {
        error,
        batchUnsupported: payload.n > 1 && isUpstreamConcurrencyLimitText(upstreamError),
        attemptedChannels,
        retryRounds,
      })
      return
    }

    sendJson(res, 200, {
      imageUrl: normalized.imageUrl,
      imageUrls: normalized.imageUrls,
      revisedPrompt: normalized.revisedPrompt,
      revisedPrompts: normalized.revisedPrompts,
      rawModel: payload.model,
      taskPlan: {
        ...taskPlan,
        referenceRolePlan,
      },
      uploadMode,
      channelLabel,
      attemptedChannels,
      retryRounds,
    })
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Image proxy failed' })
  }
}

async function requestImageBatchAtFullQuality({ candidates, payload, multipartImages = [] }) {
  const count = normalizeImageCount(payload.n)
  const batchCandidates = prioritizeBatchImageChannels(candidates)
  const fulfilled = []
  const errors = []

  for (let index = 0; index < count; index += 1) {
    let result
    try {
      result = await withTimeout(
        requestNormalizedImageFromImageChannels({
          candidates: batchCandidates,
          payload: {
            ...payload,
            n: 1,
            prompt: appendConcurrentVariantInstruction(payload.prompt, index, count),
          },
          multipartImages,
        }),
        batchImageTaskTimeoutMs,
        `第 ${index + 1}/${count} 张图片生成超过 ${Math.round(batchImageTaskTimeoutMs / 1000)} 秒，上游仍未返回结果。系统没有降质量、没有切换弱模型。`,
      )
    } catch (error) {
      errors.push(stringifyUpstreamError(error))
      continue
    }

    if (!result.response.ok) {
      const upstreamError = result.upstreamJson?.error?.message || result.upstreamJson?.error || result.responseText || 'Image generation failed'
      errors.push(normalizeImageChannelFailure(upstreamError, 1, result.attemptedChannels, result.retryRounds))
      continue
    }

    fulfilled.push(result)
  }

  if (!fulfilled.length) {
    const compactErrors = [...new Set(errors.map((item) => compactImageErrorText(item)).filter(Boolean))]
    throw new Error(
      `高质量批量生成 ${count} 张失败，仅完成 ${fulfilled.length}/${count} 张。每张都使用 gpt-image-2 high 原质量请求，没有切换弱模型、没有降低质量。${compactErrors.slice(0, 3).join('；')}`,
    )
  }

  return {
    imageUrls: fulfilled.flatMap((item) => item.normalized.imageUrls.slice(0, 1)),
    revisedPrompts: fulfilled.map((item) => item.normalized.revisedPrompt || ''),
    uploadMode: fulfilled[0]?.uploadMode,
    channelLabel: [...new Set(fulfilled.map((item) => item.channelLabel).filter(Boolean))].join('、'),
    attemptedChannels: [...new Set(fulfilled.flatMap((item) => item.attemptedChannels || []))],
    batchErrors: errors.map((item) => compactImageErrorText(item)).filter(Boolean),
    requestedCount: count,
    completedCount: fulfilled.length,
  }
}

function appendConcurrentVariantInstruction(prompt, index, count) {
  if (count <= 1) return prompt
  return `${prompt}\n\n这是高质量批量生成的第 ${index + 1}/${count} 张方案：必须保持同一核心产品、同一参考约束和同一质量标准，但在构图、镜头距离、光影层次、背景细节或广告卖点表达上做自然差异，避免重复。`
}

function prioritizeBatchImageChannels(candidates) {
  return [...candidates].sort((left, right) => imageBatchChannelScore(left) - imageBatchChannelScore(right))
}

function imageBatchChannelScore(candidate) {
  const label = String(candidate?.label || '')
  if (label.includes('主图片')) return 0
  if (label.includes('备用图片通道')) return 1
  if (label.includes('图片 Key')) return 2
  return 3
}

function withTimeout(promise, timeoutMs, message) {
  let timer = null
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs)
  })

  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}

export async function handleAssetUpload(req, res) {
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return
    }
    const contentLength = Number(req.headers['content-length'] || 0)
    if (contentLength > maxUploadBytes + 1024 * 1024) {
      sendJson(res, 413, { error: 'Image upload payload is too large' })
      return
    }

    const request = new Request(`http://localhost${req.url || '/api/assets/upload'}`, {
      method: req.method,
      headers: req.headers,
      body: Readable.toWeb(req),
      duplex: 'half',
    })
    const form = await request.formData()
    const file = form.get('file')
    if (!file || typeof file.arrayBuffer !== 'function' || !file.size) {
      sendJson(res, 400, { error: 'Image file is required' })
      return
    }
    if (file.size > maxUploadBytes) {
      sendJson(res, 413, { error: 'Image file is too large' })
      return
    }

    const mimeType = file.type || 'image/png'
    if (!isAllowedImageMimeType(mimeType)) {
      sendJson(res, 400, { error: 'Only image files are supported' })
      return
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    if (!looksLikeImage(buffer, mimeType)) {
      sendJson(res, 400, { error: 'Invalid image file content' })
      return
    }

    await mkdir(uploadsDir, { recursive: true })
    const ext = extensionForMimeType(mimeType)
    const baseName = sanitizeFileBaseName(file.name || 'upload')
    const fileName = `${Date.now()}-${randomUUID()}-${baseName}.${ext}`
    const filePath = join(uploadsDir, fileName)
    await writeFile(filePath, buffer)

    sendJson(res, 200, {
      imageUrl: `/uploads/${fileName}`,
      name: file.name || fileName,
      mimeType,
      size: file.size,
    })
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Upload failed' })
  }
}

export async function handleOpenAssetFolder(req, res) {
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return
    }

    const body = await readJsonBody(req)
    const requestedImageUrl = String(body.imageUrl || '').trim()
    const target = await resolveLocalAssetOpenTarget(requestedImageUrl)
    openPathInFileManager(target)
    sendJson(res, 200, { opened: true, path: target })
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Open folder failed' })
  }
}

function deriveImageEditUrl(imageGenerationUrl) {
  if (!imageGenerationUrl) return defaultUpstreamEditUrl
  if (imageGenerationUrl.includes('/images/generations')) {
    return imageGenerationUrl.replace('/images/generations', '/images/edits')
  }
  return defaultUpstreamEditUrl
}

function normalizeHttpsUrl(value) {
  const url = String(value || '').trim()
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS API endpoints are allowed')
  }
  parsed.hash = ''
  return parsed.toString().replace(/\/$/, '')
}

function normalizeImageSize(size) {
  const requestedSize = String(size || 'auto').trim()
  return imageSizeMap[requestedSize] || 'auto'
}

function normalizeImageQuality(quality) {
  const value = String(quality || 'high').trim().toLowerCase()
  if (['high', 'medium', 'low'].includes(value)) return value
  return 'high'
}

function normalizeImageCount(count) {
  const value = Math.round(Number(count || 1))
  if (!Number.isFinite(value)) return 1
  return Math.max(1, Math.min(9, value))
}

function appendAspectInstruction(prompt, requestedSize) {
  const aspectInstruction = aspectInstructionForRequestedSize(requestedSize)
  return aspectInstruction ? `${prompt}\n${aspectInstruction}` : prompt
}

function aspectInstructionForRequestedSize(requestedSize) {
  const map = {
    '1536x1536': 'Composition aspect intent: 1:1 square.',
    '1024x1024': 'Composition aspect intent: 1:1 square.',
    '1536x864': 'Composition aspect intent: 16:9 horizontal wide frame.',
    '864x1536': 'Composition aspect intent: 9:16 vertical poster frame.',
    '1536x1152': 'Composition aspect intent: 4:3 horizontal frame.',
    '1152x1536': 'Composition aspect intent: 3:4 vertical frame.',
    '1536x1024': 'Composition aspect intent: 3:2 horizontal frame.',
    '1024x1536': 'Composition aspect intent: 2:3 vertical frame.',
  }
  return map[String(requestedSize || '').trim()] || ''
}

function normalizeReferenceImages(body) {
  if (Array.isArray(body.referenceImages)) {
    return body.referenceImages
      .map((reference, index) => ({
        imageUrl: String(reference?.imageUrl || reference?.url || '').trim(),
        name: String(reference?.name || '').trim(),
        originalIndex: index + 1,
      }))
      .filter((reference) => reference.imageUrl)
  }

  if (Array.isArray(body.referenceImageUrls)) {
    return body.referenceImageUrls
      .map((url, index) => ({
        imageUrl: String(url || '').trim(),
        name: '',
        originalIndex: index + 1,
      }))
      .filter((reference) => reference.imageUrl)
  }

  return []
}

function orderReferenceImages(referenceImages) {
  return referenceImages
}

function normalizeImagePrompt(prompt) {
  const normalizedPrompt = prompt.replace(/\s+/g, ' ').trim()
  const hasImageIntent =
    /composition|image|photo|style/i.test(normalizedPrompt) ||
    ['\u751f\u6210', '\u753b\u9762', '\u56fe\u7247', '\u56fe\u50cf', '\u955c\u5934', '\u98ce\u683c', '\u5149\u7ebf'].some(
      (keyword) => normalizedPrompt.includes(keyword),
    )
  if (hasImageIntent) {
    return normalizedPrompt
  }
  return `\u6839\u636e\u4ee5\u4e0b\u63cf\u8ff0\u751f\u6210\u4e00\u5f20\u56fe\u7247\uff1a${normalizedPrompt}`
}

function fallbackImageTaskPlan(prompt, referenceImages) {
  if (!referenceImages.length) {
    return {
      taskType: 'text_to_image',
      endpoint: 'generations',
      label: '\u6587\u672c\u751f\u56fe',
      brief: '\u6839\u636e\u6587\u672c\u4ece\u96f6\u751f\u6210\u56fe\u7247',
      confidence: 'medium',
    }
  }

  const normalizedPrompt = String(prompt || '').toLowerCase()
  if (isProductScenePosterIntent(prompt, referenceImages)) {
    return {
      taskType: 'product_scene_poster',
      endpoint: 'edits',
      label: '商业场景海报',
      brief: '以产品图作为主体身份参考，重新设计商业级场景海报，不执行产品替换或局部修图',
      confidence: 'high',
    }
  }

  const replacementIntent = /(替换|换成|更换|戴上|带上|佩戴|放到|放进|穿上|拿着|保持|只改|编辑|修图|融合|一致|replace|wear|put|keep|edit|swap|insert|composite)/i.test(
    normalizedPrompt,
  )
  const editIntent = /(去掉|去除|删除|移除|擦除|修掉|改变|修改|变成|调整|remove|delete|erase|retouch|change)/i.test(
    normalizedPrompt,
  )

  if (replacementIntent) {
    return {
      taskType: 'reference_edit',
      endpoint: 'edits',
      label: '\u4ea7\u54c1\u66ff\u6362',
      brief: '\u7f16\u8f91\u76ee\u6807\u753b\u9762\uff0c\u5c06\u66ff\u6362\u4ea7\u54c1\u81ea\u7136\u653e\u5165\u753b\u9762\uff0c\u5e76\u5c3d\u91cf\u4fdd\u6301\u4ea7\u54c1\u8eab\u4efd',
      confidence: 'high',
    }
  }

  if (editIntent) {
    return {
      taskType: 'image_edit',
      endpoint: 'edits',
      label: '\u56fe\u50cf\u7f16\u8f91',
      brief: '\u7f16\u8f91\u5f53\u524d\u76ee\u6807\u56fe\u7247\uff0c\u4ec5\u6309\u6587\u672c\u8981\u6c42\u4fee\u6539\u76f8\u5173\u533a\u57df',
      confidence: 'high',
    }
  }

  return {
    taskType: referenceImages.length === 1 ? 'reference_generation' : 'reference_edit',
    endpoint: 'edits',
    label: referenceImages.length === 1 ? '参考生图' : '\u53c2\u8003\u7f16\u8f91',
    brief:
      referenceImages.length === 1
        ? '以单张参考图作为主体或风格依据生成新图，不默认执行产品替换'
        : '\u6839\u636e\u8f93\u5165\u56fe\u7247\u548c\u6587\u672c\u8981\u6c42\u751f\u6210\u6216\u7f16\u8f91\u7ed3\u679c',
    confidence: 'medium',
  }
}
function normalizeImageTaskPlan(plan, referenceImages, prompt = '', explicitTaskMode = '') {
  const fallback = fallbackImageTaskPlan(prompt, referenceImages)
  const normalized = {
    taskType: String(plan?.taskType || fallback.taskType).trim() || fallback.taskType,
    endpoint: String(plan?.endpoint || fallback.endpoint).trim() || fallback.endpoint,
    label: String(plan?.label || fallback.label).trim() || fallback.label,
    brief: String(plan?.brief || fallback.brief).trim() || fallback.brief,
    confidence: String(plan?.confidence || fallback.confidence || 'medium').trim() || 'medium',
  }

  if (!['generations', 'edits'].includes(normalized.endpoint)) {
    normalized.endpoint = fallback.endpoint
  }
  if (explicitTaskMode === 'commercial_poster' || (!explicitTaskMode && isProductScenePosterIntent(prompt, referenceImages))) {
    normalized.taskType = 'product_scene_poster'
    normalized.endpoint = 'edits'
    normalized.label = '商业场景海报'
    normalized.brief = '以产品参考图锁定产品身份，生成新的商业级场景海报；不是产品替换，也不是保留原图背景的局部编辑'
    normalized.confidence = 'high'
  }
  if (explicitTaskMode === 'product_concept') {
    normalized.taskType = 'product_concept'
    normalized.endpoint = referenceImages.length ? 'edits' : 'generations'
    normalized.label = '新品设计'
    normalized.brief = '学习参考产品的设计 DNA 与趋势信号，生成全新的产品概念，不复制原产品'
    normalized.confidence = 'high'
  }
  if (explicitTaskMode === 'text_to_image') {
    normalized.endpoint = 'generations'
  } else if (referenceImages.length) {
    normalized.endpoint = 'edits'
  } else {
    normalized.endpoint = 'generations'
  }

  return normalized
}

function normalizeRequestedTaskMode(value) {
  const mode = String(value || '').trim()
  if (!mode || mode === 'auto') return ''
  return [
    'text_to_image',
    'commercial_poster',
    'product_concept',
    'product_replace',
    'image_edit',
    'style_transfer',
    'background_replace',
  ].includes(mode)
    ? mode
    : ''
}

function taskPlanFromExplicitMode(mode, referenceImages) {
  const hasReferences = referenceImages.length > 0
  const plans = {
    text_to_image: {
      taskType: 'text_to_image',
      endpoint: 'generations',
      label: '文生图',
      brief: '不使用参考图，从文本描述直接生成新画面',
      confidence: 'high',
    },
    commercial_poster: {
      taskType: 'product_scene_poster',
      endpoint: hasReferences ? 'edits' : 'generations',
      label: '商业场景海报',
      brief: '锁定产品身份，生成商业级新场景、光影、构图和广告质感',
      confidence: 'high',
    },
    product_concept: {
      taskType: 'product_concept',
      endpoint: hasReferences ? 'edits' : 'generations',
      label: '新品设计',
      brief: '学习产品样品的设计语言和趋势信号，生成全新产品概念，不做产品替换或原图复刻',
      confidence: 'high',
    },
    product_replace: {
      taskType: 'reference_edit',
      endpoint: 'edits',
      label: '产品替换',
      brief: '以目标图为底图，将产品参考自然替换到指定区域，并保持目标画面结构',
      confidence: 'high',
    },
    image_edit: {
      taskType: 'image_edit',
      endpoint: 'edits',
      label: '局部编辑',
      brief: '只编辑目标图指定内容，其他区域尽量不变',
      confidence: 'high',
    },
    style_transfer: {
      taskType: 'style_transfer',
      endpoint: hasReferences ? 'edits' : 'generations',
      label: '风格迁移',
      brief: '保持主体内容，迁移参考图的视觉风格、色彩、光影和氛围',
      confidence: 'high',
    },
    background_replace: {
      taskType: 'background_replace',
      endpoint: hasReferences ? 'edits' : 'generations',
      label: '换背景',
      brief: '保留主体识别，替换或重建更合适的商业背景场景',
      confidence: 'high',
    },
  }
  return plans[mode] || null
}

function isProductScenePosterIntent(prompt, referenceImages) {
  if (!referenceImages.length) return false
  const value = String(prompt || '').trim()
  if (!value) return false
  const hasScenePosterIntent =
    /(场景海报|商业海报|场景图|主视觉|广告海报|海报图|产品海报|商业级|商业感|商拍|氛围图|营销图|场景大片|poster|campaign|advertising|commercial|hero\s*image|scene)/i.test(
      value,
    )
  const hasProductIntent =
    /(产品|商品|主体|戒指|钻戒|首饰|珠宝|手表|包|鞋|服装|香水|瓶|包装|product|jewelry|ring|watch|bag|shoe|perfume)/i.test(
      value,
    )
  const asksFromProduct =
    /(根据|基于|参考|围绕|用这|用这个|以这个|把这个产品|这个产品|产品为主体|产品作为主体|from this product|based on this product)/i.test(
      value,
    )
  const explicitReplacement =
    /(替换|换成|更换|只改|局部|抠图|修图|放到图|放进图|图一.*图二|图二.*图一|target|base image|replace|swap|inpaint)/i.test(
      value,
    )

  return !explicitReplacement && hasScenePosterIntent && (hasProductIntent || asksFromProduct || referenceImages.length === 1)
}

async function planImageTask(prompt, referencesWithDataUrls) {
  const chatSettings = getRuntimeSettings().chat || {}
  const apiKey = chatSettings.apiKey || process.env.CHAT_API_KEY || process.env.CODEX_API_KEY
  if (!apiKey) return fallbackImageTaskPlan(prompt, referencesWithDataUrls)

  const baseUrl = normalizeHttpsUrl(chatSettings.baseUrl || process.env.CHAT_API_BASE_URL || defaultChatBaseUrl)
  const model = chatSettings.model || process.env.CHAT_MODEL || defaultChatModel
  const content = [
    {
      type: 'input_text',
      text: [
        'You are an image workflow router. Decide the best image task type and endpoint.',
        'Return JSON only, no markdown.',
        'Allowed endpoint values: generations, edits.',
        'Allowed taskType values: text_to_image, reference_generation, image_edit, reference_edit, background_replace, inpaint_needed.',
        'Rules:',
        '- If there are no input images, endpoint must be generations.',
        '- If there are input images, endpoint should be edits because edits can modify images or generate using image references.',
        '- If there is one product image and the user asks to generate a commercial scene poster / advertising poster / hero visual based on the product, taskType must be reference_generation, label must be 商业场景海报. This is NOT product replacement.',
        '- Product scene poster means: preserve product identity from the reference, then create a new commercial scene, background, lighting, composition, and poster mood. Do not preserve the original product-photo background unless requested.',
        '- If there is one input image and the user asks to remove/delete/change/retouch something in it, taskType must be image_edit and endpoint must be edits.',
        '- Product replacement only applies when the user explicitly asks to replace/swap/insert one product into another target/base image, usually with two or more images.',
        '- Do not assign hidden roles to reference images. Use only the user prompt and the visible reference order.',
        '- If preserving image identity or layout matters, choose edits.',
        '- label must be short Chinese, such as 文本生图, 商业场景海报, 参考生图, 图像编辑, 产品替换, 风格迁移, 换背景.',
        '- brief must be one concise Chinese sentence describing how to execute the task.',
        `User prompt: ${prompt}`,
        `References: ${referencesWithDataUrls.map((reference, index) => `image ${index + 1}: name=${reference.name || 'none'}`).join('; ') || 'none'}`,
        'JSON schema: {"taskType":"reference_generation","endpoint":"edits","label":"商业场景海报","brief":"...","confidence":"high|medium|low"}',
      ].join('\n'),
    },
    ...referencesWithDataUrls.slice(0, 4).map((reference) => ({
      type: 'input_image',
      image_url: reference.dataUrl,
    })),
  ]

  try {
    const response = await fetch(`${baseUrl}/responses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        input: [{ role: 'user', content }],
        stream: false,
      }),
    })
    const responseText = await response.text()
    if (!response.ok) return fallbackImageTaskPlan(prompt, referencesWithDataUrls)
    const responseJson = parseJson(responseText)
    const text = extractResponsesContent(responseJson) || extractServerSentText(responseText)
    return parseTaskPlanJson(text) || fallbackImageTaskPlan(prompt, referencesWithDataUrls)
  } catch {
    return fallbackImageTaskPlan(prompt, referencesWithDataUrls)
  }
}

function parseTaskPlanJson(text) {
  const raw = String(text || '').trim()
  if (!raw) return null
  const direct = parseJson(raw)
  if (direct) return direct
  const match = raw.match(/\{[\s\S]*\}/)
  return match ? parseJson(match[0]) : null
}

function normalizeReferenceImagePrompt(prompt, referenceImages, referenceRolePlan = null, taskPlan = null) {
  const normalizedPrompt = normalizeImagePrompt(prompt)
  const referenceDirectives = referenceImages
    .map((reference, index) => {
      const sourceIndex = reference.originalIndex || index + 1
      return `Reference image ${index + 1} in this request = original canvas reference ${sourceIndex}: ${reference.name || 'image reference'}.`
    })
    .join('\n')
  const replacementDirective = buildReferenceReplacementDirective(normalizedPrompt, referenceImages, referenceRolePlan, taskPlan)
  const scenePosterDirective = buildProductScenePosterDirective(normalizedPrompt, referenceImages, taskPlan)
  const productConceptDirective = buildProductConceptDirective(normalizedPrompt, referenceImages, taskPlan)

  return [
    'Task type: reference-guided image generation or editing.',
    `Main text and user additions: ${normalizedPrompt}`,
    referenceDirectives,
    productConceptDirective,
    scenePosterDirective,
    replacementDirective,
    'Follow the user prompt first. Keep relevant visual identity, composition, materials, lighting, and style from the provided reference images only where useful.',
    'Do not invent unrelated people, products, or scenes unless the user asks for them.',
  ]
    .filter(Boolean)
    .join('\n')
}

async function buildReferenceLockedPrompt(prompt, referenceImages, taskPlan, referenceRolePlan = null) {
  const normalizedPrompt = normalizeImagePrompt(prompt)
  const analysis =
    taskPlan?.taskType === 'product_concept'
      ? ''
      : await analyzeReferencesForPrompt(prompt, referenceImages, referenceRolePlan)
  const fallbackPrompt = normalizeReferenceImagePrompt(prompt, referenceImages, referenceRolePlan, taskPlan)
  const replacementDirective = buildReferenceReplacementDirective(normalizedPrompt, referenceImages, referenceRolePlan, taskPlan)
  const scenePosterDirective = buildProductScenePosterDirective(normalizedPrompt, referenceImages, taskPlan)
  const productConceptDirective = buildProductConceptDirective(normalizedPrompt, referenceImages, taskPlan)
  if (!analysis.trim()) return fallbackPrompt

  return [
    'STRICT IMAGE GENERATION BRIEF.',
    `Task router decision: ${taskPlan?.taskType || 'reference_edit'} / ${taskPlan?.label || 'reference edit'}. ${taskPlan?.brief || ''}`,
    'This is a reference-guided image task.',
    `User request and text prompt: ${normalizedPrompt}`,
    productConceptDirective,
    scenePosterDirective,
    replacementDirective,
    analysis.trim(),
    fallbackPrompt,
    'Use every reference image only as the visual context requested by the user. The request images may be reordered so the target/base image is first for editing; respect the explicit mapping above. Do not apply any hidden image-category mapping.',
  ]
    .filter(Boolean)
    .join('\n')
}

function buildProductScenePosterDirective(prompt, referenceImages, taskPlan = null) {
  if (taskPlan?.taskType !== 'product_scene_poster' && !isProductScenePosterIntent(prompt, referenceImages)) return ''

  return [
    'CRITICAL PRODUCT-SCENE-POSTER RULES:',
    'This is NOT a product replacement task and NOT a local edit of the original product photo.',
    'Use the provided product image only to lock the product identity: silhouette, proportions, material, color, texture, gemstone/metal details, structure, distinctive decorations, and premium finish.',
    'Create a new commercial-grade scene poster around that product: stronger art direction, scene setting, background, lighting, reflections, shadows, props, depth, camera angle, poster composition, negative space, and advertising mood.',
    'The original product-photo background does not need to be preserved. Rebuild the environment to make the product look like a premium campaign poster.',
    'Keep the product as the clear hero subject. Do not turn the result into a simple product cutout, do not merely clean the background, and do not perform a target-image swap.',
    'If adding props, models, hands, fabric, water, stone, architecture, display plinth, or atmospheric elements, they must serve the product and not steal attention.',
    'Output should feel like a finished commercial visual: high-end composition, realistic light, clean hierarchy, strong product focus, usable as a brand poster.',
  ].join('\n')
}

function buildProductConceptDirective(prompt, referenceImages, taskPlan = null) {
  if (taskPlan?.taskType !== 'product_concept') return ''

  return [
    'CRITICAL NEW-PRODUCT-DESIGN RULES:',
    'This task is NOT a product replacement task, NOT a local edit, and NOT a background-change poster.',
    'Use the reference images as design-learning samples: extract design DNA, material language, craftsmanship cues, proportions, texture logic, brand temperament, and product-thinking direction.',
    'Do not copy the exact existing product. Do not preserve the original outline one-to-one. Do not generate a near-duplicate or same product with a different background.',
    'Create a genuinely new market-ready product concept inspired by the samples and the trend/keyword brief: new form language, updated material combination, refined structure, new detail system, and clear product selling point.',
    'If the brief includes couple rings, emotional value, gifting, wedding, engagement, or relationship meaning: the output must be a designed pair, not random two rings. The pair must share one design DNA while each ring has a distinct role; include visible complementary structure, interlocking/echoing lines, paired motif, hidden symbol, or other relationship logic.',
    'If the brief includes a motif such as orchid, butterfly orchid, ocean, wave, star, flower, or symbolic object: translate the motif into product structure and detail placement, not just surface decoration. The motif must explain the silhouette, ring shank, gemstone position, texture path, or pair relationship.',
    'For couple jewelry, make the emotional/gifting concept visually readable: companionship, promise, protection, mutual growth, anniversary, or two independent forms becoming whole.',
    'The new product should still feel like it belongs to the same design family or brand world: premium material, credible craft, coherent silhouette, and consistent visual quality.',
    'Show the product as the hero subject in a clean commercial concept-render scene. Background and props must support the product and remain minimal.',
    'If references include jewelry or accessories, design a new piece or collection direction instead of reproducing the exact ring, pendant, bracelet, or gem setting from the sample.',
    'Avoid generic stock objects, generic wedding rings, meaningless decoration, unrelated people, random logos, messy typography, over-decoration, low-end plastic material, and malformed structure.',
  ].join('\n')
}

function buildReferenceReplacementDirective(prompt, referenceImages, referenceRolePlan = null, taskPlan = null) {
  if (referenceImages.length < 2) return ''

  const normalizedPrompt = String(prompt || '')
  const mentionsFirstAndSecond =
    /图\s*[一1]|第\s*[一1]\s*张|reference\s*1|image\s*1/i.test(normalizedPrompt) &&
    /图\s*[二2]|第\s*[二2]\s*张|reference\s*2|image\s*2/i.test(normalizedPrompt)
  const asksProductReplacement =
    /(替换|换成|更换|戴上|带上|佩戴|放到|放进|合成|融合|保持一致|只改|replace|wear|put|swap|insert|composite|preserve)/i.test(
      normalizedPrompt,
    )
  const mentionsJewelry = /(戒指|钻戒|对戒|首饰|珠宝|jewelry|ring|rings|bracelet|necklace)/i.test(normalizedPrompt)
  const hasRolePlan = Boolean(referenceRolePlan?.targetBaseIndex && referenceRolePlan?.replacementProductIndex)

  if (taskPlan?.taskType !== 'reference_edit' && !hasRolePlan && !mentionsFirstAndSecond && !(asksProductReplacement && mentionsJewelry)) return ''

  const targetReference = referenceImages[0]
  const productReference = referenceImages[1]
  const targetSource = targetReference?.originalIndex || 1
  const productSource = productReference?.originalIndex || 2
  const productBrief = referenceRolePlan?.productDescription
    ? ` Product identity details detected from original reference ${productSource}: ${referenceRolePlan.productDescription}`
    : ''
  const targetBrief = referenceRolePlan?.targetDescription
    ? ` Target image details detected from original reference ${targetSource}: ${referenceRolePlan.targetDescription}`
    : ''

  return [
    'CRITICAL PRODUCT-REPLACEMENT RULES:',
    `Reference image 1 in this request is the target/base image to edit; it came from original canvas reference ${targetSource}.${targetBrief} Preserve its composition, people, hands, pose, camera angle, background, lighting, crop, text placement, and overall poster layout as much as possible.`,
    `Reference image 2 in this request is the replacement product identity; it came from original canvas reference ${productSource}.${productBrief} Copy the product design from reference image 2, not a generic jewelry idea: preserve silhouette, ring-band structure, stone count, stone placement, gemstone color, metal color, engraving/detail density, and distinctive decorative parts.`,
    'The replacement product must be identity-locked, not style-referenced. Do not redesign, simplify, beautify, merge, reinterpret, or invent a new ring. Keep the same visible product structure from reference image 2: pair/single count, band width and curvature, stone setting shape, prong/side detail, engraving position, gemstone color, and all distinctive decorative geometry.',
    'Modify only the requested product/jewelry area on reference image 1. Put the exact product identity from reference image 2 naturally onto the hand/finger area requested by the user, adapting only scale, rotation, perspective, contact shadows, and lighting so it fits the base image.',
    'If the hand pose or tiny target area makes full product visibility impossible, preserve the most identifiable visible parts of reference image 2 instead of creating a different generic ring.',
    'Existing jewelry in the target/base image should be replaced by the reference product, not retained or mixed with the old jewelry design.',
    'Do not redraw the person, change the scene, create a new model/portrait, change the hand pose, or replace the poster style unless explicitly requested.',
    'If the product in reference image 2 is shown on a plain product background, extract the product identity and integrate it into reference image 1 while keeping the target image unchanged everywhere else.',
  ].join('\n')
}

async function planReferenceRoles(prompt, referencesWithDataUrls) {
  const chatSettings = getRuntimeSettings().chat || {}
  const apiKey = chatSettings.apiKey || process.env.CHAT_API_KEY || process.env.CODEX_API_KEY
  if (!apiKey || referencesWithDataUrls.length < 2) return fallbackReferenceRolePlan(referencesWithDataUrls)

  const baseUrl = normalizeHttpsUrl(chatSettings.baseUrl || process.env.CHAT_API_BASE_URL || defaultChatBaseUrl)
  const model = chatSettings.model || process.env.CHAT_MODEL || defaultChatModel
  const content = [
    {
      type: 'input_text',
      text: [
        'You are a visual reference role classifier for image editing.',
        'Return JSON only, no markdown.',
        'Choose which input image is the target/base image that should remain mostly unchanged, and which input image is the replacement product/object identity to insert into the target image.',
        'For jewelry/ring tasks, a photo/poster with hands/people/scene is usually the target/base image. A clean product shot, isolated jewelry, or object-only image is usually the replacement product image.',
        'In productDescription, describe the replacement product with exact identity details, not vague style: count of rings, band thickness, stone/gem count, setting/prongs, engraving/text, metal tone, visible asymmetry, and distinctive geometry.',
        'In targetDescription, describe the exact target product area to replace and which parts of the target image must stay unchanged.',
        'Never choose a generic role by order alone; inspect the actual images.',
        `User request: ${prompt}`,
        `Images: ${referencesWithDataUrls
          .map((reference, index) => `input ${index + 1}=original canvas reference ${reference.originalIndex || index + 1}, name=${reference.name || 'unnamed'}`)
          .join('; ')}`,
        'JSON schema: {"targetBaseIndex":2,"replacementProductIndex":1,"targetDescription":"...","productDescription":"...","confidence":"high|medium|low"}',
      ].join('\n'),
    },
    ...referencesWithDataUrls.slice(0, 4).map((reference) => ({
      type: 'input_image',
      image_url: reference.dataUrl,
    })),
  ]

  try {
    const response = await fetch(`${baseUrl}/responses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        input: [{ role: 'user', content }],
        stream: false,
      }),
    })
    const responseText = await response.text()
    if (!response.ok) return fallbackReferenceRolePlan(referencesWithDataUrls)
    const responseJson = parseJson(responseText)
    const rawText = extractResponsesContent(responseJson) || extractServerSentText(responseText)
    return normalizeReferenceRolePlan(parseTaskPlanJson(rawText), referencesWithDataUrls)
  } catch {
    return fallbackReferenceRolePlan(referencesWithDataUrls)
  }
}

function normalizeReferenceRolePlan(plan, referenceImages) {
  const fallback = fallbackReferenceRolePlan(referenceImages)
  const count = referenceImages.length
  const targetBaseIndex = clampIndex(plan?.targetBaseIndex, count) || fallback.targetBaseIndex
  let replacementProductIndex = clampIndex(plan?.replacementProductIndex, count) || fallback.replacementProductIndex
  if (replacementProductIndex === targetBaseIndex && count > 1) {
    replacementProductIndex = referenceImages.findIndex((_, index) => index + 1 !== targetBaseIndex) + 1
  }

  return {
    targetBaseIndex,
    replacementProductIndex,
    targetDescription: String(plan?.targetDescription || fallback.targetDescription || '').trim(),
    productDescription: String(plan?.productDescription || fallback.productDescription || '').trim(),
    confidence: String(plan?.confidence || fallback.confidence || 'medium').trim() || 'medium',
  }
}

function fallbackReferenceRolePlan(referenceImages) {
  return {
    targetBaseIndex: 1,
    replacementProductIndex: Math.min(2, referenceImages.length),
    targetDescription: '',
    productDescription: '',
    confidence: 'low',
  }
}

function clampIndex(value, count) {
  const index = Number.parseInt(value, 10)
  return Number.isInteger(index) && index >= 1 && index <= count ? index : null
}

function orderReferencesForEdit(referenceImages, referenceRolePlan) {
  if (!referenceRolePlan || referenceImages.length < 2) return referenceImages

  const target = referenceImages[referenceRolePlan.targetBaseIndex - 1]
  const product = referenceImages[referenceRolePlan.replacementProductIndex - 1]
  const used = new Set([target, product].filter(Boolean))
  return [target, product, ...referenceImages.filter((reference) => !used.has(reference))].filter(Boolean)
}

async function analyzeReferencesForPrompt(prompt, referencesWithDataUrls, referenceRolePlan = null) {
  const chatSettings = getRuntimeSettings().chat || {}
  const apiKey = chatSettings.apiKey || process.env.CHAT_API_KEY || process.env.CODEX_API_KEY
  if (!apiKey) return ''

  const baseUrl = normalizeHttpsUrl(chatSettings.baseUrl || process.env.CHAT_API_BASE_URL || defaultChatBaseUrl)
  const model = chatSettings.model || process.env.CHAT_MODEL || defaultChatModel
  const content = [
    {
      type: 'input_text',
      text: [
        'You are a visual reference planner for image generation.',
        'Analyze the attached images according to the exact visible order and produce a concise Chinese execution brief.',
        referenceRolePlan
          ? `Role decision: request image 1 is target/base from original canvas reference ${referencesWithDataUrls[0]?.originalIndex || 1}; request image 2 is replacement product from original canvas reference ${referencesWithDataUrls[1]?.originalIndex || 2}.`
          : 'When the user says 图一/reference 1/image 1 and 图二/reference 2/image 2, treat image 1 as the target/base image and image 2 as the replacement/reference object exactly in that order.',
        'For product replacement tasks, describe the target area in image 1 and the distinctive product identity in image 2: silhouette, material, color, stone/gem placement, structure, engravings/text, number of pieces, and details that must be preserved one-to-one.',
        'Explicitly say that the product in image 2 must not be redesigned or replaced by a generic similar product.',
        'Do not assign hidden image categories beyond the user request. The final image must follow the user request, not create unrelated people, portraits, scenes, or products.',
        `User request: ${prompt}`,
        `Reference images: ${referencesWithDataUrls.map((reference, index) => `image ${index + 1}=${reference.name || 'unnamed'}`).join(', ')}`,
        'Return only the final Chinese brief. Keep it under 320 Chinese characters.',
      ].join('\n'),
    },
    ...referencesWithDataUrls.map((reference) => ({
      type: 'input_image',
      image_url: reference.dataUrl,
    })),
  ]

  try {
    const response = await fetch(`${baseUrl}/responses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        input: [{ role: 'user', content }],
        stream: false,
      }),
    })
    const responseText = await response.text()
    if (!response.ok) return ''
    const responseJson = parseJson(responseText)
    return extractResponsesContent(responseJson) || extractServerSentText(responseText)
  } catch {
    return ''
  }
}

async function resolveReferenceImage(imageUrl) {
  if (imageUrl.startsWith('data:image/')) {
    const { buffer, mimeType } = dataUrlToBuffer(imageUrl)
    return {
      dataUrl: imageUrl,
      filePath: await writeReferenceFile(buffer, mimeType),
      mimeType,
    }
  }

  if (/^https?:\/\//i.test(imageUrl)) {
    throw new Error('Remote reference image URLs are not allowed; import the image into the canvas first')
  }

  if (imageUrl.startsWith('/')) {
    const relativePath = imageUrl.replace(/^\/+/, '')
    const resolvedPath = findPublicFile(relativePath)
    if (!resolvedPath) {
      throw new Error('Reference image file was not found')
    }
    const mimeType = mimeTypeFor(resolvedPath)
    const buffer = readFileSync(resolvedPath)
    if (buffer.length > maxUploadBytes) {
      throw new Error('Reference image is too large')
    }
    if (!looksLikeImage(buffer, mimeType)) {
      throw new Error('Invalid reference image content')
    }
    return {
      dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
      filePath: resolvedPath,
      mimeType,
    }
  }

  throw new Error('Unsupported reference image URL')
}

async function writeReferenceFile(buffer, mimeType) {
  await mkdir(referenceCacheDir, { recursive: true })
  const filePath = join(referenceCacheDir, `${Date.now()}-${randomUUID()}.${extensionForMimeType(mimeType)}`)
  await writeFile(filePath, buffer)
  return filePath
}

function buildImageChannelCandidates({ endpoint, primaryUrl, imageApiKey, imageSettings, chatApiKey, chatSettings }) {
  const candidates = []
  const primaryLabel = endpoint === 'edits' ? '主图片编辑通道' : '主图片生成通道'
  const chatBaseUrl = chatSettings.baseUrl || process.env.CHAT_API_BASE_URL || defaultChatBaseUrl

  addImageChannelCandidate(candidates, {
    label: primaryLabel,
    upstreamUrl: primaryUrl,
    apiKey: imageApiKey,
  })

  addImageChannelCandidate(candidates, {
    label: endpoint === 'edits' ? '主图片编辑通道（文本 Key）' : '主图片生成通道（文本 Key）',
    upstreamUrl: primaryUrl,
    apiKey: chatApiKey,
  })

  addImageChannelCandidate(candidates, {
    label: endpoint === 'edits' ? 'Codex 图片编辑通道（图片 Key）' : 'Codex 图片生成通道（图片 Key）',
    upstreamUrl: deriveImageUrlFromApiBase(chatBaseUrl, endpoint),
    apiKey: imageApiKey,
  })

  addImageChannelCandidate(candidates, {
    label: endpoint === 'edits' ? 'Codex 图片编辑通道（文本 Key）' : 'Codex 图片生成通道（文本 Key）',
    upstreamUrl: deriveImageUrlFromApiBase(chatBaseUrl, endpoint),
    apiKey: chatApiKey,
  })

  addImageChannelCandidate(candidates, {
    label: endpoint === 'edits' ? '默认图片编辑通道（图片 Key）' : '默认图片生成通道（图片 Key）',
    upstreamUrl: endpoint === 'edits' ? defaultUpstreamEditUrl : defaultUpstreamUrl,
    apiKey: imageApiKey,
  })

  addImageChannelCandidate(candidates, {
    label: endpoint === 'edits' ? '默认图片编辑通道（文本 Key）' : '默认图片生成通道（文本 Key）',
    upstreamUrl: endpoint === 'edits' ? defaultUpstreamEditUrl : defaultUpstreamUrl,
    apiKey: chatApiKey,
  })

  const alternateUrls = endpoint === 'edits'
    ? parseListEnv(process.env.IMAGE_ALT_EDIT_API_URLS)
    : parseListEnv(process.env.IMAGE_ALT_API_URLS)
  const alternateKey = process.env.IMAGE_ALT_API_KEY || imageSettings.apiKey || process.env.IMAGE_API_KEY || process.env.OPENAI_API_KEY
  for (const [index, alternateUrl] of alternateUrls.entries()) {
    addImageChannelCandidate(candidates, {
      label: `备用图片通道 ${index + 1}`,
      upstreamUrl: alternateUrl,
      apiKey: alternateKey,
    })
  }

  return candidates
}

function addImageChannelCandidate(candidates, candidate) {
  if (!candidate?.apiKey || !candidate?.upstreamUrl) return

  let upstreamUrl = ''
  try {
    upstreamUrl = normalizeHttpsUrl(candidate.upstreamUrl)
  } catch {
    return
  }

  const key = `${upstreamUrl}::${candidate.apiKey}`
  if (candidates.some((item) => item.key === key)) return

  candidates.push({
    key,
    label: candidate.label,
    upstreamUrl,
    apiKey: candidate.apiKey,
  })
}

function deriveImageUrlFromApiBase(baseUrl, endpoint) {
  const base = normalizeHttpsUrl(baseUrl || defaultChatBaseUrl).replace(/\/+$/, '')
  return `${base}/images/${endpoint === 'edits' ? 'edits' : 'generations'}`
}

function parseListEnv(value) {
  return String(value || '')
    .split(/[\n,;]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

async function requestNormalizedImageFromImageChannels({ candidates, payload, multipartImages = [] }) {
  if (!candidates.length) {
    throw new Error('没有可用的图片通道配置')
  }

  let lastResult = null
  let lastError = null
  let completedRounds = 0
  const attemptedChannels = []

  for (let round = 1; round <= imageChannelRetryRounds; round += 1) {
    completedRounds = round
    let shouldRetryRound = false

    for (const candidate of candidates) {
      rememberChannelAttempt(attemptedChannels, candidate.label)
      try {
        const result = await requestNormalizedImageFromUpstream({
          upstreamUrl: candidate.upstreamUrl,
          apiKey: candidate.apiKey,
          payload,
          multipartImages,
        })
        const normalizedResult = {
          ...result,
          attemptedChannels: [...attemptedChannels],
          channelLabel: candidate.label,
          retryRounds: completedRounds,
        }

        if (result.response.ok) {
          return normalizedResult
        }

        if (!shouldTryNextImageChannel(result.response.status, result.responseText, payload.n)) {
          return normalizedResult
        }

        if (shouldRetryImageChannelRound(result.response.status, result.responseText)) {
          shouldRetryRound = true
        }
        lastResult = normalizedResult
      } catch (error) {
        lastError = error
        if (!shouldTryNextImageChannelError(error, payload.n)) {
          throw error
        }
        if (shouldRetryImageChannelRoundError(error)) {
          shouldRetryRound = true
        }
      }
    }

    if (!shouldRetryRound || round >= imageChannelRetryRounds) {
      break
    }

    const lastFailureText = lastResult?.responseText || lastError?.message || ''
    await wait(imageChannelRetryDelayMs(round, lastFailureText))
  }

  if (lastResult) {
    return {
      ...lastResult,
      retryRounds: completedRounds,
    }
  }

  throw new Error(normalizeImageChannelFailure(lastError || '所有图片通道均连接失败', payload.n, attemptedChannels, completedRounds))
}

function rememberChannelAttempt(attemptedChannels, label) {
  if (!attemptedChannels.includes(label)) {
    attemptedChannels.push(label)
  }
}

function shouldTryNextImageChannel(status, responseText) {
  if (isUpstreamConcurrencyLimitText(responseText)) return true
  if ([400, 401, 402, 403, 404, 405, 408, 409, 422, 429, 500, 502, 503, 504].includes(status)) return true
  return /unsupported|not found|bad gateway|fetch failed|timeout|temporarily/i.test(String(responseText || ''))
}

function shouldTryNextImageChannelError(error) {
  const message = String(error?.message || '')
  if (isUpstreamConcurrencyLimitText(message)) return true
  return /通道连接失败|fetch failed|network|timeout|超时|aborted|abort|bad gateway|ECONN|No image was returned|没有返回可用图片|没有图片输出|did not return any image/i.test(message)
}

function shouldRetryImageChannelRound(status, responseText) {
  if (isUpstreamConcurrencyLimitText(responseText)) return true
  if ([408, 409, 425, 429, 500, 502, 503, 504].includes(status)) return true
  return /bad gateway|gateway timeout|timeout|temporarily|upstream|No image was returned|没有返回可用图片|没有图片输出|请求错误.*状态码/i.test(
    String(responseText || ''),
  )
}

function shouldRetryImageChannelRoundError(error) {
  const message = String(error?.message || '')
  if (isUpstreamConcurrencyLimitText(message)) return true
  return /fetch failed|network|timeout|超时|aborted|abort|bad gateway|gateway timeout|ECONN|No image was returned|没有返回可用图片|没有图片输出|请求错误.*状态码/i.test(
    message,
  )
}

function shouldSwitchImageChannelImmediately(status, responseText) {
  if (isUpstreamConcurrencyLimitText(responseText)) return true
  return [400, 401, 402, 403, 404, 405, 408, 409, 422, 429, 500, 502, 503, 504].includes(status)
}

function normalizeImageChannelFailure(error, imageCount, attemptedChannels = [], retryRounds = 0) {
  const message = stringifyUpstreamError(error)
  const attempted = attemptedChannels.length ? `已尝试：${attemptedChannels.join('、')}。` : ''
  const retryText = retryRounds > 1 ? `已按原质量重试 ${retryRounds} 轮。` : ''
  if (/503|状态码:\s*503|status\s*503/i.test(message)) {
    return `${attempted}${retryText}所有可用图片通道均返回 503，当前图片中转或上游服务不可用。系统没有降质量、没有切换弱模型。原始错误：${message}`
  }
  if (/502|状态码:\s*502|status\s*502|bad gateway/i.test(message)) {
    return `${attempted}${retryText}所有可用图片通道均返回 502，当前图片中转或上游服务不可用。系统没有降质量、没有切换弱模型。原始错误：${message}`
  }
  if (imageCount > 1 && isUpstreamConcurrencyLimitText(message)) {
    return `${attempted}${retryText}高质量多图请求被当前可用图片通道拒绝：${message}。系统没有降质量、没有切换模型。`
  }
  return `${attempted}${retryText}${message}`
}

function stringifyUpstreamError(error) {
  if (typeof error === 'string') return error
  if (error && typeof error === 'object') {
    if (typeof error.message === 'string') return error.message
    try {
      return JSON.stringify(error)
    } catch {
      return 'Image generation failed'
    }
  }
  return 'Image generation failed'
}

function compactImageErrorText(message) {
  return String(message || '')
    .replace(/\s+/g, ' ')
    .slice(0, 420)
}

async function requestUpstreamImageJsonFallback({ upstreamUrl, apiKey, payload }) {
  let lastError = null

  for (let attempt = 1; attempt <= maxUpstreamAttempts; attempt += 1) {
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), upstreamTimeoutMs)
      const response = await fetch(upstreamUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })
      clearTimeout(timeout)

      const responseText = await response.text()
      if (shouldSwitchImageChannelImmediately(response.status, responseText)) {
        return { response, responseText }
      }
      if (response.ok || !isRetryableResponse(response.status, responseText) || attempt === maxUpstreamAttempts) {
        return { response, responseText }
      }
      lastError = new Error(responseText || `Upstream returned ${response.status}`)
    } catch (error) {
      lastError = error
      if (error?.name === 'AbortError' || attempt === maxUpstreamAttempts) break
    }

    await wait(upstreamRetryDelayMs(attempt, lastError?.message))
  }

  throw new Error(
    lastError?.name === 'AbortError'
      ? `图片生成请求超时。最后错误：${lastError?.message || 'AbortError'}`
      : `图片生成通道连接失败。最后错误：${lastError?.message || 'fetch failed'}`,
  )
}

async function requestUpstreamImage({ upstreamUrl, apiKey, payload, multipartImages = [] }) {
  if (!multipartImages.length) {
    return requestUpstreamImageJsonFallback({ upstreamUrl, apiKey, payload })
  }

  let lastError = null
  const uploadModes = [
    'multipart-array',
    'multipart-repeated',
    'multipart-images-array',
    'multipart-images-repeated',
    'multipart-indexed',
    'multipart-images-indexed',
    'json-images',
  ]

  for (const uploadMode of uploadModes) {
    try {
      const result = await requestUpstreamImageWithUploadMode({
        upstreamUrl,
        apiKey,
        payload,
        multipartImages,
        uploadMode,
      })
      if (result.response.ok || !shouldTryNextEditUploadMode(result.response, result.responseText)) {
        return { ...result, uploadMode }
      }
      lastError = new Error(result.responseText || `Upstream returned ${result.response.status}`)
    } catch (error) {
      lastError = error
    }
  }

  throw createEditUploadFailureError(lastError, multipartImages.length)
}

async function requestNormalizedImageFromUpstream({ upstreamUrl, apiKey, payload, multipartImages = [] }) {
  let lastEmptyResponseError = null

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const result = await requestUpstreamImage({ upstreamUrl, apiKey, payload, multipartImages })
    const upstreamJson = parseJson(result.responseText)
    if (!result.response.ok) {
      return { ...result, upstreamJson, normalized: null }
    }

    try {
      return {
        ...result,
        upstreamJson,
        normalized: await normalizeImageResponse(upstreamJson),
      }
    } catch (error) {
      if (!isEmptyImageResponseError(error) || attempt === 3) {
        throw error
      }
      lastEmptyResponseError = error
      await wait(1200 * attempt)
    }
  }

  throw lastEmptyResponseError || new Error('No image was returned by the upstream API')
}

async function requestUpstreamImageWithUploadMode({ upstreamUrl, apiKey, payload, multipartImages = [], uploadMode }) {
  if (!multipartImages.length) {
    return requestUpstreamImageJsonFallback({ upstreamUrl, apiKey, payload })
  }

  let lastError = null

  for (let attempt = 1; attempt <= maxUpstreamAttempts; attempt += 1) {
    let timeout = null
    try {
      const controller = new AbortController()
      timeout = setTimeout(() => controller.abort(), upstreamTimeoutMs)
      const requestBody = await buildUpstreamImageRequest({
        apiKey,
        payload,
        multipartImages,
        uploadMode,
      })
      const response = await fetch(upstreamUrl, {
        method: 'POST',
        headers: requestBody.headers,
        body: requestBody.body,
        signal: controller.signal,
      })
      clearTimeout(timeout)

      const responseText = await response.text()
      if (shouldSwitchImageChannelImmediately(response.status, responseText)) {
        return { response, responseText }
      }
      if (response.ok || !isRetryableResponse(response.status, responseText) || attempt === maxUpstreamAttempts) {
        return { response, responseText }
      }
      lastError = new Error(responseText || `Upstream returned ${response.status}`)
    } catch (error) {
      if (timeout) clearTimeout(timeout)
      lastError = error
      if (error?.name === 'AbortError' || attempt === maxUpstreamAttempts) break
    }

    await wait(upstreamRetryDelayMs(attempt, lastError?.message))
  }

  throw createUploadModeFailureError(lastError, uploadMode, multipartImages.length)
}

async function buildUpstreamImageRequest({ apiKey, payload, multipartImages, uploadMode = 'multipart-array' }) {
  if (!multipartImages.length) {
    return {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  }

  if (uploadMode === 'json-images') {
    return {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...payload,
        images: multipartImages.map((image) => ({
          image_url: image.dataUrl,
          name: image.name,
        })),
      }),
    }
  }

  const form = new FormData()
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === null) continue
    form.append(key, typeof value === 'string' ? value : String(value))
  }

  for (const [index, image] of multipartImages.entries()) {
    const { blob, mimeType } = await imageToFormBlob(image)
    form.append(imageFieldNameForUploadMode(uploadMode, index), blob, imageFileName(image, index, mimeType))
  }

  return {
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
  }
}

async function imageToFormBlob(image) {
  if (image.filePath && existsSync(image.filePath)) {
    const mimeType = image.mimeType || mimeTypeFor(image.filePath)
    return {
      blob: await openAsBlob(image.filePath, { type: mimeType }),
      mimeType,
    }
  }
  return dataUrlToBlob(image.dataUrl)
}

function dataUrlToBlob(dataUrl) {
  const { buffer, mimeType } = dataUrlToBuffer(dataUrl)
  return {
    blob: new Blob([buffer], { type: mimeType }),
    mimeType,
  }
}

function dataUrlToBuffer(dataUrl) {
  const match = String(dataUrl || '').match(/^data:([^;,]+)(;base64)?,([\s\S]+)$/)
  if (!match) {
    throw new Error('Invalid reference image data URL')
  }

  const mimeType = match[1] || 'image/png'
  if (!isAllowedImageMimeType(mimeType)) {
    throw new Error('Unsupported reference image type')
  }
  const buffer = match[2]
    ? Buffer.from(match[3], 'base64')
    : Buffer.from(decodeURIComponent(match[3]), 'utf8')
  if (buffer.length > maxUploadBytes) {
    throw new Error('Reference image is too large')
  }
  if (!looksLikeImage(buffer, mimeType)) {
    throw new Error('Invalid reference image content')
  }
  return {
    buffer,
    mimeType,
  }
}

function imageFileName(image, index, mimeType) {
  return `reference-${index + 1}.${extensionForMimeType(mimeType)}`
}

function sanitizeFileBaseName(fileName) {
  const withoutExt = String(fileName || 'image').replace(/\.[^.]+$/, '')
  return (
    withoutExt
      .normalize('NFKD')
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'image'
  )
}

function extensionForMimeType(mimeType) {
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) return 'jpg'
  if (mimeType.includes('webp')) return 'webp'
  if (mimeType.includes('gif')) return 'gif'
  if (mimeType.includes('avif')) return 'avif'
  return 'png'
}

function isAllowedImageMimeType(mimeType) {
  return ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'image/avif'].includes(
    String(mimeType || '').toLowerCase(),
  )
}

function looksLikeImage(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) return false
  const type = String(mimeType || '').toLowerCase()
  if (type.includes('png')) return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (type.includes('jpeg') || type.includes('jpg')) return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[buffer.length - 2] === 0xff && buffer[buffer.length - 1] === 0xd9
  if (type.includes('webp')) return buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP'
  if (type.includes('gif')) return ['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6))
  if (type.includes('avif')) return buffer.includes(Buffer.from('ftypavif')) || buffer.includes(Buffer.from('ftypavis'))
  return false
}

function imageFieldNameForUploadMode(uploadMode, index) {
  switch (uploadMode) {
    case 'multipart-repeated':
      return 'image'
    case 'multipart-images-array':
      return 'images[]'
    case 'multipart-images-repeated':
      return 'images'
    case 'multipart-indexed':
      return `image[${index}]`
    case 'multipart-images-indexed':
      return `images[${index}]`
    case 'multipart-array':
    default:
      return 'image[]'
  }
}

function shouldTryNextEditUploadMode(response, responseText) {
  if ([400, 404, 415, 422].includes(response.status)) return true
  if ([500, 502, 503, 504].includes(response.status)) return true
  return /image.*required|invalid.*image|unsupported.*image|multipart|fetch failed|bad gateway|timeout/i.test(
    String(responseText || ''),
  )
}

function createUploadModeFailureError(lastError, uploadMode, imageCount) {
  const prefix = imageCount > 1 ? '多参考图' : '参考图'
  const modeText = uploadMode ? `上传格式 ${uploadMode} ` : ''
  if (lastError?.name === 'AbortError') {
    return new Error(`${prefix}原图编辑${modeText}请求超时。已按原图无压缩上传，系统不会降质量或改走无参考图生成。`)
  }
  return new Error(
    `${prefix}原图编辑${modeText}连接失败。已按原图无压缩上传，系统不会降质量或改走无参考图生成。${lastError?.message || ''}`,
  )
}

function createEditUploadFailureError(lastError, imageCount) {
  const detail = lastError?.message ? `最后一次错误：${lastError.message}` : ''
  if (imageCount > 1) {
    return new Error(
      `多参考图原图编辑通道连接失败。我已按官方 image[]、兼容 image、images[]、兼容 images、索引 image[0]、索引 images[0]、多图 JSON 七种方式依次尝试，均未成功；过程中没有压缩、没有降质量、没有改走无参考图生成。${detail}`,
    )
  }

  return new Error(
    `参考图原图编辑通道连接失败。我已按原图无压缩上传，且没有降质量。${detail}`,
  )
}

function isRetryableStatus(status) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504
}

function isRetryableResponse(status, responseText) {
  return isRetryableStatus(status) || isUpstreamConcurrencyLimitText(responseText)
}

function isUpstreamConcurrencyLimitText(text) {
  return /(并发|请求数量过多|too many|rate limit|rate_limit|concurrent|throttle|限流|算力限制|算力|容量限制|capacity|quota|资源繁忙|系统繁忙|稍后再试|please try again later)/i.test(String(text || ''))
}

function upstreamRetryDelayMs(attempt, text) {
  const baseDelay = isUpstreamConcurrencyLimitText(text) ? 5200 : 1200
  return baseDelay * attempt
}

function imageChannelRetryDelayMs(round, text) {
  const baseDelay = isUpstreamConcurrencyLimitText(text) ? Math.max(imageChannelRetryBaseDelayMs, 12000) : imageChannelRetryBaseDelayMs
  return Math.min(imageChannelRetryMaxDelayMs, baseDelay + (round - 1) * 4000)
}

function readPositiveIntegerEnv(name, fallback) {
  const value = Number.parseInt(process.env[name] || '', 10)
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function readJsonBody(req) {
  let size = 0
  const chunks = []

  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBodyBytes) {
      throw new Error('Request body is too large')
    }
    chunks.push(chunk)
  }

  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function extractResponsesContent(json) {
  if (!json) return ''
  if (typeof json.output_text === 'string') return json.output_text
  if (!Array.isArray(json.output)) return ''

  return json.output
    .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
    .map((part) => part?.text || '')
    .filter(Boolean)
    .join('\n')
}

function extractServerSentText(text) {
  let doneText = ''
  const deltas = []

  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data: ')) continue
    const data = line.slice(6)
    if (data === '[DONE]') continue

    const event = parseJson(data)
    if (event?.type === 'response.output_text.delta' && typeof event.delta === 'string') {
      deltas.push(event.delta)
    }
    if (event?.type === 'response.output_text.done' && typeof event.text === 'string') {
      doneText = event.text
    }
  }

  return doneText || deltas.join('')
}

function mimeTypeFor(filePath) {
  const types = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.gif': 'image/gif',
  }
  return types[extname(filePath).toLowerCase()] || 'image/png'
}

async function normalizeImageResponse(json) {
  const items = collectUpstreamImageItems(json)
  const imageUrls = []
  const revisedPrompts = []

  for (const item of items) {
    const directUrl = item?.url || item?.image_url || item?.imageUrl
    const b64 = item?.b64_json || item?.base64 || item?.image_base64
    const revisedPrompt = item?.revised_prompt || item?.revisedPrompt || json?.revised_prompt || ''

    if (directUrl) {
      imageUrls.push(await saveGeneratedImageFromUrl(directUrl))
      revisedPrompts.push(revisedPrompt)
      continue
    }

    if (typeof b64 === 'string' && b64.startsWith('data:')) {
      imageUrls.push(await saveDataUrl(b64))
      revisedPrompts.push(revisedPrompt)
      continue
    }

    if (typeof b64 === 'string') {
      imageUrls.push(await saveBase64Image(b64, 'image/png'))
      revisedPrompts.push(revisedPrompt)
    }
  }

  if (!imageUrls.length) {
    throw new Error('No image was returned by the upstream API')
  }

  return {
    imageUrl: imageUrls[0],
    imageUrls,
    revisedPrompt: revisedPrompts[0] || json?.revised_prompt || '',
    revisedPrompts,
  }
}

function collectUpstreamImageItems(json) {
  const candidates = [
    ...(Array.isArray(json?.data) ? json.data : []),
    ...(Array.isArray(json?.images) ? json.images : []),
    ...(Array.isArray(json?.output) ? json.output : []),
  ].filter(Boolean)
  return candidates.length ? candidates : [json]
}

function isEmptyImageResponseError(error) {
  return /No image was returned by the upstream API/i.test(error?.message || '')
}

async function saveDataUrl(dataUrl) {
  const match = dataUrl.match(/^data:(.+?);base64,(.+)$/)
  if (!match) {
    throw new Error('Invalid data URL returned by upstream API')
  }
  return saveBase64Image(match[2], match[1])
}

async function saveBase64Image(base64, mimeType) {
  const ext = extensionForMimeType(mimeType)
  const fileName = `${Date.now()}-${randomUUID()}.${ext}`
  await mkdir(generatedDir, { recursive: true })
  await writeFile(join(generatedDir, fileName), Buffer.from(base64, 'base64'))
  return `/generated/${fileName}`
}

async function saveGeneratedImageFromUrl(imageUrl) {
  if (String(imageUrl || '').startsWith('/generated/')) return imageUrl
  if (String(imageUrl || '').startsWith('data:image/')) return saveDataUrl(imageUrl)

  if (String(imageUrl || '').startsWith('/')) {
    const filePath = findPublicFile(imageUrl)
    if (!filePath) return imageUrl
    const mimeType = mimeTypeFor(filePath)
    const buffer = readFileSync(filePath)
    return saveGeneratedImageBuffer(buffer, mimeType)
  }

  const parsed = new URL(imageUrl)
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    throw new Error('Unsupported generated image URL returned by upstream API')
  }

  const response = await fetchWithTimeout(parsed.toString(), {}, upstreamTimeoutMs)
  if (!response.ok) {
    throw new Error(`Generated image download failed: ${response.status}`)
  }
  const mimeType = response.headers.get('content-type')?.split(';')[0]?.trim() || mimeTypeFor(parsed.pathname)
  if (!isAllowedImageMimeType(mimeType)) {
    throw new Error('Generated image URL did not return an image')
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  if (!looksLikeImage(buffer, mimeType)) {
    throw new Error('Generated image content is invalid')
  }
  return saveGeneratedImageBuffer(buffer, mimeType)
}

async function saveGeneratedImageBuffer(buffer, mimeType) {
  await mkdir(generatedDir, { recursive: true })
  const fileName = `${Date.now()}-${randomUUID()}.${extensionForMimeType(mimeType)}`
  await writeFile(join(generatedDir, fileName), buffer)
  return `/generated/${fileName}`
}

function findPublicFile(relativePath) {
  const normalizedRelativePath = String(relativePath || '').replace(/^\/+/, '')
  if (normalizedRelativePath.startsWith('generated/')) {
    const generatedRelativePath = normalizedRelativePath.replace(/^generated\/+/, '')
    const resolvedGeneratedPath = normalize(join(generatedDir, generatedRelativePath))
    if (isPathInside(generatedDir, resolvedGeneratedPath) && existsSync(resolvedGeneratedPath)) {
      return resolvedGeneratedPath
    }
  }
  const searchDirs = [writablePublicDir, publicDir].filter(Boolean)
  for (const baseDir of searchDirs) {
    const resolvedPath = normalize(join(baseDir, normalizedRelativePath))
    if (isPathInside(baseDir, resolvedPath) && existsSync(resolvedPath)) {
      return resolvedPath
    }
  }
  return ''
}

async function resolveLocalAssetOpenTarget(imageUrl) {
  await mkdir(generatedDir, { recursive: true })
  await mkdir(uploadsDir, { recursive: true })

  if (!imageUrl) return generatedDir

  const normalizedImageUrl = String(imageUrl || '').replace(/^\/+/, '')
  if (normalizedImageUrl.startsWith('generated/')) {
    const filePath = findPublicFile(normalizedImageUrl)
    return filePath ? filePath : generatedDir
  }
  if (normalizedImageUrl.startsWith('uploads/')) {
    const filePath = findPublicFile(normalizedImageUrl)
    return filePath ? filePath : uploadsDir
  }
  return generatedDir
}

function openPathInFileManager(targetPath) {
  const normalizedTargetPath = normalize(targetPath)
  const allowedRoots = [generatedDir, uploadsDir].map((dir) => normalize(dir))
  const isAllowed = allowedRoots.some(
    (root) => normalizedTargetPath === root || isPathInside(root, normalizedTargetPath),
  )
  if (!isAllowed) {
    throw new Error('Only TapFlow local image folders can be opened')
  }

  if (process.platform === 'win32') {
    const args = existsSync(normalizedTargetPath) && !isDirectoryPath(normalizedTargetPath)
      ? ['/select,', normalizedTargetPath]
      : [normalizedTargetPath]
    spawn('explorer.exe', args, { detached: true, stdio: 'ignore' }).unref()
    return
  }

  const directoryPath = isDirectoryPath(normalizedTargetPath) ? normalizedTargetPath : dirname(normalizedTargetPath)
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open'
  spawn(command, [directoryPath], { detached: true, stdio: 'ignore' }).unref()
}

function isDirectoryPath(targetPath) {
  try {
    return statSync(targetPath).isDirectory()
  } catch {
    return false
  }
}

function isPathInside(baseDir, targetPath) {
  const relativePath = relative(baseDir, targetPath)
  return relativePath === '' || (!relativePath.startsWith('..') && !isAbsolute(relativePath))
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}

function loadLocalEnv() {
  const envFiles = [
    process.env.TAPFLOW_ENV_FILE,
    process.env.TAPFLOW_DATA_DIR ? join(process.env.TAPFLOW_DATA_DIR, '.env') : '',
    new URL('./.env', import.meta.url),
  ].filter(Boolean)

  for (const envFile of envFiles) {
    if (!existsSync(envFile)) continue

    const lines = readFileSync(envFile, 'utf8').split(/\r?\n/)
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue

      const [rawKey, ...valueParts] = trimmed.split('=')
      const key = rawKey.replace(/^\uFEFF/, '')
      const value = valueParts.join('=').trim().replace(/^['"]|['"]$/g, '')
      if (key && !process.env[key]) {
        process.env[key] = value
      }
    }
  }
}

