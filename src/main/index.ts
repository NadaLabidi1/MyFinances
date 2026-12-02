/**
 * Application lifecycle: single instance, database startup, IPC, window, menu-less chrome.
 */
import { app, BrowserWindow, dialog, ipcMain, Menu, session } from 'electron'
import { autoBackupIfDue, closeStore, db, openStore, pruneBackups } from './db/store'
import { runAutoPost } from './services/recurring'
import { CHANNELS, router, type Channel } from './ipc/router'
import { execute, type Procedure } from './ipc/procedure'
import { createMainWindow, isTrustedUrl } from './window'
import type { z } from 'zod'

app.setAppUserModelId('tn.myfinance.desktop')
app.setName('MyFinance')

if (!app.requestSingleInstanceLock()) {
  app.quit()
}

let mainWindow: BrowserWindow | null = null

function registerIpc(): void {
  const allowed = new Set<string>(CHANNELS)
  ipcMain.handle('myfinance:invoke', async (event, channel: unknown, input: unknown) => {
    if (!isTrustedUrl(event.senderFrame?.url)) {
      return { ok: false, error: { code: 'FORBIDDEN', message: 'Request rejected.' } }
    }
    if (typeof channel !== 'string' || !allowed.has(channel)) {
      return { ok: false, error: { code: 'FORBIDDEN', message: 'Unknown operation.' } }
    }
    const proc = router[channel as Channel] as unknown as Procedure<z.ZodType, unknown>
    return execute(proc, input, { window: BrowserWindow.fromWebContents(event.sender) })
  })
}

function hardenSession(): void {
  // The app needs no camera, microphone, notifications, geolocation…
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
  // Nothing should leave the machine: block every request that is not app content.
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url
    const local =
      url.startsWith('file://') ||
      url.startsWith('data:') ||
      url.startsWith('devtools://') ||
      (process.env.ELECTRON_RENDERER_URL && (url.startsWith(process.env.ELECTRON_RENDERER_URL) || url.startsWith('ws://localhost')))
    callback({ cancel: !local })
  })
}

function startDatabase(): boolean {
  try {
    openStore(app.getPath('userData'))
  } catch (error) {
    dialog.showErrorBox(
      'MyFinance could not open its database',
      `${error instanceof Error ? error.message : String(error)}\n\nYour data has not been modified. Backups are in ${app.getPath('userData')}\\backups.`
    )
    return false
  }
  try {
    autoBackupIfDue()
    pruneBackups()
  } catch (error) {
    console.error('[backup] automatic backup failed', error)
  }
  try {
    runAutoPost(db())
  } catch (error) {
    console.error('[recurring] auto-post failed', error)
  }
  return true
}

app.on('second-instance', () => {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.focus()
})

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  hardenSession()
  if (!startDatabase()) {
    app.quit()
    return
  }
  registerIpc()
  mainWindow = createMainWindow()
  mainWindow.on('closed', () => (mainWindow = null))

  // Keep auto-posting and backups current for sessions that stay open across midnight.
  const timer = setInterval(() => {
    try {
      runAutoPost(db())
      autoBackupIfDue()
    } catch (error) {
      console.error('[scheduler]', error)
    }
  }, 60 * 60 * 1000)
  app.on('before-quit', () => clearInterval(timer))
})

app.on('window-all-closed', () => {
  app.quit()
})

app.on('will-quit', () => {
  closeStore()
})
