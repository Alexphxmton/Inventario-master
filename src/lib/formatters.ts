import { formatInTimeZone, fromZonedTime } from 'date-fns-tz'
import { es } from 'date-fns/locale'
import type { BaseUnit, UnitType } from '@/types/database'

export const DEFAULT_TIMEZONE = import.meta.env.VITE_DEFAULT_TIMEZONE || 'America/La_Paz'
export const DEFAULT_CURRENCY = import.meta.env.VITE_DEFAULT_CURRENCY || 'Bs'

/** Convierte fechas de filtros calendario a límites UTC según la zona del negocio. */
export function getTimestampRangeForDates(startDate?: string, endDate?: string, tz = DEFAULT_TIMEZONE) {
  const start = startDate ? fromZonedTime(`${startDate}T00:00:00`, tz).toISOString() : undefined
  let endExclusive: string | undefined
  if (endDate) {
    const nextDay = new Date(`${endDate}T00:00:00.000Z`)
    nextDay.setUTCDate(nextDay.getUTCDate() + 1)
    const nextDate = nextDay.toISOString().slice(0, 10)
    endExclusive = fromZonedTime(`${nextDate}T00:00:00`, tz).toISOString()
  }
  return { start, endExclusive }
}

export function getLocalDateTimestamp(date: string, time = '12:00:00', tz = DEFAULT_TIMEZONE): string {
  return fromZonedTime(`${date}T${time}`, tz).toISOString()
}

export const UNIT_OPTIONS: { value: UnitType; label: string; shortLabel: string; baseUnit: BaseUnit; factor: number }[] = [
  { value: 'unidad', label: 'Unidades', shortLabel: 'und', baseUnit: 'unidad', factor: 1 },
  { value: 'kg', label: 'Kilogramos (kg)', shortLabel: 'kg', baseUnit: 'g', factor: 1000 },
  { value: 'g', label: 'Gramos (g)', shortLabel: 'g', baseUnit: 'g', factor: 1 },
  { value: 'l', label: 'Litros (l)', shortLabel: 'l', baseUnit: 'ml', factor: 1000 },
  { value: 'ml', label: 'Mililitros (ml)', shortLabel: 'ml', baseUnit: 'ml', factor: 1 },
  { value: 'paquete', label: 'Paquetes', shortLabel: 'paq', baseUnit: 'paquete', factor: 1 },
]

export function formatCurrency(amount: number | null | undefined, currency = DEFAULT_CURRENCY): string {
  const safe = Number(amount ?? 0)
  return `${currency} ${safe.toLocaleString('es-BO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function formatNumber(value: number | null | undefined, maxDecimals = 2): string {
  const safe = Number(value ?? 0)
  return safe.toLocaleString('es-BO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  })
}

export function formatDate(dateInput: string | Date | null | undefined, tz = DEFAULT_TIMEZONE): string {
  if (!dateInput) return '-'
  // PostgreSQL DATE no representa una hora ni una zona. Al construir Date con
  // "YYYY-MM-DD", JavaScript lo interpreta como medianoche UTC y en La Paz
  // termina mostrando el día anterior. Mantener intacta la fecha calendario.
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    const [, year, month, day] = dateInput.match(/^(\d{4})-(\d{2})-(\d{2})$/)!
    return `${day}/${month}/${year}`
  }
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput
  if (Number.isNaN(date.getTime())) return '-'
  return formatInTimeZone(date, tz, 'dd/MM/yyyy', { locale: es })
}

export function formatDateTime(dateInput: string | Date | null | undefined, tz = DEFAULT_TIMEZONE): string {
  if (!dateInput) return '-'
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput
  if (Number.isNaN(date.getTime())) return '-'
  return formatInTimeZone(date, tz, 'dd/MM/yyyy HH:mm', { locale: es })
}

export function getUnitMeta(unit: UnitType) {
  return UNIT_OPTIONS.find((u) => u.value === unit) ?? UNIT_OPTIONS[0]
}

export function getCompatibleUnits(baseUnit: BaseUnit): { value: UnitType; label: string; shortLabel: string; factor: number }[] {
  return UNIT_OPTIONS.filter((u) => u.baseUnit === baseUnit)
}

export function convertToBaseUnit(quantity: number, fromUnit: UnitType, targetBaseUnit: BaseUnit): number {
  const meta = getUnitMeta(fromUnit)
  if (meta.baseUnit !== targetBaseUnit) {
    throw new Error(`Unidad incompatible: no se puede convertir ${fromUnit} a base ${targetBaseUnit}`)
  }
  return Number((quantity * meta.factor).toFixed(4))
}

export function convertFromBaseUnit(quantityBase: number, displayUnit: UnitType): number {
  const meta = getUnitMeta(displayUnit)
  return Number((quantityBase / meta.factor).toFixed(4))
}

export function formatStock(quantityBase: number, displayUnit: UnitType): string {
  const displayQty = convertFromBaseUnit(quantityBase, displayUnit)
  const meta = getUnitMeta(displayUnit)
  return `${formatNumber(displayQty, 3)} ${meta.shortLabel}`
}

export function getTodayInputDate(tz = DEFAULT_TIMEZONE): string {
  return formatInTimeZone(new Date(), tz, 'yyyy-MM-dd')
}
