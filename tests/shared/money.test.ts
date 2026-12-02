import { describe, expect, it } from 'vitest'
import { convertMinor, formatAmount, formatMoney, impliedRate, parseDecimal, parseRate, toBase, toMinor, minorToDecimalString } from '@shared/money'

describe('parsing amounts', () => {
  it('parses TND with three decimals exactly', () => {
    expect(toMinor('12.5', 'TND')).toBe(12500)
    expect(toMinor('0.001', 'TND')).toBe(1)
    expect(toMinor('1 234,567', 'TND')).toBe(1234567)
    expect(toMinor('1,234.567', 'TND')).toBe(1234567)
    expect(toMinor('1.234,567', 'TND')).toBe(1234567)
  })
  it('parses EUR and USD with two decimals', () => {
    expect(toMinor('19.99', 'EUR')).toBe(1999)
    expect(toMinor('19,9', 'USD')).toBe(1990)
  })
  it('rejects too many decimals and garbage', () => {
    expect(toMinor('1.999', 'EUR')).toBeNull()
    expect(toMinor('abc', 'TND')).toBeNull()
    expect(toMinor('', 'TND')).toBeNull()
    expect(toMinor('1.2.3', 'TND')).toBeNull()
  })
  it('never goes through floating point', () => {
    // 0.1 + 0.2 style errors would give 300000000000000004 etc.
    expect(parseDecimal('0.3', 3)).toBe(300)
    expect(toMinor('1234567890.123', 'TND')).toBe(1234567890123)
  })
  it('round-trips through the decimal string', () => {
    expect(minorToDecimalString(1234567, 'TND')).toBe('1234.567')
    expect(minorToDecimalString(-5, 'EUR')).toBe('-0.05')
  })
})

describe('conversion', () => {
  it('converts EUR to TND with a 6-decimal rate', () => {
    // 100.00 EUR at 3.381500 TND/EUR = 338.150 TND
    expect(convertMinor(10000, 'EUR', 'TND', 3_381_500)).toBe(338150)
    expect(toBase(10000, 'EUR', 3_381_500)).toBe(338150)
  })
  it('rounds half away from zero', () => {
    // 0.01 EUR * 3.3335 = 0.033335 TND -> 0.033
    expect(convertMinor(1, 'EUR', 'TND', 3_333_500)).toBe(33)
    // 0.01 USD * 3.1505 = 0.031505 -> 0.032 (half rounds up)
    expect(convertMinor(1, 'USD', 'TND', 3_150_500)).toBe(32)
    expect(convertMinor(-1, 'USD', 'TND', 3_150_500)).toBe(-32)
  })
  it('converts TND to EUR (fewer decimals)', () => {
    // 338.150 TND at 0.295727 EUR/TND = 100.000... EUR -> 100.00
    expect(convertMinor(338150, 'TND', 'EUR', 295_727)).toBe(10000)
  })
  it('requires a rate for foreign currencies', () => {
    expect(() => toBase(100, 'EUR', null)).toThrow()
    expect(toBase(100, 'TND', null)).toBe(100)
  })
  it('derives the implied rate of a cross-currency transfer', () => {
    // 1000.000 TND -> 295.73 EUR => 0.29573 EUR per TND
    expect(impliedRate(1000000, 'TND', 29573, 'EUR')).toBe(295730)
  })
  it('parses rates', () => {
    expect(parseRate('3.3815')).toBe(3_381_500)
    expect(parseRate('0')).toBeNull()
  })
})

describe('formatting', () => {
  it('formats TND with three decimals and the code', () => {
    expect(formatMoney(1234500, 'TND')).toBe('1,234.500 TND')
    expect(formatMoney(-1234500, 'TND', { numberFormat: 'fr' })).toBe('−1 234,500 TND')
  })
  it('formats signs and trims zero decimals when asked', () => {
    expect(formatAmount(500, 'EUR', { sign: 'always' })).toBe('+5.00')
    expect(formatAmount(500000, 'TND', { trimZeroDecimals: true })).toBe('500')
    expect(formatAmount(0, 'TND')).toBe('0.000')
  })
})
