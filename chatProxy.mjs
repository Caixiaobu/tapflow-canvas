import { fileURLToPath } from 'node:url'
import { getRuntimeSettings } from './runtimeSettings.mjs'
import { loadEnvFiles, resolveProjectEnvFiles } from './envLoader.mjs'

const defaultChatBaseUrl = 'https://code.newcli.com/codex/v1'
const defaultChatModel = 'gpt-5.5'
const maxBodyBytes = 8 * 1024 * 1024
const upstreamTimeoutMs = 600000

loadEnvFiles({ files: resolveProjectEnvFiles(fileURLToPath(new URL('.', import.meta.url))) })

export async function handleChatCompletion(req, res) {
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return
    }

    const chatSettings = getRuntimeSettings().chat || {}
    const apiKey = chatSettings.apiKey || process.env.CHAT_API_KEY || process.env.CODEX_API_KEY
    if (!apiKey) {
      sendJson(res, 500, { error: 'Missing CHAT_API_KEY on the server' })
      return
    }

    const body = await readJsonBody(req)
    const messages = Array.isArray(body.messages) ? body.messages : []
    if (!messages.length) {
      sendJson(res, 400, { error: 'messages is required' })
      return
    }
    if (messages.length > 40 || messages.some((message) => messageContentLength(message?.content) > 24000)) {
      sendJson(res, 400, { error: 'messages payload is too large' })
      return
    }

    const baseUrl = normalizeHttpsBaseUrl(chatSettings.baseUrl || process.env.CHAT_API_BASE_URL || defaultChatBaseUrl)
    const model = body.model || chatSettings.model || process.env.CHAT_MODEL || defaultChatModel
    const temperature = normalizeTemperature(body.temperature)
    const responseFormat = normalizeResponseFormat(body.response_format)
    const maxCompletionTokens = normalizeMaxCompletionTokens(body.max_completion_tokens || body.max_tokens)
    const upstreamBody = {
      model,
      messages,
      temperature,
    }
    if (responseFormat) {
      upstreamBody.response_format = responseFormat
    }
    if (maxCompletionTokens) {
      upstreamBody.max_completion_tokens = maxCompletionTokens
    }

    if (body.stream === true) {
      // Client sends stream:true but reads response as JSON — use non-streaming API to avoid SSE buffering
      const nonStreamResponse = await fetchWithTimeout(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(upstreamBody),
      })
      const responseText = await nonStreamResponse.text()
      const upstreamJson = parseJson(responseText)
      let content = ''
      if (nonStreamResponse.ok) {
        content = extractAssistantContent(upstreamJson)
      }
      if (!content.trim()) {
        content = await requestChatCompletionStreamText({
          baseUrl, apiKey, model, messages, temperature, responseFormat, maxCompletionTokens,
        })
      }
      if (!content.trim()) {
        content = await requestResponsesText({ baseUrl, apiKey, model, messages, temperature, maxCompletionTokens })
      }
      sendJson(res, 200, { content, rawModel: model })
      return
    }

    const upstreamResponse = await fetchWithTimeout(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(upstreamBody),
    })

    const responseText = await upstreamResponse.text()
    const upstreamJson = parseJson(responseText)

    if (!upstreamResponse.ok) {
      sendJson(res, upstreamResponse.status, {
        error: upstreamJson?.error?.message || upstreamJson?.error || responseText || 'Chat request failed',
      })
      return
    }

    let content = extractAssistantContent(upstreamJson)
    if (!content.trim()) {
      content = await requestChatCompletionStreamText({ baseUrl, apiKey, model, messages, temperature, responseFormat, maxCompletionTokens })
    }
    if (!content.trim()) {
      content = await requestResponsesText({ baseUrl, apiKey, model, messages, temperature, maxCompletionTokens })
    }

    sendJson(res, 200, {
      content,
      rawModel: upstreamJson?.model || model,
    })
  } catch (error) {
    sendJson(res, 500, { error: normalizeProxyError(error, 'Chat proxy failed') })
  }
}

function messageContentLength(content) {
  if (Array.isArray(content)) {
    return content.reduce((total, part) => total + String(part?.text || part?.content || '').length, 0)
  }
  return String(content || '').length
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

function extractAssistantContent(json) {
  return (
    extractContentValue(json?.choices?.[0]?.message?.content) ||
    extractContentValue(json?.choices?.[0]?.message?.reasoning_content) ||
    extractContentValue(json?.choices?.[0]?.text) ||
    extractContentValue(json?.choices?.[0]?.content) ||
    extractContentValue(json?.choices?.[0]?.delta?.content) ||
    extractContentValue(json?.output_text) ||
    extractContentValue(json?.text) ||
    extractContentValue(json?.content) ||
    extractContentValue(json?.message?.content) ||
    extractContentValue(json?.data?.content) ||
    extractContentValue(json?.result?.content) ||
    extractResponsesContent(json) ||
    ''
  )
}

function extractContentValue(value) {
  if (typeof value === 'string') return value
  if (!value) return ''
  if (Array.isArray(value)) {
    return value.map(extractContentValue).filter(Boolean).join('\n')
  }
  if (typeof value !== 'object') return ''

  return (
    extractContentValue(value.text) ||
    extractContentValue(value.value) ||
    extractContentValue(value.content) ||
    extractContentValue(value.output_text) ||
    extractContentValue(value.message)
  )
}

async function requestResponsesText({ baseUrl, apiKey, model, messages, temperature, maxCompletionTokens }) {
  const upstreamResponse = await fetchWithTimeout(`${baseUrl}/responses`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input: messages.map((message) => ({
        role: normalizeRole(message.role),
        content: normalizeContentParts(message.content),
      })),
      temperature,
      ...(maxCompletionTokens ? { max_output_tokens: maxCompletionTokens } : {}),
      stream: false,
    }),
  })

  const responseText = await upstreamResponse.text()
  const upstreamJson = parseJson(responseText)

  if (!upstreamResponse.ok) {
    throw new Error(upstreamJson?.error?.message || upstreamJson?.error || responseText || 'Responses request failed')
  }

  return extractResponsesContent(upstreamJson) || extractServerSentText(responseText)
}

async function requestChatCompletionStreamText({ baseUrl, apiKey, model, messages, temperature, responseFormat, maxCompletionTokens }) {
  const upstreamBody = {
    model,
    messages,
    temperature,
    stream: true,
  }
  if (responseFormat) {
    upstreamBody.response_format = responseFormat
  }
  if (maxCompletionTokens) {
    upstreamBody.max_completion_tokens = maxCompletionTokens
  }

  const upstreamResponse = await fetchWithTimeout(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(upstreamBody),
  })

  const responseText = await upstreamResponse.text()
  const upstreamJson = parseJson(responseText)

  if (!upstreamResponse.ok) {
    throw new Error(upstreamJson?.error?.message || upstreamJson?.error || responseText || 'Chat stream request failed')
  }

  return extractServerSentText(responseText)
}

async function fetchWithTimeout(url, options, timeoutMs = upstreamTimeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

function normalizeProxyError(error, fallback) {
  if (error?.name === 'AbortError' || /aborted|abort/i.test(String(error?.message || ''))) {
    return `Upstream chat request timed out after ${Math.round(upstreamTimeoutMs / 1000)}s`
  }
  return error?.message || fallback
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

function normalizeTemperature(value) {
  const number = Number(value ?? 0.7)
  if (!Number.isFinite(number)) return 0.7
  return Math.min(2, Math.max(0, number))
}

function normalizeMaxCompletionTokens(value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return null
  return Math.min(4000, Math.max(128, Math.round(number)))
}

function normalizeResponseFormat(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  if (value.type === 'json_object') return { type: 'json_object' }
  return null
}

function normalizeRole(role) {
  if (role === 'assistant') return 'assistant'
  if (role === 'system') return 'system'
  return 'user'
}

function normalizeContentParts(content) {
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (part?.type === 'input_image' && part?.image_url) {
        return { type: 'input_image', image_url: part.image_url }
      }
      return {
        type: 'input_text',
        text: String(part?.text || part?.content || ''),
      }
    })
  }
  return [{ type: 'input_text', text: String(content || '') }]
}

function extractResponsesContent(json) {
  if (!json) return ''
  if (typeof json.output_text === 'string') return json.output_text
  if (!Array.isArray(json.output)) return ''

  return json.output
    .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
    .map((part) => part?.text || part?.value || part?.content || '')
    .map((part) => (typeof part === 'object' ? part?.text || part?.value || '' : part))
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
    } else if (typeof event?.delta === 'string') {
      deltas.push(event.delta)
    }
    const chatDelta = event?.choices?.[0]?.delta?.content
    if (typeof chatDelta === 'string') {
      deltas.push(chatDelta)
    }
    const chatMessage = event?.choices?.[0]?.message?.content
    if (typeof chatMessage === 'string') {
      deltas.push(chatMessage)
    }
    const textDelta = event?.delta
    if (typeof textDelta === 'string') {
      deltas.push(textDelta)
    }
    if (event?.type === 'response.output_text.done' && typeof event.text === 'string') {
      doneText = event.text
    } else if (typeof event?.text === 'string') {
      doneText = event.text
    }
  }

  return doneText || deltas.join('')
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}
