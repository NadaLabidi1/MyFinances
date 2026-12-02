import type { Database } from '../db/database'
import type { AppSettings } from '@shared/types'
import type { z } from 'zod'
import type { settingsPatch } from '@shared/schemas'

export const DEFAULT_SETTINGS: AppSettings = {
  defaultCurrency: 'TND',
  dateFormat: 'dd/MM/yyyy',
  numberFormat: 'fr',
  theme: 'system',
  accentColor: '#1f6b4f',
  weekStartsOn: 1,
  defaultAccountId: null,
  defaultExpenseCategoryId: null,
  defaultIncomeCategoryId: null,
  autoBackup: true,
  backupRetention: 14,
  lastAutoBackupAt: null,
  onboarded: false
}

export function getSettings(db: Database): AppSettings {
  const rows = db.all<{ key: string; value: string }>('SELECT key, value FROM app_settings')
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS }
  for (const row of rows) {
    if (!(row.key in DEFAULT_SETTINGS)) continue
    try {
      out[row.key] = JSON.parse(row.value)
    } catch {
      // A corrupt value falls back to the default rather than breaking the app.
    }
  }
  return out as unknown as AppSettings
}

export function updateSettings(db: Database, patch: z.infer<typeof settingsPatch> | Partial<AppSettings>): AppSettings {
  db.transaction(() => {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || !(key in DEFAULT_SETTINGS)) continue
      db.run(
        `INSERT INTO app_settings (key, value, updated_at) VALUES (@key, @value, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        { key, value: JSON.stringify(value) }
      )
    }
  })
  return getSettings(db)
}
