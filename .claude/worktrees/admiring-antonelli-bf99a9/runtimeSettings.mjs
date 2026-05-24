import { existsSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const defaultSettings = {
  image: {
    apiUrl: 'https://dm-fox.rjj.cc/codex/v1/images/generations',
    editApiUrl: 'https://dm-fox.rjj.cc/codex/v1/images/edits',
    model: 'gpt-image-2',
    apiKey: '',
  },
  chat: {
    baseUrl: 'https://code.newcli.com/codex/v1',
    model: 'gpt-5.5',
    apiKey: '',
  },
}

loadRuntimeEnv()

export function getRuntimeSettings() {
  return mergeSettings(mergeSettings(defaultSettings, envRuntimeSettings()), readSettingsFile())
}

export function getPublicRuntimeSettings() {
  const settings = getRuntimeSettings()
  const managed = isManagedRuntimeSettings()
  return {
    image: {
      apiUrl: settings.image.apiUrl,
      editApiUrl: settings.image.editApiUrl,
      model: settings.image.model,
      hasApiKey: Boolean(settings.image.apiKey || process.env.IMAGE_API_KEY || process.env.OPENAI_API_KEY),
      apiKeyPreview: managed ? '' : maskSecret(settings.image.apiKey || process.env.IMAGE_API_KEY || process.env.OPENAI_API_KEY),
    },
    chat: {
      baseUrl: settings.chat.baseUrl,
      model: settings.chat.model,
      hasApiKey: Boolean(settings.chat.apiKey || process.env.CHAT_API_KEY || process.env.CODEX_API_KEY),
      apiKeyPreview: managed ? '' : maskSecret(settings.chat.apiKey || process.env.CHAT_API_KEY || process.env.CODEX_API_KEY),
    },
    managed,
  }
}

export async function saveRuntimeSettings(input) {
  const current = getRuntimeSettings()
  const saved = readSettingsFile()
  const imageApiKey = clean(input?.image?.apiKey)
  const chatApiKey = clean(input?.chat?.apiKey)
  const next = mergeSettings(saved, {
    image: {
      apiUrl: cleanUrl(input?.image?.apiUrl, current.image.apiUrl),
      editApiUrl: cleanUrl(input?.image?.editApiUrl, current.image.editApiUrl),
      model: clean(input?.image?.model) || current.image.model,
      ...(imageApiKey ? { apiKey: imageApiKey } : {}),
    },
    chat: {
      baseUrl: cleanUrl(input?.chat?.baseUrl, current.chat.baseUrl),
      model: clean(input?.chat?.model) || current.chat.model,
      ...(chatApiKey ? { apiKey: chatApiKey } : {}),
    },
  })
  const file = settingsFilePath()
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return getPublicRuntimeSettings()
}

export function settingsFilePath() {
  if (process.env.TAPFLOW_SETTINGS_FILE) return process.env.TAPFLOW_SETTINGS_FILE
  if (process.env.TAPFLOW_DATA_DIR) return join(process.env.TAPFLOW_DATA_DIR, 'settings.json')
  return join(process.cwd(), '.tapflow-settings.json')
}

function readSettingsFile() {
  const file = settingsFilePath()
  if (!existsSync(file)) return {}
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
}

function mergeSettings(base, override) {
  return {
    image: {
      ...base.image,
      ...compactSettingsSection(override?.image),
    },
    chat: {
      ...base.chat,
      ...compactSettingsSection(override?.chat),
    },
  }
}

function compactSettingsSection(section) {
  const compact = {}
  for (const [key, value] of Object.entries(section || {})) {
    if (typeof value !== 'string') {
      if (value !== undefined && value !== null) compact[key] = value
      continue
    }
    const cleaned = clean(value)
    if (cleaned) compact[key] = cleaned
  }
  return compact
}

function envRuntimeSettings() {
  return {
    image: {
      apiUrl: process.env.IMAGE_API_URL || '',
      editApiUrl: process.env.IMAGE_EDIT_API_URL || '',
      model: process.env.IMAGE_MODEL || '',
      apiKey: process.env.IMAGE_API_KEY || process.env.OPENAI_API_KEY || '',
    },
    chat: {
      baseUrl: process.env.CHAT_API_BASE_URL || '',
      model: process.env.CHAT_MODEL || '',
      apiKey: process.env.CHAT_API_KEY || process.env.CODEX_API_KEY || '',
    },
  }
}

function clean(value) {
  return String(value || '').trim()
}

function cleanUrl(value, fallback) {
  const url = clean(value)
  if (!url) return fallback

  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') {
      throw new Error('Only HTTPS API endpoints are allowed')
    }
    parsed.hash = ''
    return parsed.toString().replace(/\/$/, '')
  } catch (error) {
    throw new Error(`Invalid API endpoint: ${error.message}`)
  }
}

function maskSecret(secret) {
  const value = clean(secret)
  if (!value) return ''
  if (value.length <= 10) return `${value.slice(0, 2)}****${value.slice(-2)}`
  return `${value.slice(0, 6)}****${value.slice(-4)}`
}

function isManagedRuntimeSettings() {
  return process.env.TAPFLOW_SHARED_BUILD === '1' || process.env.TAPFLOW_MANAGED_SETTINGS === '1'
}

function loadRuntimeEnv() {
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
