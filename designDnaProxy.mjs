import { getRuntimeSettings } from './runtimeSettings.mjs'
import { loadEnvFiles, resolveProjectEnvFiles } from './envLoader.mjs'
import { resolveImageDataUrl, sendJson, fetchWithTimeout } from './reversePromptProxy.mjs'
import { fileURLToPath } from 'node:url'

const defaultChatBaseUrl = 'https://code.newcli.com/codex/v1'
const defaultChatModel = 'gpt-5.5'
const maxBodyBytes = 16 * 1024 * 1024

loadEnvFiles({ files: resolveProjectEnvFiles(fileURLToPath(new URL('.', import.meta.url))) })

/**
 * POST /api/design/product-dna
 *
 * Accepts an imageUrl (server file path or data URL), resolves it to a data URL
 * on the server, sends it to the Vision model for design DNA extraction, and
 * returns parsed JSON with material/color/shape/craft/style/keyFeatures/textureNotes.
 *
 * This REPLACES the client-side resizeImageForVision + direct-fetch flow that
 * was unreliable in React contexts (Image.onload not firing, 8s timeouts,
 * giant data-URL payloads causing proxy body-size rejections).
 */
export async function handleProductDesignDNA(req, res) {
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return
    }

    const body = await readJsonBody(req)
    const imageUrl = String(body.imageUrl || '').trim()
    const productName = String(body.productName || '').trim()
    const brief = String(body.brief || '').trim()

    if (!imageUrl) {
      sendJson(res, 400, { error: 'imageUrl is required' })
      return
    }
    if (imageUrl.length > maxBodyBytes) {
      sendJson(res, 413, { error: 'imageUrl payload is too large' })
      return
    }

    const chatSettings = getRuntimeSettings().chat || {}
    const apiKey = chatSettings.apiKey || process.env.CHAT_API_KEY || process.env.CODEX_API_KEY
    if (!apiKey) {
      sendJson(res, 500, { error: 'Missing CHAT_API_KEY on the server' })
      return
    }

    const baseUrl = normalizeHttpsBaseUrl(
      chatSettings.baseUrl || process.env.CHAT_API_BASE_URL || defaultChatBaseUrl,
    )
    const model = String(body.model || chatSettings.model || process.env.CHAT_MODEL || defaultChatModel).trim()

    // Resolve the image — works for /generated/... paths, public/... paths,
    // data: URLs, and TAPFLOW_DATA_DIR layout.
    const imageDataUrl = await resolveImageDataUrl(imageUrl)

    const systemPrompt = [
      '你是资深商业设计总监。根据产品图分析设计DNA。',
      '严格按以下JSON格式输出，不要输出其他内容：',
      '{"material":"材质描述","color":"色彩描述","shape":"形态描述","craft":"工艺描述","style":"风格描述","keyFeatures":"3-5个关键特征","textureNotes":"表面处理描述"}',
      '每个字段20-60字中文。',
    ].join('\n')

    const userText = '产品：' + productName + (brief ? '。' + brief : '') + '。请输出JSON。'

    const upstreamResponse = await fetchWithTimeout(
      `${baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0.25,
          max_completion_tokens: 800,
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: [
                { type: 'image_url', image_url: { url: imageDataUrl } },
                { type: 'text', text: userText },
              ],
            },
          ],
        }),
      },
      120000, // 2-minute timeout for Vision analysis
    )

    const responseText = await upstreamResponse.text()
    const upstreamJson = parseJson(responseText)

    if (!upstreamResponse.ok) {
      const errMsg =
        upstreamJson?.error?.message || upstreamJson?.error || responseText || 'Vision API request failed'
      sendJson(res, upstreamResponse.status, { error: errMsg })
      return
    }

    // Extract text content from the upstream response
    const content =
      extractContentText(upstreamJson) ||
      extractStreamText(responseText) ||
      ''

    if (!content.trim()) {
      sendJson(res, 502, { error: 'Vision model returned empty content' })
      return
    }

    const parsed = parseJsonSafely(content)
    if (!parsed) {
      sendJson(res, 502, {
        error: 'Vision model did not return valid JSON for design DNA',
        raw: content.slice(0, 500),
      })
      return
    }

    sendJson(res, 200, {
      productName,
      material: parsed.material || '',
      color: parsed.color || '',
      shape: parsed.shape || '',
      craft: parsed.craft || '',
      style: parsed.style || '',
      keyFeatures: parsed.keyFeatures || '',
      textureNotes: parsed.textureNotes || '',
      rawModel: upstreamJson?.model || model,
    })
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Design DNA extraction failed' })
  }
}

// ── helpers ──

async function readJsonBody(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBodyBytes) throw new Error('Request body is too large')
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

function normalizeHttpsBaseUrl(value) {
  const url = String(value || '').trim().replace(/\/$/, '')
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS chat API endpoints are allowed')
  }
  parsed.hash = ''
  return parsed.toString().replace(/\/$/, '')
}

function extractContentText(json) {
  if (!json || typeof json !== 'object') return ''
  // chat/completions format
  const messageContent = json?.choices?.[0]?.message?.content
  if (typeof messageContent === 'string') return messageContent
  if (Array.isArray(messageContent)) {
    return messageContent
      .map((p) => (typeof p === 'string' ? p : p?.text || ''))
      .filter(Boolean)
      .join('\n')
  }
  // responses format
  if (typeof json?.output_text === 'string') return json.output_text
  if (typeof json?.text === 'string') return json.text
  if (Array.isArray(json?.output)) {
    return json.output
      .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
      .map((p) => (typeof p === 'string' ? p : p?.text || ''))
      .filter(Boolean)
      .join('\n')
  }
  return ''
}

function extractStreamText(text) {
  let content = ''
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.startsWith('data: ')) continue
    const data = line.slice(6)
    if (data === '[DONE]') continue
    const event = parseJson(data)
    const delta = event?.choices?.[0]?.delta?.content
    if (typeof delta === 'string') content += delta
    const message = event?.choices?.[0]?.message?.content
    if (typeof message === 'string') content += message
  }
  return content
}

function parseJsonSafely(text) {
  try {
    return JSON.parse(text)
  } catch {
    /* continue */
  }
  const m = String(text || '').match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]
  try {
    return m ? JSON.parse(m) : null
  } catch {
    /* continue */
  }
  const i0 = text?.indexOf('{')
  const i1 = text?.lastIndexOf('}')
  if (i0 >= 0 && i1 > i0) {
    try {
      return JSON.parse(text.slice(i0, i1 + 1))
    } catch {
      /* continue */
    }
  }
  return null
}

/**
 * POST /api/design/analyze-references
 *
 * Accepts an array of reference images (server file paths or data URLs),
 * resolves each to a data URL on the server, sends all to Vision model
 * for deep design pattern extraction, returns structured analysis JSON.
 */
export async function handleReferenceAnalysis(req, res) {
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return
    }

    const body = await readJsonBody(req)
    const referenceImages = Array.isArray(body.referenceImages) ? body.referenceImages.slice(0, 10) : []
    const productName = String(body.productName || '').trim()
    const blueprint = Array.isArray(body.blueprint) ? body.blueprint : []

    if (!referenceImages.length) {
      sendJson(res, 400, { error: 'At least one reference image is required' })
      return
    }

    const chatSettings = getRuntimeSettings().chat || {}
    const apiKey = chatSettings.apiKey || process.env.CHAT_API_KEY || process.env.CODEX_API_KEY
    if (!apiKey) {
      sendJson(res, 500, { error: 'Missing CHAT_API_KEY on the server' })
      return
    }

    const baseUrl = normalizeHttpsBaseUrl(
      chatSettings.baseUrl || process.env.CHAT_API_BASE_URL || defaultChatBaseUrl,
    )
    const model = String(body.model || chatSettings.model || process.env.CHAT_MODEL || defaultChatModel).trim()

    // Resolve all images server-side
    const imageBlocks = []
    for (const ref of referenceImages) {
      const url = String(ref.url || ref.imageUrl || '').trim()
      if (!url) continue
      try {
        const dataUrl = await resolveImageDataUrl(url)
        imageBlocks.push({ type: 'image_url', image_url: { url: dataUrl } })
      } catch { /* skip unresolvable images */ }
    }
    if (!imageBlocks.length) {
      sendJson(res, 400, { error: 'No valid reference images could be resolved' })
      return
    }

    // Detect tall images
    const hasTall = referenceImages.some((ref) => (ref.height || 0) > 3000 || (ref.width || 0) > 3000)
    const dims = referenceImages.map((ref) => (ref.width || '?') + '×' + (ref.height || '?')).join('、')

    const blueprintText = blueprint.map((p, i) =>
      (i + 1) + '. [' + p.id + '] ' + p.label + '：' + p.desc
    ).join('\n')

    const systemPrompt = [
      '你是顶级电商详情页设计分析师。深度分析参考详情页，提取可精确复用的设计模式。',
      hasTall ? '【注意】参考图是超长拼接图（完整详情页），请在图中逐段识别页面分界点。' : '',
      '提取维度：色彩分区、间距系统、图文比例、字体层级、产品呈现方式、页面过渡节奏、装饰元素。',
      '返回 JSON：{"overallStyle":"...","colorSystem":"...","spacingSystem":"...","typographyPattern":"...","imageTextRatio":"...","decorationPattern":"...","replicationGuide":"...","pageMapping":[{"refSection":1,"mappedPageId":"hero","pageType":"首屏","visualBreakdown":"【角度】...【构图】...【光线】...【背景】...【产品占比】...【留白】...","designTakeaway":"..."}],"inferredPages":[],"keyTakeaways":[]}',
    ].filter(Boolean).join('\n')

    const userContent = [
      ...imageBlocks,
      { type: 'text', text: [
        '请深度分析这 ' + referenceImages.length + ' 张参考详情页。',
        hasTall ? '参考图尺寸：' + dims + '（超长拼接图，请逐段识别页面分界）' : '',
        '目标10屏框架：' + blueprintText,
        '产品：' + productName + '。请输出完整深度分析JSON，每页 visualBreakdown 具体到角度/构图/光线/背景/产品占比/留白。',
      ].filter(Boolean).join('\n') },
    ]

    const upstreamResponse = await fetchWithTimeout(
      `${baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, temperature: 0.2, max_completion_tokens: 4000, messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userContent }] }),
      },
      180000,
    )

    const responseText = await upstreamResponse.text()
    const upstreamJson = parseJson(responseText)

    if (!upstreamResponse.ok) {
      sendJson(res, upstreamResponse.status, { error: upstreamJson?.error?.message || responseText || 'Vision API failed' })
      return
    }

    const content = extractContentText(upstreamJson) || extractStreamText(responseText) || ''
    if (!content.trim()) {
      sendJson(res, 502, { error: 'Vision model returned empty content' })
      return
    }

    const parsed = parseJsonSafely(content)
    if (!parsed) {
      sendJson(res, 502, { error: 'Vision model did not return valid JSON', raw: content.slice(0, 500) })
      return
    }

    const pageMapping = Array.isArray(parsed.pageMapping) ? parsed.pageMapping : []
    const inferredPages = Array.isArray(parsed.inferredPages) ? parsed.inferredPages : []

    const perPageReference = {}
    for (const m of pageMapping) {
      if (m.mappedPageId && m.visualBreakdown) {
        perPageReference[m.mappedPageId] = { visual: m.visualBreakdown, takeaway: m.designTakeaway || '' }
      }
    }
    for (const inf of inferredPages) {
      if (inf.mappedPageId && inf.suggestion) {
        perPageReference[inf.mappedPageId] = { visual: inf.suggestion, takeaway: '推断' }
      }
    }

    sendJson(res, 200, {
      overallStyle: parsed.overallStyle || '',
      colorSystem: parsed.colorSystem || '',
      spacingSystem: parsed.spacingSystem || '',
      typographyPattern: parsed.typographyPattern || '',
      imageTextRatio: parsed.imageTextRatio || '',
      decorationPattern: parsed.decorationPattern || '',
      replicationGuide: parsed.replicationGuide || '',
      pageMapping, inferredPages, perPageReference,
      keyTakeaways: Array.isArray(parsed.keyTakeaways) ? parsed.keyTakeaways : [],
      referenceSummary: parsed.overallStyle || '参考行业优秀详情页设计模式',
    })
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Reference analysis failed' })
  }
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
