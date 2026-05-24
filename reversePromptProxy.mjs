import { existsSync, readFileSync } from 'node:fs'
import { extname, isAbsolute, join, normalize, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getRuntimeSettings } from './runtimeSettings.mjs'
import { loadEnvFiles, resolveProjectEnvFiles } from './envLoader.mjs'

const defaultChatBaseUrl = 'https://code.newcli.com/codex/v1'
const defaultChatModel = 'gpt-5.5'
const maxBodyBytes = 10 * 1024 * 1024
const maxImageBytes = 48 * 1024 * 1024
const root = fileURLToPath(new URL('.', import.meta.url))
const publicDir = join(root, 'public')
const writablePublicDir = process.env.TAPFLOW_DATA_DIR ? join(process.env.TAPFLOW_DATA_DIR, 'public') : publicDir
const generatedDir = process.env.TAPFLOW_DATA_DIR ? join(process.env.TAPFLOW_DATA_DIR, 'generated') : join(publicDir, 'generated')

const reversePromptInstruction = [
  'You are an expert image prompt reverse engineer for high-end commercial image generation.',
  'Inspect the uploaded image carefully. Do not use prior metadata, filenames, saved prompts, or guesses.',
  'Return JSON only. Do not use markdown. Do not explain.',
  'Required JSON schema: {"positivePrompt":"","negativePrompt":""}.',
  'positivePrompt must be Simplified Chinese, 180-420 Chinese characters, and directly usable for image generation. It must describe only visible content: subject, count, product identity, shape, material, color, texture, composition, framing, camera angle, lighting, background, style, sharpness, aspect ratio, and any visible text or product details.',
  'negativePrompt must be Simplified Chinese, 80-220 Chinese characters. It must list generation errors to avoid: low resolution, blur, noise, deformed structure, extra objects, wrong material, wrong color, garbled text, wrong typography, over-beautification, cartoon style, dirty background, bad crop, missing subject.',
  'The goal is to let the user reuse the positive and negative prompts to reproduce an image as close as possible to the uploaded image.',
].join('\n')

loadEnvFiles({ files: resolveProjectEnvFiles(fileURLToPath(new URL('.', import.meta.url))) })

export async function handleReversePrompt(req, res) {
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return
    }

    const body = await readJsonBody(req)
    const imageUrl = String(body.imageUrl || '').trim()
    if (!imageUrl) {
      sendJson(res, 400, { error: 'imageUrl is required' })
      return
    }
    if (imageUrl.length > maxBodyBytes) {
      sendJson(res, 413, { error: 'imageUrl payload is too large' })
      return
    }
    if (/^https?:\/\//i.test(imageUrl)) {
      sendJson(res, 500, { error: 'Remote image URLs are not allowed; import the image into the canvas first' })
      return
    }

    const chatSettings = getRuntimeSettings().chat || {}
    const apiKey = chatSettings.apiKey || process.env.CHAT_API_KEY || process.env.CODEX_API_KEY
    if (!apiKey) {
      sendJson(res, 500, { error: 'Missing CHAT_API_KEY on the server' })
      return
    }

    const baseUrl = normalizeHttpsBaseUrl(chatSettings.baseUrl || process.env.CHAT_API_BASE_URL || defaultChatBaseUrl)
    const model = String(body.model || chatSettings.model || process.env.CHAT_MODEL || defaultChatModel).trim()
    const imageDataUrl = await resolveImageDataUrl(imageUrl)

    const result = await requestReversePromptStrict({ baseUrl, apiKey, model, imageDataUrl })
    const positivePrompt = cleanText(result.positivePrompt)
    const negativePrompt = cleanText(result.negativePrompt)

    if (!positivePrompt || !negativePrompt) {
      sendJson(res, 502, {
        error: buildReversePromptError(model, result.lastError),
        raw: result.rawText || '',
      })
      return
    }

    if (!isUsableReversePrompt(positivePrompt)) {
      sendJson(res, 502, {
        error: '\u6a21\u578b\u8fd4\u56de\u5185\u5bb9\u4e0d\u662f\u53ef\u76f4\u63a5\u4f7f\u7528\u7684\u56fe\u7247\u53cd\u63a8\u63d0\u793a\u8bcd\uff0c\u8bf7\u91cd\u8bd5',
        raw: result.rawText || positivePrompt,
      })
      return
    }

    sendJson(res, 200, {
      prompt: formatReversePrompt({ positivePrompt, negativePrompt }),
      positivePrompt,
      negativePrompt,
      rawModel: result.model,
      endpoint: result.endpoint,
    })
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Reverse prompt proxy failed' })
  }
}

async function requestReversePromptStrict({ baseUrl, apiKey, model, imageDataUrl }) {
  let lastError = ''
  let lastRawText = ''
  const attempts = [
    {
      endpoint: 'chat/completions:stream:function:image_url_object',
      run: () =>
        requestChatCompletionsStream({
          baseUrl,
          apiKey,
          model,
          imageDataUrl,
          imageMode: 'image_url_object',
          functionMode: true,
        }),
    },
    {
      endpoint: 'chat/completions:stream:json:image_url_object',
      run: () =>
        requestChatCompletionsStream({
          baseUrl,
          apiKey,
          model,
          imageDataUrl,
          imageMode: 'image_url_object',
          jsonMode: true,
        }),
    },
    {
      endpoint: 'chat/completions:json:image_url_object',
      run: () => requestChatCompletions({ baseUrl, apiKey, model, imageDataUrl, imageMode: 'image_url_object', jsonMode: true }),
    },
    {
      endpoint: 'chat/completions:json:image_url_string',
      run: () => requestChatCompletions({ baseUrl, apiKey, model, imageDataUrl, imageMode: 'image_url_string', jsonMode: true }),
    },
    {
      endpoint: 'responses:input_image',
      run: () => requestResponses({ baseUrl, apiKey, model, imageDataUrl, imageMode: 'input_image' }),
    },
    {
      endpoint: 'chat/completions:stream:strict:image_url_object',
      run: () =>
        requestChatCompletionsStream({
          baseUrl,
          apiKey,
          model,
          imageDataUrl,
          imageMode: 'image_url_object',
          strictRepair: true,
          functionMode: true,
        }),
    },
    {
      endpoint: 'chat/completions:strict:image_url_object',
      run: () =>
        requestChatCompletions({
          baseUrl,
          apiKey,
          model,
          imageDataUrl,
          imageMode: 'image_url_object',
          strictRepair: true,
          functionMode: true,
        }),
    },
  ]

  for (const attempt of attempts) {
    try {
      const rawText = cleanText(await attempt.run())
      lastRawText = rawText
      const parsed = parseReversePrompt(rawText)
      if (parsed.positivePrompt && parsed.negativePrompt) {
        return { ...parsed, rawText, model, endpoint: attempt.endpoint, lastError }
      }
      if (rawText) {
        const repaired = await requestSameModelJsonCorrection({
          baseUrl,
          apiKey,
          model,
          imageDataUrl,
          rawText,
        })
        const repairedParsed = parseReversePrompt(repaired)
        if (repairedParsed.positivePrompt && repairedParsed.negativePrompt) {
          return {
            ...repairedParsed,
            rawText: repaired,
            model,
            endpoint: `${attempt.endpoint}+same-model-json-correction`,
            lastError,
          }
        }
      }
      lastError = 'The model response did not include both positivePrompt and negativePrompt after same-model JSON correction.'
    } catch (error) {
      lastError = compactError(error)
    }
  }

  return { positivePrompt: '', negativePrompt: '', rawText: lastRawText, model, endpoint: '', lastError }
}

async function requestResponses({ baseUrl, apiKey, model, imageDataUrl, imageMode }) {
  const imagePart =
    imageMode === 'image_url'
      ? { type: 'image_url', image_url: { url: imageDataUrl } }
      : { type: 'input_image', image_url: imageDataUrl }

  const upstreamResponse = await fetchWithTimeout(`${baseUrl}/responses`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: 'user',
          content: [{ type: 'input_text', text: reversePromptInstruction }, imagePart],
        },
      ],
      stream: false,
    }),
  })

  return readUpstreamText(upstreamResponse)
}

async function requestChatCompletions({
  baseUrl,
  apiKey,
  model,
  imageDataUrl,
  imageMode,
  jsonMode = false,
  strictRepair = false,
  functionMode = false,
}) {
  const imagePart = chatImagePart(imageDataUrl, imageMode)
  const payload = {
    model,
    messages: [
      {
        role: 'system',
        content:
          'You are a strict visual prompt reverse-engineering assistant. Return JSON only with positivePrompt and negativePrompt.',
      },
      {
        role: 'user',
        content: [{ type: 'text', text: strictRepair ? strictReversePromptInstructionSafe() : reversePromptInstruction }, imagePart],
      },
    ],
    temperature: 0.1,
    max_completion_tokens: 2200,
  }
  if (jsonMode) {
    payload.response_format = { type: 'json_object' }
  }
  if (functionMode) {
    payload.tools = [reversePromptToolDefinition()]
    payload.tool_choice = { type: 'function', function: { name: 'return_reverse_prompt' } }
  }

  const upstreamResponse = await fetchWithTimeout(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  return readUpstreamText(upstreamResponse)
}

async function requestChatCompletionsStream({
  baseUrl,
  apiKey,
  model,
  imageDataUrl,
  imageMode,
  jsonMode = false,
  strictRepair = false,
  functionMode = false,
}) {
  const imagePart = chatImagePart(imageDataUrl, imageMode)
  const payload = {
    model,
    messages: [
      {
        role: 'system',
        content:
          'You are a strict visual prompt reverse-engineering assistant. Return only the requested structured result with positivePrompt and negativePrompt.',
      },
      {
        role: 'user',
        content: [{ type: 'text', text: strictRepair ? strictReversePromptInstructionSafe() : reversePromptInstruction }, imagePart],
      },
    ],
    temperature: 0.1,
    max_completion_tokens: 2200,
    stream: true,
  }
  if (jsonMode) payload.response_format = { type: 'json_object' }
  if (functionMode) {
    payload.tools = [reversePromptToolDefinition()]
    payload.tool_choice = { type: 'function', function: { name: 'return_reverse_prompt' } }
  }

  const upstreamResponse = await fetchWithTimeout(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  const responseText = await upstreamResponse.text()
  const upstreamJson = parseJson(responseText)
  if (!upstreamResponse.ok) {
    throw new Error(upstreamErrorMessage(upstreamJson, responseText) || 'Reverse prompt stream failed')
  }
  return extractChatCompletionStreamText(responseText) || extractServerSentText(responseText)
}

async function requestSameModelJsonCorrection({ baseUrl, apiKey, model, imageDataUrl, rawText }) {
  const imagePart = chatImagePart(imageDataUrl, 'image_url_object')
  const upstreamResponse = await fetchWithTimeout(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content:
            'You are the same high-quality vision model path. Do not switch model. Convert the visual analysis into strict JSON with positivePrompt and negativePrompt.',
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: [
                strictReversePromptInstructionSafe(),
                'The previous same-model response was not valid structured output. Use the image as the source of truth, not the previous text.',
                `Previous raw response:\n${String(rawText || '').slice(0, 4000)}`,
              ].join('\n\n'),
            },
            imagePart,
          ],
        },
      ],
      tools: [reversePromptToolDefinition()],
      tool_choice: { type: 'function', function: { name: 'return_reverse_prompt' } },
      temperature: 0.05,
      max_completion_tokens: 2200,
      stream: true,
    }),
  })

  const responseText = await upstreamResponse.text()
  const upstreamJson = parseJson(responseText)
  if (!upstreamResponse.ok) {
    throw new Error(upstreamErrorMessage(upstreamJson, responseText) || 'Reverse prompt same-model correction failed')
  }
  return extractChatCompletionStreamText(responseText) || extractServerSentText(responseText)
}

function reversePromptToolDefinition() {
  return {
    type: 'function',
    function: {
      name: 'return_reverse_prompt',
      description:
        'Return a directly usable high-quality reverse image prompt pair in Simplified Chinese. Do not explain.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          positivePrompt: {
            type: 'string',
            description:
              'Positive image generation prompt in Simplified Chinese. Describe only visible subject, product details, composition, camera, light, background, style, material, color, text, and aspect ratio.',
          },
          negativePrompt: {
            type: 'string',
            description:
              'Negative image generation prompt in Simplified Chinese. List visible-generation mistakes to avoid: blur, deformation, wrong product, wrong material, wrong colors, bad text, artifacts, bad crop.',
          },
        },
        required: ['positivePrompt', 'negativePrompt'],
      },
    },
  }
}

function chatImagePart(imageDataUrl, imageMode) {
  if (imageMode === 'input_image') return { type: 'input_image', image_url: imageDataUrl }
  if (imageMode === 'image_url_string') return { type: 'image_url', image_url: imageDataUrl }
  return { type: 'image_url', image_url: { url: imageDataUrl } }
}

function strictReversePromptInstruction() {
  return [
    reversePromptInstruction,
    'This is a strict retry on the same configured high-quality model. You must return valid JSON only.',
    'Both fields are mandatory. Do not omit negativePrompt. Do not return a single paragraph.',
    'Example shape only: {"positivePrompt":"中文正向提示词...","negativePrompt":"中文负向提示词..."}',
  ].join('\n')
}

function strictReversePromptInstructionSafe() {
  const example = {
    positivePrompt: '中文正向提示词...',
    negativePrompt: '中文负向提示词...',
  }
  return [
    reversePromptInstruction,
    'This is a strict retry on the same configured high-quality model. You must return valid JSON only.',
    'Both fields are mandatory. Do not omit negativePrompt. Do not return a single paragraph.',
    `Example shape only: ${JSON.stringify(example)}`,
  ].join('\n')
}

async function readUpstreamText(upstreamResponse) {
  const responseText = await upstreamResponse.text()
  const upstreamJson = parseJson(responseText)
  if (!upstreamResponse.ok) {
    throw new Error(upstreamErrorMessage(upstreamJson, responseText) || 'Reverse prompt failed')
  }
  return (
    extractAssistantContent(upstreamJson) ||
    extractResponsesContent(upstreamJson) ||
    extractAnyText(upstreamJson) ||
    extractServerSentText(responseText)
  )
}

function parseReversePrompt(text) {
  const raw = cleanText(text)
  if (!raw) return { positivePrompt: '', negativePrompt: '' }

  const jsonText = extractJsonObjectText(raw)
  const parsed = jsonText ? parseJson(jsonText) : parseJson(raw)
  if (parsed && typeof parsed === 'object') {
    return {
      positivePrompt: readPromptObjectValue(parsed, 'positive'),
      negativePrompt: readPromptObjectValue(parsed, 'negative'),
    }
  }

  const positiveMatch = raw.match(/(?:\u6b63\u5411\u63d0\u793a\u8bcd|\u6b63\u9762\u63d0\u793a\u8bcd|\u6b63\u5411|\u6b63\u9762|positivePrompt|positive prompt|positive_prompt|prompt)\s*[:\uff1a]\s*([\s\S]*?)(?=(?:\u8d1f\u5411\u63d0\u793a\u8bcd|\u8d1f\u9762\u63d0\u793a\u8bcd|\u8d1f\u5411|\u8d1f\u9762|negativePrompt|negative prompt|negative_prompt|negative)\s*[:\uff1a]|$)/i)
  const negativeMatch = raw.match(/(?:\u8d1f\u5411\u63d0\u793a\u8bcd|\u8d1f\u9762\u63d0\u793a\u8bcd|\u8d1f\u5411|\u8d1f\u9762|negativePrompt|negative prompt|negative_prompt|negative)\s*[:\uff1a]\s*([\s\S]*)/i)
  if (!positiveMatch || !negativeMatch) return { positivePrompt: '', negativePrompt: '' }

  return {
    positivePrompt: cleanText(positiveMatch[1]),
    negativePrompt: cleanText(negativeMatch[1]),
  }
}

function readPromptObjectValue(parsed, kind) {
  const positiveKeys = [
    'positivePrompt',
    'positive_prompt',
    'positive prompt',
    'positive',
    'prompt',
    '\u6b63\u5411\u63d0\u793a\u8bcd',
    '\u6b63\u9762\u63d0\u793a\u8bcd',
    '\u6b63\u5411',
    '\u6b63\u9762',
  ]
  const negativeKeys = [
    'negativePrompt',
    'negative_prompt',
    'negative prompt',
    'negative',
    '\u8d1f\u5411\u63d0\u793a\u8bcd',
    '\u8d1f\u9762\u63d0\u793a\u8bcd',
    '\u8d1f\u5411',
    '\u8d1f\u9762',
  ]
  const keys = kind === 'positive' ? positiveKeys : negativeKeys
  const direct = findStringByKeys(parsed, keys)
  if (direct) return cleanText(direct)

  for (const value of Object.values(parsed)) {
    if (value && typeof value === 'object') {
      const nested = findStringByKeys(value, keys)
      if (nested) return cleanText(nested)
    }
  }
  return ''
}

function findStringByKeys(object, keys) {
  for (const key of keys) {
    const value = object?.[key]
    if (typeof value === 'string' && value.trim()) return value
    if (Array.isArray(value)) {
      const joined = value.map((item) => (typeof item === 'string' ? item : '')).filter(Boolean).join('，')
      if (joined.trim()) return joined
    }
  }
  return ''
}

function extractJsonObjectText(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced) return fenced[1].trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) return text.slice(start, end + 1)
  return ''
}

export async function fetchWithTimeout(url, options, timeoutMs = 300000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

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

export async function resolveImageDataUrl(imageUrl) {
  if (imageUrl.startsWith('data:image/')) {
    const { buffer, mimeType } = dataUrlToBuffer(imageUrl)
    if (buffer.length > maxImageBytes) throw new Error('Image file is too large')
    if (!looksLikeImage(buffer, mimeType)) throw new Error('Invalid image file content')
    return `data:${mimeType};base64,${buffer.toString('base64')}`
  }
  if (/^https?:\/\//i.test(imageUrl)) {
    throw new Error('Remote image URLs are not allowed; import the image into the canvas first')
  }
  if (imageUrl.startsWith('/')) {
    const resolvedPath = findPublicFile(imageUrl)
    if (!resolvedPath) throw new Error('Image file was not found')
    const mimeType = mimeTypeFor(resolvedPath)
    const buffer = readFileSync(resolvedPath)
    if (buffer.length > maxImageBytes) throw new Error('Image file is too large')
    if (!looksLikeImage(buffer, mimeType)) throw new Error('Invalid image file content')
    return `data:${mimeType};base64,${buffer.toString('base64')}`
  }
  throw new Error('Unsupported image URL')
}

function dataUrlToBuffer(dataUrl) {
  const match = String(dataUrl || '').match(/^data:([^;,]+)(;base64)?,([\s\S]+)$/)
  if (!match) throw new Error('Invalid image data URL')
  const mimeType = match[1] || 'image/png'
  const buffer = match[2]
    ? Buffer.from(match[3], 'base64')
    : Buffer.from(decodeURIComponent(match[3]), 'utf8')
  return { mimeType, buffer }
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

function findPublicFile(imageUrl) {
  const relativePath = String(imageUrl || '').replace(/^\/+/, '')
  if (relativePath.startsWith('generated/')) {
    const genPath = relativePath.replace(/^generated\/+/, '')
    const resolved = normalize(join(generatedDir, genPath))
    if (isPathInside(generatedDir, resolved) && existsSync(resolved)) return resolved
  }
  const searchDirs = [writablePublicDir, publicDir].filter(Boolean)
  for (const baseDir of searchDirs) {
    const resolvedPath = normalize(join(baseDir, relativePath))
    if (isPathInside(baseDir, resolvedPath) && existsSync(resolvedPath)) return resolvedPath
  }
  return ''
}

function isPathInside(baseDir, targetPath) {
  const relativePath = relative(baseDir, targetPath)
  return relativePath === '' || (!relativePath.startsWith('..') && !isAbsolute(relativePath))
}

function formatReversePrompt({ positivePrompt, negativePrompt }) {
  return `\u6b63\u5411\u63d0\u793a\u8bcd\uff1a\n${positivePrompt}\n\n\u8d1f\u5411\u63d0\u793a\u8bcd\uff1a\n${negativePrompt}`
}

function buildReversePromptError(model, lastError) {
  const detail = lastError ? `\u6700\u540e\u4e00\u6b21\u9519\u8bef\uff1a${lastError}` : '\u63a5\u53e3\u6ca1\u6709\u8fd4\u56de\u53ef\u8bfb\u53d6\u7684\u89c6\u89c9\u6587\u672c\u5185\u5bb9'
  return `\u53cd\u63a8\u63d0\u793a\u8bcd\u5931\u8d25\uff1a${model} \u6ca1\u6709\u8fd4\u56de\u53ef\u7528\u7684\u6b63\u5411/\u8d1f\u5411\u63d0\u793a\u8bcd\u3002\u7cfb\u7edf\u6ca1\u6709\u5207\u6362\u6a21\u578b\u3001\u6ca1\u6709\u4f7f\u7528\u5386\u53f2\u63d0\u793a\u8bcd\u3001\u6ca1\u6709\u9ed8\u8ba4\u515c\u5e95\u3002${detail}`
}

function normalizeHttpsBaseUrl(value) {
  const url = String(value || '').trim()
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS chat API endpoints are allowed')
  }
  parsed.hash = ''
  return parsed.toString().replace(/\/$/, '')
}

function isUsableReversePrompt(prompt) {
  const value = String(prompt || '').trim()
  if (value.length < 40) return false
  if (value === '[object Object]') return false
  if (/^[?\s]+$/.test(value)) return false
  if (/^(基于当前图片内容|画面核心描述|当前图片|图片节点|image)$/i.test(value)) return false
  if (/\.(png|jpe?g|webp|gif)\b/i.test(value) && value.length < 160) return false
  if (/^(抱歉|无法|不能|我不能|作为)/.test(value)) return false
  return true
}

function cleanText(text) {
  return String(text || '')
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```$/g, '')
    .replace(/^["'\u201c\u201d\u2018\u2019]+|["'\u201c\u201d\u2018\u2019]+$/g, '')
    .trim()
}

function extractAssistantContent(json) {
  const messageContent = json?.choices?.[0]?.message?.content
  const toolArguments = extractChatToolArguments(json?.choices?.[0]?.message?.tool_calls)
  if (toolArguments) return toolArguments
  if (typeof messageContent === 'string') return messageContent
  if (Array.isArray(messageContent)) {
    return messageContent
      .map((part) => {
        if (typeof part === 'string') return part
        if (typeof part?.text === 'string') return part.text
        if (typeof part?.content === 'string') return part.content
        if (typeof part?.value === 'string') return part.value
        return ''
      })
      .filter(Boolean)
      .join('\n')
  }
  if (typeof json?.output_text === 'string') return json.output_text
  if (typeof json?.text === 'string') return json.text
  return ''
}

function extractChatCompletionStreamText(text) {
  let content = ''
  const toolArgumentsByIndex = new Map()

  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data: ')) continue
    const data = line.slice(6)
    if (data === '[DONE]') continue

    const event = parseJson(data)
    const choice = event?.choices?.[0]
    const delta = choice?.delta || choice?.message || {}

    if (typeof delta.content === 'string') content += delta.content
    if (Array.isArray(delta.tool_calls)) {
      for (const toolCall of delta.tool_calls) {
        const index = Number.isInteger(toolCall?.index) ? toolCall.index : 0
        const previous = toolArgumentsByIndex.get(index) || ''
        const next = typeof toolCall?.function?.arguments === 'string' ? toolCall.function.arguments : ''
        if (next) toolArgumentsByIndex.set(index, previous + next)
      }
    }
  }

  return [...toolArgumentsByIndex.values()].find((value) => value.trim()) || content
}

function extractChatToolArguments(toolCalls) {
  if (!Array.isArray(toolCalls)) return ''
  return toolCalls
    .map((toolCall) => toolCall?.function?.arguments || '')
    .filter(Boolean)
    .join('\n')
}

function extractResponsesContent(json) {
  if (!json) return ''
  if (typeof json.output_text === 'string') return json.output_text
  if (!Array.isArray(json.output)) return ''
  return json.output
    .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
    .map((part) => {
      if (typeof part === 'string') return part
      if (typeof part?.text === 'string') return part.text
      if (typeof part?.value === 'string') return part.value
      if (typeof part?.content === 'string') return part.content
      if (typeof part?.text?.value === 'string') return part.text.value
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

function extractAnyText(json) {
  if (!json || typeof json !== 'object') return ''
  const direct = json.output_text || json.text || json.content
  if (typeof direct === 'string' && direct.trim()) return direct
  const found = []
  const visit = (value, key = '') => {
    if (!value || found.length > 20) return
    if (typeof value === 'string') {
      if (/^(output_text|text|content|message|delta|value)$/i.test(key) && value.trim()) found.push(value)
      return
    }
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, key))
      return
    }
    if (typeof value === 'object') Object.entries(value).forEach(([childKey, childValue]) => visit(childValue, childKey))
  }
  visit(json)
  return found.join('\n')
}

function extractServerSentText(text) {
  let doneText = ''
  const deltas = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data: ')) continue
    const data = line.slice(6)
    if (data === '[DONE]') continue
    const event = parseJson(data)
    if (event?.type === 'response.output_text.delta' && typeof event.delta === 'string') deltas.push(event.delta)
    else if (typeof event?.delta === 'string') deltas.push(event.delta)
    if (event?.type === 'response.output_text.done' && typeof event.text === 'string') doneText = event.text
    else if (typeof event?.text === 'string') doneText = event.text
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

function upstreamErrorMessage(json, text) {
  if (typeof json?.error?.message === 'string') return json.error.message
  if (typeof json?.error === 'string') return json.error
  if (typeof json?.message === 'string') return json.message
  return String(text || '').slice(0, 500)
}

function compactError(error) {
  return String(error?.message || error || '').replace(/\s+/g, ' ').slice(0, 300)
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}
