import { BrowserWindow, app, nativeTheme, screen, shell } from 'electron'
import { join } from 'node:path'

const TITLE_BAR = {
  light: { color: '#ffffff', symbolColor: '#3d4a43' },
  dark: { color: '#151b18', symbolColor: '#bfcac4' }
}
export const TITLE_BAR_HEIGHT = 56

export function applyTitleBarTheme(win: BrowserWindow, dark: boolean): void {
  if (process.platform === 'darwin') return
  const t = dark ? TITLE_BAR.dark : TITLE_BAR.light
  win.setTitleBarOverlay({ color: t.color, symbolColor: t.symbolColor, height: TITLE_BAR_HEIGHT })
  win.setBackgroundColor(dark ? '#0e1311' : '#f5f7f5')
}

/** URL the renderer is served from; IPC is only accepted from frames at this origin. */
export function rendererOrigin(): string {
  return process.env.ELECTRON_RENDERER_URL ? new URL(process.env.ELECTRON_RENDERER_URL).origin : 'file://'
}

export function isTrustedUrl(url: string | undefined): boolean {
  if (!url) return false
  const origin = rendererOrigin()
  if (origin === 'file://') {
    const expected = 'file:///' + join(__dirname, '../renderer/index.html').replace(/\\/g, '/').replace(/^\/+/, '')
    return decodeURIComponent(url.split('#')[0].split('?')[0]).toLowerCase() === decodeURIComponent(expected).toLowerCase()
  }
  return url.startsWith(origin + '/')
}

export function createMainWindow(): BrowserWindow {
  const { workAreaSize } = screen.getPrimaryDisplay()
  const dark = nativeTheme.shouldUseDarkColors
  const win = new BrowserWindow({
    width: Math.min(1440, Math.round(workAreaSize.width * 0.88)),
    height: Math.min(920, Math.round(workAreaSize.height * 0.9)),
    minWidth: 1080,
    minHeight: 680,
    show: false,
    title: 'MyFinance',
    backgroundColor: dark ? '#0e1311' : '#f5f7f5',
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...(dark ? TITLE_BAR.dark : TITLE_BAR.light), height: TITLE_BAR_HEIGHT },
    icon: app.isPackaged ? undefined : join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      devTools: !app.isPackaged
    }
  })

  win.once('ready-to-show', () => win.show())

  // The app never opens other windows or navigates away; external links go to the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedUrl(url)) event.preventDefault()
  })
  win.webContents.on('will-attach-webview', (event) => event.preventDefault())

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
  return win
}
