/**
 * Thin wrapper around node:sqlite's DatabaseSync:
 *  - statement cache,
 *  - parameter sanitising (booleans → 0/1, undefined → null),
 *  - nested transactions via SAVEPOINTs,
 *  - consistent online backups with VACUUM INTO.
 */
import { DatabaseSync, type StatementSync } from 'node:sqlite'

type Param = string | number | bigint | null | Uint8Array
export type Params = object | unknown[]
export type Row = Record<string, unknown>

function sanitize(value: unknown): Param {
  if (value === undefined || value === null) return null
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'number' || typeof value === 'string' || typeof value === 'bigint') return value
  if (value instanceof Uint8Array) return value
  throw new TypeError(`Unsupported SQL parameter type: ${typeof value}`)
}

export class Database {
  readonly raw: DatabaseSync
  private readonly cache = new Map<string, StatementSync>()
  private readonly names = new Map<string, Set<string>>()
  private depth = 0
  private closed = false

  constructor(readonly file: string) {
    this.raw = new DatabaseSync(file)
    this.raw.exec('PRAGMA foreign_keys = ON')
    this.raw.exec('PRAGMA busy_timeout = 5000')
    if (file !== ':memory:') {
      this.raw.exec('PRAGMA journal_mode = WAL')
      this.raw.exec('PRAGMA synchronous = NORMAL')
    }
  }

  private statement(sql: string): StatementSync {
    let stmt = this.cache.get(sql)
    if (!stmt) {
      stmt = this.raw.prepare(sql)
      this.cache.set(sql, stmt)
    }
    return stmt
  }

  /** Named parameters used by a statement; objects may carry extra keys, which are ignored. */
  private paramNames(sql: string): Set<string> {
    let set = this.names.get(sql)
    if (!set) {
      set = new Set([...sql.matchAll(/[@$]([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]))
      this.names.set(sql, set)
    }
    return set
  }

  private bind(sql: string, params?: Params): Param[] | [Record<string, Param>] {
    if (params === undefined) return []
    if (Array.isArray(params)) return params.map(sanitize)
    const out: Record<string, Param> = {}
    for (const name of this.paramNames(sql)) out[name] = sanitize((params as Record<string, unknown>)[name])
    return [out]
  }

  all<T = Row>(sql: string, params?: Params): T[] {
    return this.statement(sql).all(...(this.bind(sql, params) as Param[])) as T[]
  }

  get<T = Row>(sql: string, params?: Params): T | undefined {
    return this.statement(sql).get(...(this.bind(sql, params) as Param[])) as T | undefined
  }

  run(sql: string, params?: Params): { changes: number; lastInsertRowid: number } {
    const r = this.statement(sql).run(...(this.bind(sql, params) as Param[]))
    return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) }
  }

  /** Single scalar value of the first column of the first row. */
  value<T = number>(sql: string, params?: Params): T | undefined {
    const row = this.get<Row>(sql, params)
    if (!row) return undefined
    const first = Object.values(row)[0]
    return first as T
  }

  exec(sql: string): void {
    this.raw.exec(sql)
  }

  /**
   * Run `fn` atomically. Nested calls use savepoints so a service can call another
   * service without breaking atomicity. Any thrown error rolls the whole unit back.
   */
  transaction<T>(fn: () => T): T {
    const savepoint = `sp_${this.depth}`
    if (this.depth === 0) this.raw.exec('BEGIN IMMEDIATE')
    else this.raw.exec(`SAVEPOINT ${savepoint}`)
    this.depth++
    try {
      const result = fn()
      this.depth--
      if (this.depth === 0) this.raw.exec('COMMIT')
      else this.raw.exec(`RELEASE ${savepoint}`)
      return result
    } catch (error) {
      this.depth--
      if (this.depth === 0) this.raw.exec('ROLLBACK')
      else this.raw.exec(`ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`)
      throw error
    }
  }

  /** Writes a consistent copy of the live database to `target` (must not exist). */
  backupTo(target: string): void {
    this.raw.exec('PRAGMA wal_checkpoint(PASSIVE)')
    this.statement('VACUUM INTO ?').run(target)
  }

  sqliteVersion(): string {
    return String(this.value<string>('SELECT sqlite_version()'))
  }

  close(): void {
    if (this.closed) return
    this.cache.clear()
    try {
      this.raw.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } catch {
      // ignore: in-memory databases and read-only files
    }
    this.raw.close()
    this.closed = true
  }

  get isOpen(): boolean {
    return !this.closed
  }
}
