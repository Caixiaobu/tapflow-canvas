import { getPublicRuntimeSettings, saveRuntimeSettings, settingsFilePath } from './runtimeSettings.mjs'

const maxBodyBytes = 512 * 1024

export async function handleSettings(req, res) {
  try {
    if (req.method === 'GET') {
      sendJson(res, 200, { settings: getPublicRuntimeSettings(), storagePath: settingsFilePath() })
      return
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req)
      const settings = await saveRuntimeSettings(body)
      sendJson(res, 200, { settings, storagePath: settingsFilePath() })
      return
    }

    sendJson(res, 405, { error: 'Method not allowed' })
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Settings failed' })
  }
}

async function readJsonBody(req) {
  let size = 0
  const chunks = []

  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBodyBytes) {
      throw new Error('Settings payload is too large')
    }
    chunks.push(chunk)
  }

  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}
