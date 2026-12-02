/**
 * Money arithmetic. All amounts are integers in the currency's minor unit
 * (TND: millimes, 1/1000; EUR and USD: cents, 1/100). Floating point is never
 * used for stored values; conversion uses BigInt with half-away-from-zero rounding.
 */

export const CURRENCIES = ['TND', 'EUR', 'USD'] as const
export type Currency = (typeof CURRENCIES)[number]

/** Ledger base currency. Every income/expense row stores its value in TND. */
export const BASE_CURRENCY: Currency = 'TND'

export const CURRENCY_META: Record<Currency, { decimals: number; name: string; symbol: string }> = {
  TND: { decimals: 3, name: 'Tunisian Dinar', symbol: 'DT' },
  EUR: { decimals: 2, name: 'Euro', symbol: '€' },
  USD: { decimals: 2, name: 'US Dollar', symbol: '$' }
}

/** Exchange rates are stored as integers scaled by 10^6 ("micros"). */
export const RATE_SCALE = 1_000_000
const RATE_DECIMALS = 6

export function isCurrency(value: unknown): value is Currency {
  return typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value)
}

export function decimalsOf(currency: Currency): number {
  return CURRENCY_META[currency].decimals
}

const DECIMAL_RE = /^([+-])?(\d+)(?:[.,](\d*))?$/

/**
 * Parse a user-entered decimal string into an integer with `decimals` fractional digits.
 * Accepts "1234.5", "1 234,500", "-12". Returns null when the input is not a number
 * or has more fractional digits than allowed.
 */
export function parseDecimal(input: string, decimals: number): number | null {
  const cleaned = input.trim().replace(/[\s  ']/g, '')
  if (cleaned === '') return null
  // Accept a single thousands separator style: if both , and . are present the last one is the decimal mark.
  let normalized = cleaned
  const lastComma = cleaned.lastIndexOf(',')
  const lastDot = cleaned.lastIndexOf('.')
  if (lastComma !== -1 && lastDot !== -1) {
    const decimalMark = lastComma > lastDot ? ',' : '.'
    const groupMark = decimalMark === ',' ? '.' : ','
    normalized = cleaned.split(groupMark).join('')
  }
  const match = DECIMAL_RE.exec(normalized)
  if (!match) return null
  const [, sign, intPart, fracPart = ''] = match
  if (fracPart.length > decimals) return null
  const digits = intPart + fracPart.padEnd(decimals, '0')
  const value = Number(digits)
  if (!Number.isSafeInteger(value)) return null
  return sign === '-' ? -value : value
}

export function toMinor(input: string, currency: Currency): number | null {
  return parseDecimal(input, decimalsOf(currency))
}

/** Plain machine-readable decimal string, e.g. 1234500 TND → "1234.500". */
export function minorToDecimalString(minor: number, currency: Currency): string {
  return integerToDecimalString(minor, decimalsOf(currency))
}

function integerToDecimalString(value: number, decimals: number): string {
  const negative = value < 0
  const abs = Math.abs(value).toString().padStart(decimals + 1, '0')
  const intPart = decimals > 0 ? abs.slice(0, -decimals) : abs
  const frac = decimals > 0 ? abs.slice(-decimals) : ''
  return `${negative ? '-' : ''}${intPart}${frac ? `.${frac}` : ''}`
}

/** Value of minor units as a JS number in major units. Only for charts, never for stored maths. */
export function minorToMajor(minor: number, currency: Currency): number {
  return minor / 10 ** decimalsOf(currency)
}

export function parseRate(input: string): number | null {
  const value = parseDecimal(input, RATE_DECIMALS)
  if (value === null || value <= 0) return null
  return value
}

export function formatRate(micros: number): string {
  // Trim trailing zeros but keep at least 2 decimals.
  const s = integerToDecimalString(micros, RATE_DECIMALS)
  const [i, f = ''] = s.split('.')
  const trimmed = f.replace(/0+$/, '')
  return `${i}.${trimmed.padEnd(2, '0')}`
}

function divRoundHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n
  const n = numerator < 0n ? -numerator : numerator
  const d = denominator < 0n ? -denominator : denominator
  const q = n / d
  const r = n % d
  const rounded = r * 2n >= d ? q + 1n : q
  return negative ? -rounded : rounded
}

/**
 * Convert an amount between currencies.
 * `rateMicros` is the number of `to` units per one `from` unit, scaled by 10^6.
 */
export function convertMinor(amountMinor: number, from: Currency, to: Currency, rateMicros: number): number {
  if (from === to) return amountMinor
  const shift = decimalsOf(to) - decimalsOf(from)
  let numerator = BigInt(amountMinor) * BigInt(rateMicros)
  let denominator = BigInt(RATE_SCALE)
  if (shift > 0) numerator *= 10n ** BigInt(shift)
  else if (shift < 0) denominator *= 10n ** BigInt(-shift)
  return Number(divRoundHalfAwayFromZero(numerator, denominator))
}

/** Amount in TND for a value in `currency`; `rateMicros` is TND per unit (ignored for TND). */
export function toBase(amountMinor: number, currency: Currency, rateMicros: number | null): number {
  if (currency === BASE_CURRENCY) return amountMinor
  if (rateMicros === null || rateMicros <= 0) throw new Error(`An exchange rate is required to convert ${currency} to ${BASE_CURRENCY}`)
  return convertMinor(amountMinor, currency, BASE_CURRENCY, rateMicros)
}

/** Effective rate implied by two amounts (e.g. a cross-currency transfer), in micros. */
export function impliedRate(fromMinor: number, from: Currency, toMinor: number, to: Currency): number {
  if (fromMinor === 0) return 0
  const shift = decimalsOf(from) - decimalsOf(to)
  let numerator = BigInt(toMinor) * BigInt(RATE_SCALE)
  let denominator = BigInt(fromMinor)
  if (shift > 0) numerator *= 10n ** BigInt(shift)
  else if (shift < 0) denominator *= 10n ** BigInt(-shift)
  return Number(divRoundHalfAwayFromZero(numerator, denominator))
}

// ─── Formatting ────────────────────────────────────────────────────────────

export type NumberFormat = 'en' | 'fr' | 'de' | 'ch'

export const NUMBER_FORMATS: Record<NumberFormat, { group: string; decimal: string; label: string }> = {
  en: { group: ',', decimal: '.', label: '1,234.567' },
  fr: { group: ' ', decimal: ',', label: '1 234,567' },
  de: { group: '.', decimal: ',', label: '1.234,567' },
  ch: { group: '’', decimal: '.', label: '1’234.567' }
}

export interface FormatMoneyOptions {
  numberFormat?: NumberFormat
  /** Show the currency code. Default true. */
  code?: boolean
  /** 'auto' shows "−" for negatives, 'always' also shows "+" for positives, 'never' hides the sign. */
  sign?: 'auto' | 'always' | 'never'
  /** Hide the minor part when it is zero (used in compact KPIs and axis labels). */
  trimZeroDecimals?: boolean
}

function groupDigits(digits: string, group: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, group)
}

export function formatAmount(minor: number, currency: Currency, options: FormatMoneyOptions = {}): string {
  const { numberFormat = 'en', sign = 'auto', trimZeroDecimals = false } = options
  const fmt = NUMBER_FORMATS[numberFormat]
  const decimals = decimalsOf(currency)
  const plain = integerToDecimalString(Math.abs(minor), decimals)
  const [intPart, fracPart = ''] = plain.split('.')
  let body = groupDigits(intPart, fmt.group)
  if (fracPart && !(trimZeroDecimals && /^0+$/.test(fracPart))) body += fmt.decimal + fracPart
  let prefix = ''
  if (sign !== 'never') {
    if (minor < 0) prefix = '−'
    else if (sign === 'always' && minor > 0) prefix = '+'
  }
  return prefix + body
}

export function formatMoney(minor: number, currency: Currency, options: FormatMoneyOptions = {}): string {
  const amount = formatAmount(minor, currency, options)
  return options.code === false ? amount : `${amount} ${currency}`
}

/** Short labels for chart axes: 12.3k, 1.2M. Uses major units. */
export function formatCompact(major: number, numberFormat: NumberFormat = 'en'): string {
  const abs = Math.abs(major)
  const fmt = NUMBER_FORMATS[numberFormat]
  const sign = major < 0 ? '−' : ''
  const fixed = (n: number, d: number) => n.toFixed(d).replace(/\.0+$/, '').replace('.', fmt.decimal)
  if (abs >= 1_000_000) return `${sign}${fixed(abs / 1_000_000, 1)}M`
  if (abs >= 10_000) return `${sign}${fixed(abs / 1000, 0)}k`
  if (abs >= 1000) return `${sign}${fixed(abs / 1000, 1)}k`
  return `${sign}${fixed(abs, 0)}`
}
