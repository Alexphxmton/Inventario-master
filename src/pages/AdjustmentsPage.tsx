import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/services/api'
import { formatDateTime, formatNumber, formatStock, getCompatibleUnits, getLocalDateTimestamp, getTodayInputDate } from '@/lib/formatters'
import { generateIdempotencyKey } from '@/lib/utils'
import type { AdjustmentType, UnitType } from '@/types/database'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const ADJUSTMENT_LABELS: Record<AdjustmentType, { label: string; variant: 'destructive' | 'warning' | 'success' }> = {
  waste: { label: 'Merma / desperdicio', variant: 'destructive' },
  adjustment_out: { label: 'Ajuste negativo (conteo)', variant: 'warning' },
  adjustment_in: { label: 'Ajuste positivo (conteo)', variant: 'success' },
  return: { label: 'Devolución', variant: 'success' },
}

export function AdjustmentsPage() {
  const queryClient = useQueryClient()
  const [modalOpen, setModalOpen] = useState(false)

  const [productId, setProductId] = useState('')
  const [adjustmentType, setAdjustmentType] = useState<AdjustmentType>('waste')
  const [quantity, setQuantity] = useState(1)
  const [unit, setUnit] = useState<UnitType>('unidad')
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [adjustmentDate, setAdjustmentDate] = useState(getTodayInputDate())
  const [idempotencyKey, setIdempotencyKey] = useState('')

  const productsQuery = useQuery({ queryKey: ['products'], queryFn: api.getProducts })
  const adjustmentsQuery = useQuery({ queryKey: ['adjustments'], queryFn: api.getAdjustments })

  const activeProducts = useMemo(() => (productsQuery.data ?? []).filter((p) => p.is_active), [productsQuery.data])
  const selectedProduct = activeProducts.find((p) => p.id === productId)
  const compatibleUnits = selectedProduct ? getCompatibleUnits(selectedProduct.base_unit) : []

  const openModal = () => {
    const first = activeProducts[0]
    setProductId(first?.id ?? '')
    setAdjustmentType('waste')
    setQuantity(1)
    setUnit(first?.unit ?? 'unidad')
    setReason('')
    setNotes('')
    setAdjustmentDate(getTodayInputDate())
    setIdempotencyKey(generateIdempotencyKey('aju'))
    setModalOpen(true)
  }

  const registerMutation = useMutation({
    mutationFn: () => {
      if (!productId) throw new Error('Seleccione un producto')
      if (quantity <= 0) throw new Error('La cantidad debe ser mayor a cero')
      if (reason.trim().length < 3) throw new Error('Ingrese el motivo del ajuste o merma')
      return api.registerAdjustment({
        product_id: productId,
        adjustment_type: adjustmentType,
        quantity,
        unit,
        reason: reason.trim(),
        notes: notes.trim() || undefined,
        adjustment_date: getLocalDateTimestamp(adjustmentDate),
        idempotency_key: idempotencyKey,
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adjustments'] })
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['movements'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-metrics'] })
      toast.success('Ajuste / merma registrado y stock actualizado')
      setModalOpen(false)
    },
    onError: (err: Error) => toast.error(err.message),
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ajustes, Mermas y Desperdicios"
        description="Registro de productos dañados, vencidos, desperdiciados o diferencias por conteo físico"
        actions={
          <Button onClick={openModal}>
            <Plus className="h-4 w-4" />
            Registrar ajuste o merma
          </Button>
        }
      />

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nro. Ajuste</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Producto</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead>Motivo</TableHead>
                <TableHead>Responsable</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(adjustmentsQuery.data ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-slate-500">
                    No existen ajustes o mermas registrados.
                  </TableCell>
                </TableRow>
              ) : (
                (adjustmentsQuery.data ?? []).map((adj) => {
                  const meta = ADJUSTMENT_LABELS[adj.adjustment_type]
                  const isOut = adj.adjustment_type === 'waste' || adj.adjustment_type === 'adjustment_out'
                  return (
                    <TableRow key={adj.id}>
                      <TableCell className="font-mono text-xs font-semibold">{adj.adjustment_number}</TableCell>
                      <TableCell className="text-xs text-slate-500">{formatDateTime(adj.adjustment_date)}</TableCell>
                      <TableCell className="font-medium text-slate-900">{adj.product?.name ?? '-'}</TableCell>
                      <TableCell>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </TableCell>
                      <TableCell className={`text-right font-semibold ${isOut ? 'text-red-600' : 'text-emerald-700'}`}>
                        {isOut ? '-' : '+'}
                        {formatNumber(adj.quantity, 3)} {adj.unit}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm text-slate-800">{adj.reason}</div>
                        {adj.notes && <div className="text-xs text-slate-500">{adj.notes}</div>}
                      </TableCell>
                      <TableCell className="text-slate-600">{adj.creator?.full_name ?? '-'}</TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warning" />
              Registrar ajuste, merma o desperdicio
            </DialogTitle>
            <DialogDescription>
              Estos movimientos se diferencian del consumo normal por ventas y actualizan el stock automáticamente.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Tipo de registro *</Label>
              <Select value={adjustmentType} onValueChange={(v) => setAdjustmentType(v as AdjustmentType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="waste">Merma o desperdicio (dañado, vencido, preparación)</SelectItem>
                  <SelectItem value="adjustment_out">Ajuste negativo (faltante en conteo físico)</SelectItem>
                  <SelectItem value="adjustment_in">Ajuste positivo (sobrante en conteo físico)</SelectItem>
                  <SelectItem value="return">Devolución / reingreso</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Producto *</Label>
              <Select
                value={productId}
                onValueChange={(v) => {
                  setProductId(v)
                  const p = activeProducts.find((item) => item.id === v)
                  if (p) setUnit(p.unit)
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleccione producto" />
                </SelectTrigger>
                <SelectContent>
                  {activeProducts.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} (Stock: {formatStock(p.current_stock_base, p.unit)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Cantidad *</Label>
                <Input
                  type="number"
                  step="0.001"
                  min="0.001"
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Unidad *</Label>
                <Select value={unit} onValueChange={(v) => setUnit(v as UnitType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {compatibleUnits.map((u) => (
                      <SelectItem key={u.value} value={u.value}>
                        {u.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Fecha *</Label>
                <Input type="date" value={adjustmentDate} onChange={(e) => setAdjustmentDate(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Motivo *</Label>
              <Input
                placeholder="Ej. Carne vencida, pan dañado, diferencia en conteo físico..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Observaciones adicionales</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => registerMutation.mutate()} disabled={registerMutation.isPending}>
              {registerMutation.isPending ? 'Registrando...' : 'Confirmar registro'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
