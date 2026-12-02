export {}

declare global {
  interface Window {
    myfinance: {
      invoke(channel: string, input?: unknown): Promise<unknown>
      platform: string
    }
  }
}
