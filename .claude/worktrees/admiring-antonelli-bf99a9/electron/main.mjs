import { app, BrowserWindow, Menu, shell } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
let mainWindow = null
let serverHandle = null
const preferredAppPort = Number(process.env.TAPFLOW_PORT || 47873)
const envFilePath = app.isPackaged ? join(process.resourcesPath, '.env') : join(__dirname, '../.env')

loadEnvFile(envFilePath)

const appDisplayName = process.env.TAPFLOW_SHARED_BUILD === '1' ? 'TapFlow Canvas Shared' : 'TapFlow Canvas'
app.setName(appDisplayName)

const singleInstanceLock = app.requestSingleInstanceLock()

if (!singleInstanceLock) {
  app.quit()
}

app.on('second-instance', () => {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.focus()
})

async function createWindow() {
  const userDataDir = app.getPath('userData')
  process.env.TAPFLOW_DATA_DIR = userDataDir
  process.env.TAPFLOW_ENV_FILE = envFilePath

  const { startServer } = await import('../server.mjs')
  serverHandle = await startDesktopServer(startServer)

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    title: appDisplayName,
    backgroundColor: '#0f1014',
    icon: join(__dirname, '../public/favicon.svg'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  Menu.setApplicationMenu(null)

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const appUrl = `http://${serverHandle.host}:${serverHandle.port}`
    if (!url.startsWith(appUrl)) {
      event.preventDefault()
      shell.openExternal(url)
    }
  })

  await mainWindow.loadURL(`http://${serverHandle.host}:${serverHandle.port}/?source=desktop`)
}

if (singleInstanceLock) {
  app.whenReady().then(createWindow)
}

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  serverHandle?.server?.close()
})

async function startDesktopServer(startServer) {
  try {
    return await startServer({ port: preferredAppPort, host: '127.0.0.1' })
  } catch (error) {
    if (error?.code !== 'EADDRINUSE') throw error
    return startServer({ port: 0, host: '127.0.0.1' })
  }
}

function loadEnvFile(envFile) {
  if (!existsSync(envFile)) return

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
