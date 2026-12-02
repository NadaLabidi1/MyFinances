/**
 * The only bridge between the page and the main process. It exposes a single `invoke`
 * function; channel names are validated again in the main process against the router.
 */
import { contextBridge, ipcRenderer } from 'electron'

const CHANNEL_RE = /^[a-z]+:[a-zA-Z]+$/

const api = {
  invoke(channel: string, input?: unknown): Promise<unknown> {
    if (typeof channel !== 'string' || !CHANNEL_RE.test(channel)) return Promise.reject(new Error('Invalid channel'))
    return ipcRenderer.invoke('myfinance:invoke', channel, input)
  },
  platform: process.platform
}

contextBridge.exposeInMainWorld('myfinance', api)

export type PreloadApi = typeof api
