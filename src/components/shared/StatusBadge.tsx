import { Badge } from '@/components/ui/badge'
import type { MovementType } from '@/types/database'

export function StockStatusBadge({ currentBase, minBase }: { currentBase: number; minBase: number }) {
  if (currentBase <= 0) {
    return <Badge variant="destructive">Agotado</Badge>
  }
  if (currentBase <= minBase) {
    return <Badge variant="warning">Stock bajo</Badge>
  }
  return <Badge variant="success">Disponible</Badge>
}

const MOVEMENT_META: Record<MovementType, { label: string; variant: 'success' | 'destructive' | 'warning' | 'secondary' }> = {
  purchase_in: { label: 'Entrada por compra', variant: 'success' },
  sale_out: { label: 'Salida por venta', variant: 'secondary' },
  adjustment_in: { label: 'Ajuste positivo', variant: 'success' },
  adjustment_out: { label: 'Ajuste negativo', variant: 'warning' },
  waste_out: { label: 'Merma / desperdicio', variant: 'destructive' },
  return_in: { label: 'Devolución', variant: 'success' },
  purchase_cancel_out: { label: 'Anulación de compra', variant: 'destructive' },
  sale_cancel_in: { label: 'Anulación de venta', variant: 'warning' },
}

export function MovementTypeBadge({ type }: { type: MovementType }) {
  const meta = MOVEMENT_META[type] ?? { label: type, variant: 'secondary' as const }
  return <Badge variant={meta.variant}>{meta.label}</Badge>
}

export function getMovementTypeLabel(type: MovementType): string {
  return MOVEMENT_META[type]?.label ?? type
}
