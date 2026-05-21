import { join } from 'node:path'
import { app, BrowserWindow, crashReporter, nativeTheme } from 'electron'
import { is } from '@electron-toolkit/utils'
import { logger } from './app/logger'
import { loadNativeDualPodsModule } from './app/nativeLoader'
import { registerIpc } from './ipc/registerIpc'
import { AudioEngineService } from './services/audio/AudioEngineService'
import { BluetoothService } from './services/bluetooth/BluetoothService'
import { EnvironmentValidator } from './services/EnvironmentValidator'
import { EventBus } from './services/telemetry/EventBus'

function createWindow(): BrowserWindow {
  nativeTheme.themeSource = 'dark'

  const mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1120,
    minHeight: 720,
    title: 'DualPods',
    backgroundColor: '#0d1117',
    show: false,
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow.show())

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return mainWindow
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()

crashReporter.start({
  submitURL: '',
  uploadToServer: false,
  compress: true
})

app.whenReady().then(async () => {
  logger.info('DualPods starting', { version: app.getVersion(), platform: process.platform })

  const native = loadNativeDualPodsModule()
  const environment = new EnvironmentValidator(native)
  const bluetooth = new BluetoothService(native.module)
  const audio = new AudioEngineService(native.module)
  const events = new EventBus()

  registerIpc({ audio, bluetooth, environment, events })
  createWindow()

  const checks = await environment.validate()
  logger.info('Environment validation completed', checks)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('second-instance', () => {
  const [window] = BrowserWindow.getAllWindows()
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.focus()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

process.on('uncaughtException', (error) => logger.error('Uncaught exception', error))
process.on('unhandledRejection', (reason) => logger.error('Unhandled rejection', reason))
