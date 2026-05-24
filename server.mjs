import { createServer } from 'node:http'
import { createReadStream, existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, isAbsolute, join, normalize, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleChatCompletion } from './chatProxy.mjs'
import { handleDesignTrends } from './designTrendProxy.mjs'
import { handleAssetUpload, handleImageGeneration, handleOpenAssetFolder } from './imageProxy.mjs'
import { handleReversePrompt } from './reversePromptProxy.mjs'
import { handleProductDesignDNA, handleReferenceAnalysis } from './designDnaProxy.mjs'
import { handleSettings } from './settingsProxy.mjs'
import { handleWorkspaceBackups, handleWorkspaceSnapshot } from './workspaceStore.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const publicDir = join(root, 'public')
const distDir = join(root, 'dist')
const writablePublicDir = process.env.TAPFLOW_DATA_DIR ? join(process.env.TAPFLOW_DATA_DIR, 'public') : ''
const generatedDir = process.env.TAPFLOW_DATA_DIR ? join(process.env.TAPFLOW_DATA_DIR, 'generated') : join(publicDir, 'generated')
const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])

export function startServer({ port = Number(process.env.PORT || 8787), host = '127.0.0.1' } = {}) {
  const server = createServer(async (req, res) => {
    // CORS — allows browser to call backend directly without Vite proxy
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }

    try {
    if (
      req.url?.startsWith('/api/images/generations') ||
      req.url?.startsWith('/api/images/edits') ||
      req.url?.startsWith('/api/images/route')
    ) {
      await handleImageGeneration(req, res)
      return
    }
    if (req.url?.startsWith('/api/images/reverse-prompt')) {
      await handleReversePrompt(req, res)
      return
    }
    if (req.url?.startsWith('/api/design/product-dna')) {
      await handleProductDesignDNA(req, res)
      return
    }
    if (req.url?.startsWith('/api/design/analyze-references')) {
      await handleReferenceAnalysis(req, res)
      return
    }
    if (req.url?.startsWith('/api/assets/upload')) {
      await handleAssetUpload(req, res)
      return
    }
    if (req.url?.startsWith('/api/assets/open-folder')) {
      await handleOpenAssetFolder(req, res)
      return
    }
    if (req.url?.startsWith('/api/chat/completions')) {
      await handleChatCompletion(req, res)
      return
    }
    if (req.url?.startsWith('/api/design/trends')) {
      await handleDesignTrends(req, res)
      return
    }
    if (req.url?.startsWith('/api/settings')) {
      await handleSettings(req, res)
      return
    }
    if (req.url?.startsWith('/api/workspace/snapshot')) {
      await handleWorkspaceSnapshot(req, res)
      return
    }
    if (req.url?.startsWith('/api/workspace/backups')) {
      await handleWorkspaceBackups(req, res)
      return
    }

    if (await serveStatic(req, res, generatedDir, { urlPrefix: '/generated' })) return
    if (await serveStatic(req, res, distDir)) return
    if (writablePublicDir && (await serveStatic(req, res, writablePublicDir))) return
    if (await serveStatic(req, res, publicDir)) return
    if (await serveStatic(req, res, distDir, { fallbackToIndex: true })) return

    res.statusCode = 404
    res.end('Not found')
    } catch (err) {
      console.error('Unhandled request error:', err)
      if (!res.headersSent) {
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'Internal server error' }))
      }
    }
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      server.off('error', reject)
      const address = server.address()
      const actualPort = typeof address === 'object' && address ? address.port : port
      console.log(`Image proxy listening on http://${host}:${actualPort}`)
      resolve({ server, port: actualPort, host })
    })
  })
}

if (isDirectRun) {
  startServer().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}

async function serveStatic(req, res, baseDir, { fallbackToIndex = false, urlPrefix = '' } = {}) {
  if (!existsSync(baseDir) || req.method !== 'GET') return false

  const requestPath = new URL(req.url || '/', `http://${req.headers.host}`).pathname
  if (urlPrefix && requestPath !== urlPrefix && !requestPath.startsWith(`${urlPrefix}/`)) return false
  const staticPath = urlPrefix ? requestPath.slice(urlPrefix.length) || '/' : requestPath
  const normalizedBaseDir = resolve(baseDir)
  const resolvedPath = resolve(join(normalizedBaseDir, staticPath === '/' ? 'index.html' : staticPath))

  if (!isPathInside(normalizedBaseDir, resolvedPath)) return false

  try {
    const info = await stat(resolvedPath)
    if (!info.isFile()) return false
    res.setHeader('Content-Type', contentTypeFor(resolvedPath))
    createReadStream(resolvedPath).pipe(res)
    return true
  } catch {
    if (fallbackToIndex && staticPath !== '/' && existsSync(join(normalizedBaseDir, 'index.html'))) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      createReadStream(join(normalizedBaseDir, 'index.html')).pipe(res)
      return true
    }
    return false
  }
}

function isPathInside(baseDir, targetPath) {
  const relativePath = relative(baseDir, targetPath)
  return relativePath === '' || (!relativePath.startsWith('..') && !isAbsolute(relativePath))
}

function contentTypeFor(filePath) {
  const types = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.gif': 'image/gif',
  }
  return types[extname(filePath).toLowerCase()] || 'application/octet-stream'
}
