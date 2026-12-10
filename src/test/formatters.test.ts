import { describe, expect, it } from 'vitest'
import {
  convertFromBaseUnit,
  convertToBaseUnit,
  formatCurrency,
  formatDate,
  formatStock,
  getLocalDateTimestamp,
  getTimestampRangeForDates,
  getCompatibleUnits,
} from '@/lib/formatters'

describe('Formatters y conversiones de unidades', () => {
  it('formatea moneda en Bolivianos (Bs)', () => {
    const formatted = formatCurrency(1250.5)
    expect(formatted).toContain('Bs')
    expect(formatted).toContain('1')
    expect(formatted).toContain('250')
  })

  it('formatea fechas en DD/MM/YYYY usando America/La_Paz', () => {
    // 2026-05-15T02:00:00Z es 14/05/2026 22:00 en America/La_Paz (UTC-4)
    expect(formatDate('2026-05-15T02:00:00Z')).toBe('14/05/2026')
    expect(formatDate('2026-05-15T14:00:00Z')).toBe('15/05/2026')
  })

  it('mantiene el día calendario y filtra timestamps por el día local de Bolivia', () => {
    const range = getTimestampRangeForDates('2026-12-09', '2026-12-09')
    expect(range.start).toBe('2026-12-09T04:00:00.000Z')
    expect(range.endExclusive).toBe('2026-12-10T04:00:00.000Z')
    expect(formatDate('2026-12-09')).toBe('09/12/2026')
    expect(getLocalDateTimestamp('2026-12-09')).toBe('2026-12-09T16:00:00.000Z')
  })

  it('convierte unidades compatibles con exactitud', () => {
    expect(convertToBaseUnit(2.5, 'kg', 'g')).toBe(2500)
    expect(convertToBaseUnit(250, 'g', 'g')).toBe(250)
    expect(convertToBaseUnit(1.5, 'l', 'ml')).toBe(1500)
    expect(convertToBaseUnit(3, 'unidad', 'unidad')).toBe(3)
    expect(convertToBaseUnit(4, 'paquete', 'paquete')).toBe(4)

    expect(convertFromBaseUnit(2500, 'kg')).toBe(2.5)
    expect(convertFromBaseUnit(750, 'l')).toBe(0.75)
  })

  it('rechaza conversiones entre unidades incompatibles', () => {
    expect(() => convertToBaseUnit(1, 'kg', 'ml')).toThrow(/incompatible/i)
    expect(() => convertToBaseUnit(1, 'l', 'unidad')).toThrow(/incompatible/i)
    expect(() => convertToBaseUnit(1, 'paquete', 'g')).toThrow(/incompatible/i)
  })

  it('retorna solo unidades compatibles para la base del producto', () => {
    expect(getCompatibleUnits('g').map((u) => u.value)).toEqual(['kg', 'g'])
    expect(getCompatibleUnits('ml').map((u) => u.value)).toEqual(['l', 'ml'])
    expect(getCompatibleUnits('unidad').map((u) => u.value)).toEqual(['unidad'])
  })

  it('formatea el stock legible desde unidad base', () => {
    expect(formatStock(3500, 'kg')).toBe('3,5 kg')
    expect(formatStock(12, 'unidad')).toBe('12 und')
  })
})
