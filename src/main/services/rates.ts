/**
 * Manual exchange rates (TND per unit of foreign currency). Rates are only ever entered by
 * the user; nothing here fetches or estimates a rate.
 */
import type { Database } from '../db/database'
import type { Currency } from '@shared/money'
import { BASE_CURRENCY, convertMinor } from '@shared/money'
import type { ExchangeRate } from '@shared/types'
import { notFound } from '../errors'

interface RateRow {
  id: number
  currency: Currency
  rate: number
  effective_date: string
  created_at: string
}

const map = (r: RateRow): ExchangeRate => ({
  id: r.id,
  currency: r.currency,
  rate: r.rate,
  effectiveDate: r.effective_date,
  createdAt: r.created_at
})

export function listRates(db: Database): ExchangeRate[] {
  return db.all<RateRow>('SELECT * FROM exchange_rates ORDER BY effective_date DESC, currency').map(map)
}

/** Upsert a rate for a currency and date. */
export function saveRate(db: Database, input: { currency: Currency; rate: number; effectiveDate: string }): ExchangeRate {
  db.run(
    `INSERT INTO exchange_rates (currency, rate, effective_date) VALUES (@currency, @rate, @effectiveDate)
     ON CONFLICT(currency, effective_date) DO UPDATE SET rate = excluded.rate`,
    input
  )
  const row = db.get<RateRow>('SELECT * FROM exchange_rates WHERE currency = ? AND effective_date = ?', [input.currency, input.effectiveDate])
  return map(row!)
}

export function deleteRate(db: Database, id: number): void {
  if (db.run('DELETE FROM exchange_rates WHERE id = ?', [id]).changes === 0) throw notFound('Exchange rate')
}

/** Latest rate effective on or before `date`; for TND always 1. Null when none is configured. */
export function rateOn(db: Database, currency: Currency, date: string): number | null {
  if (currency === BASE_CURRENCY) return 1_000_000
  const row = db.get<{ rate: number }>(
    'SELECT rate FROM exchange_rates WHERE currency = ? AND effective_date <= ? ORDER BY effective_date DESC LIMIT 1',
    [currency, date]
  )
  return row?.rate ?? null
}

/**
 * Converter that values amounts in TND as of `date` with a per-call cache.
 * Returns null when a currency has no rate on or before that date.
 */
export function makeValuer(db: Database, date: string) {
  const cache = new Map<Currency, number | null>()
  const missing = new Set<Currency>()
  const value = (amount: number, currency: Currency): number | null => {
    if (currency === BASE_CURRENCY) return amount
    if (!cache.has(currency)) cache.set(currency, rateOn(db, currency, date))
    const rate = cache.get(currency)!
    if (rate === null) {
      missing.add(currency)
      return null
    }
    return convertMinor(amount, currency, BASE_CURRENCY, rate)
  }
  return { value, missing }
}
