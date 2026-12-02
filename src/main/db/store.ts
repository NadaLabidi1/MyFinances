/**
 * Owns the open database, its location, and backups. Restoring swaps the live connection,
 * so the rest of the main process always goes through `db()`.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { basename, join, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { format } from 'date-fns'
import type { BackupInfo } from '@shared/types'
import { Database } from './database'
import { LATEST_SCHEMA_VERSION, migrate, pendingMigrations } from './migrations'
import { getSettings, updateSettings } from '../services/settings'
import { AppError, invalid } from '../errors'

export interface StorePaths {
  dataDir: string
  backupDir: string
  dbFile: string
}

let current: Database | null = null
let paths: StorePaths | null = null

export function db(): Database {
  if (!current) throw new AppError('INTERNAL', 'The database is not open.')
  return current
}

export function storePaths(): StorePaths {
  if (!paths) throw new AppError('INTERNAL', 'Storage is not initialised.')
  return paths
}

/** Opens (creating if needed) and migrates the database. Takes a backup before migrating existing data. */
export function openStore(root: string): Database {
  const dataDir = join(root, 'data')
  const backupDir = join(root, 'backups')
  mkdirSync(dataDir, { recursive: true })
  mkdirSync(backupDir, { recursive: true })
  paths = { dataDir, backupDir, dbFile: join(dataDir, 'myfinance.db') }
  const existed = existsSync(paths.dbFile)
  const database = new Database(paths.dbFile)
  try {
    if (existed && pendingMigrations(database).length > 0) {
      const hasTables = (database.value<number>(`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'accounts'`) ?? 0) > 0
      if (hasTables) writeBackup(database, 'pre-migration')
    }
    migrate(database)
  } catch (error) {
    database.close()
    throw error
  }
  current = database
  return database
}

export function closeStore(): void {
  current?.close()
  current = null
}

// ─── Backups ───────────────────────────────────────────────────────────────

const REASONS = ['manual', 'auto', 'pre-migration', 'pre-restore'] as const
type Reason = (typeof REASONS)[number]

function writeBackup(database: Database, reason: Reason): BackupInfo {
  const { backupDir } = storePaths()
  const stamp = format(new Date(), 'yyyyMMdd-HHmmss')
  let file = join(backupDir, `myfinance-${stamp}-${reason}.db`)
  for (let i = 2; existsSync(file); i++) file = join(backupDir, `myfinance-${stamp}-${reason}-${i}.db`)
  database.backupTo(file)
  return info(file)
}

function info(file: string): BackupInfo {
  const st = statSync(file)
  const name = basename(file)
  const reason = REASONS.find((r) => name.includes(`-${r}`)) ?? 'unknown'
  return { file, name, size: st.size, createdAt: st.mtime.toISOString(), reason }
}

export function createBackup(reason: Reason = 'manual'): BackupInfo {
  const backup = writeBackup(db(), reason)
  pruneBackups()
  return backup
}

export function listBackups(): BackupInfo[] {
  const { backupDir } = storePaths()
  if (!existsSync(backupDir)) return []
  return readdirSync(backupDir)
    .filter((f) => f.endsWith('.db'))
    .map((f) => info(join(backupDir, f)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** Keeps the newest N automatic backups. Manual and safety backups are never pruned automatically. */
export function pruneBackups(): void {
  const retention = getSettings(db()).backupRetention
  const autos = listBackups().filter((b) => b.reason === 'auto')
  for (const b of autos.slice(retention)) rmSync(b.file, { force: true })
}

/** Runs the daily automatic backup if it is due. */
export function autoBackupIfDue(now = new Date()): BackupInfo | null {
  const settings = getSettings(db())
  if (!settings.autoBackup) return null
  const last = settings.lastAutoBackupAt ? new Date(settings.lastAutoBackupAt) : null
  if (last && now.getTime() - last.getTime() < 20 * 60 * 60 * 1000) return null
  if ((db().value<number>('SELECT COUNT(*) FROM transactions') ?? 0) === 0 && (db().value<number>('SELECT COUNT(*) FROM accounts') ?? 0) === 0) {
    return null // nothing worth backing up yet
  }
  const backup = createBackup('auto')
  updateSettings(db(), { lastAutoBackupAt: now.toISOString() })
  return backup
}

export function deleteBackup(file: string): void {
  rmSync(assertInBackupDir(file), { force: true })
}

export function assertInBackupDir(file: string): string {
  const full = resolve(file)
  const dir = resolve(storePaths().backupDir) + sep
  if (!full.startsWith(dir) || !full.endsWith('.db')) throw invalid('Backups can only be managed inside the MyFinance backup folder.')
  return full
}

/** Checks that a file is a MyFinance database this version can open. */
export function inspectBackup(file: string): { version: number } {
  let probe: DatabaseSync | null = null
  try {
    probe = new DatabaseSync(file, { readOnly: true })
    const integrity = probe.prepare('PRAGMA integrity_check').get() as { integrity_check: string } | undefined
    if (integrity?.integrity_check !== 'ok') throw invalid('The backup file is damaged.')
    const hasTable = probe.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'`).get() as { n: number }
    if (hasTable.n === 0) throw invalid('This file is not a MyFinance database.')
    const { v } = probe.prepare('SELECT IFNULL(MAX(version), 0) AS v FROM schema_migrations').get() as { v: number }
    if (v > LATEST_SCHEMA_VERSION) throw invalid('This backup was made by a newer version of MyFinance.')
    const required = ['accounts', 'transactions', 'categories']
    for (const t of required) {
      const r = probe.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(t) as { n: number }
      if (r.n === 0) throw invalid('This file is not a complete MyFinance database.')
    }
    return { version: v }
  } catch (error) {
    if (error instanceof AppError) throw error
    throw invalid('This file could not be read as a MyFinance database.')
  } finally {
    probe?.close()
  }
}

/**
 * Replaces the live database with a backup. The current data is backed up first, and if the
 * restored file cannot be opened the previous database is put back.
 */
export function restoreBackup(file: string): { safetyBackup: BackupInfo } {
  inspectBackup(file)
  const p = storePaths()
  const safetyBackup = createBackup('pre-restore')
  closeStore()
  for (const suffix of ['-wal', '-shm']) rmSync(p.dbFile + suffix, { force: true })
  copyFileSync(file, p.dbFile)
  try {
    const database = new Database(p.dbFile)
    migrate(database)
    current = database
  } catch (error) {
    copyFileSync(safetyBackup.file, p.dbFile)
    current = new Database(p.dbFile)
    throw error instanceof AppError ? error : invalid('The backup could not be restored. Your previous data was kept.')
  }
  return { safetyBackup }
}
