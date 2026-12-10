import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2, Eye, Ban, ShoppingBag } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import { formatCurrency, formatDate, formatDateTime, formatNumber, getCompatibleUnits, getLocalDateTimestamp, getTodayInputDate } from '@/lib/formatters'
import { generateIdempotencyKey } from '@/lib/utils'
import type { Purchase, UnitType } from '@/types/database'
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

interface DraftPurchaseLine {
  product_id: string
  quantity: number
  unit: UnitType
  unit_cost: number
}

export function PurchasesPage() {
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const [supplierFilter, setSupplierFilter] = useState('all')
  const [createOpen, setCreateOpen] = useState(false)
  const [detailPurchase, setDetailPurchase] = useState<Purchase | null>(null)
  const [cancelTarget, setCancelTarget] = useState<Purchase | null>(null)
  const [cancelReason, setCancelReason] = useState('')

  // Form state
  const [supplierId, setSupplierId] = useState('')
  const [purchaseDate, setPurchaseDate] = useState(getTodayInputDate())
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<DraftPurchaseLine[]>([])
  const [idempotencyKey, setIdempotencyKey] = useState('')

  const purchasesQuery = useQuery({
    queryKey: ['purchases', supplierFilter],
    queryFn: () => api.getPurchases({ supplierId: supplierFilter }),
  })
  const suppliersQuery = useQuery({ queryKey: ['suppliers'], queryFn: api.getSuppliers })
  const productsQuery = useQuery({ queryKey: ['products'], queryFn: api.getProducts })

  const activeProducts = useMemo(() => (productsQuery.data ?? []).filter((p) => p.is_active), [productsQuery.data])
  const activeSuppliers = useMemo(() => (suppliersQuery.data ?? []).filter((s) => s.is_active), [suppliersQuery.data])

  const openNewPurchase = () => {
    const firstProduct = activeProducts[0]
    setSupplierId(activeSuppliers[0]?.id ?? '')
    setPurchaseDate(getTodayInputDate())
    setInvoiceNumber('')
    setNotes('')
    setIdempotencyKey(generateIdempotencyKey('cmp'))
    setLines(
      firstProduct
        ? [{ product_id: firstProduct.id, quantity: 1, unit: firstProduct.unit, unit_cost: firstProduct.unit_cost }]
        : [],
    )
    setCreateOpen(true)
  }

  const addLine = () => {
    const firstProduct = activeProducts[0]
    if (!firstProduct) {
      toast.error('Debe registrar al menos un producto activo primero.')
      return
    }
    setLines((prev) => [
      ...prev,
      { product_id: firstProduct.id, quantity: 1, unit: firstProduct.unit, unit_cost: firstProduct.unit_cost },
    ])
  }

  const updateLineProduct = (index: number, productId: string) => {
    const prod = activeProducts.find((p) => p.id === productId)
    if (!prod) return
    setLines((prev) =>
      prev.map((l, idx) =>
        idx === index ? { ...l, product_id: prod.id, unit: prod.unit, unit_cost: prod.unit_cost } : l,
      ),
    )
  }

  const totalPurchase = useMemo(
    () => lines.reduce((acc, l) => acc + Number(l.quantity || 0) * Number(l.unit_cost || 0), 0),
    [lines],
  )

  const registerMutation = useMutation({
    mutationFn: () => {
      if (!supplierId) throw new Error('Seleccione un proveedor')
      if (lines.length === 0) throw new Error('Agregue al menos un producto a la compra')
      for (const l of lines) {
        if (!l.product_id || l.quantity <= 0 || l.unit_cost < 0) {
          throw new Error('Verifique que todas las líneas tengan cantidad mayor a 0 y costo válido')
        }
      }
      return api.registerPurchase({
        supplier_id: supplierId,
        purchase_date: getLocalDateTimestamp(purchaseDate),
        invoice_number: invoiceNumber,
        notes,
        idempotency_key: idempotencyKey,
        items: lines,
      })
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['purchases'] })
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-metrics'] })
      queryClient.invalidateQueries({ queryKey: ['recent-movements'] })
      toast.success(`Compra ${res.purchase_number} registrada (${formatCurrency(res.total)})`)
      setCreateOpen(false)
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const cancelMutation = useMutation({
    mutationFn: () => {
      if (!cancelTarget) throw new Error('Compra no seleccionada')
      return api.cancelPurchase(cancelTarget.id, cancelReason)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchases'] })
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-metrics'] })
      queryClient.invalidateQueries({ queryKey: ['recent-movements'] })
      toast.success('Compra anulada y movimientos compensatorios generados')
      setCancelTarget(null)
      setCancelReason('')
    },
    onError: (err: Error) => toast.error(err.message),
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compras e Ingresos"
        description="Registro transaccional de mercadería con actualización automática de stock y costo promedio ponderado"
        actions={
          can('create_purchases') && (
            <Button onClick={openNewPurchase}>
              <Plus className="h-4 w-4" />
              Registrar compra
            </Button>
          )
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full sm:w-72">
            <Select value={supplierFilter} onValueChange={setSupplierFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Filtrar por proveedor" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los proveedores</SelectItem>
                {(suppliersQuery.data ?? []).map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="text-xs text-slate-500">
            Total listado:{' '}
            <strong className="text-slate-800">
              {formatCurrency(
                (purchasesQuery.data ?? [])
                  .filter((p) => p.status === 'confirmed')
                  .reduce((acc, p) => acc + Number(p.total), 0),
              )}
            </strong>
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nro. Compra</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Proveedor</TableHead>
                <TableHead>Factura</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Registrado por</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(purchasesQuery.data ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-slate-500">
                    No hay compras registradas todavía.
                  </TableCell>
                </TableRow>
              ) : (
                (purchasesQuery.data ?? []).map((pur) => (
                  <TableRow key={pur.id}>
                    <TableCell className="font-mono text-xs font-semibold text-slate-900">
                      {pur.purchase_number}
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">{formatDate(pur.purchase_date)}</TableCell>
                    <TableCell className="font-medium text-slate-900">{pur.supplier?.name ?? '-'}</TableCell>
                    <TableCell className="text-xs text-slate-500">{pur.invoice_number || '-'}</TableCell>
                    <TableCell className="text-right font-semibold">{formatCurrency(pur.total)}</TableCell>
                    <TableCell>
                      <Badge variant={pur.status === 'confirmed' ? 'success' : 'destructive'}>
                        {pur.status === 'confirmed' ? 'Confirmada' : 'Anulada'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-slate-600">{pur.creator?.full_name ?? '-'}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" title="Ver detalle" onClick={() => setDetailPurchase(pur)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        {pur.status === 'confirmed' && can('cancel_purchases') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Anular compra"
                            onClick={() => setCancelTarget(pur)}
                          >
                            <Ban className="h-4 w-4 text-red-600" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Modal Registrar Compra */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-primary" />
              Registrar nueva compra de mercadería
            </DialogTitle>
            <DialogDescription>
              Al confirmar se actualiza el stock en unidades base, se registra en Kardex y se recalcula el costo promedio.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Proveedor *</Label>
                <Select value={supplierId} onValueChange={setSupplierId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccione proveedor" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeSuppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Fecha de compra *</Label>
                <Input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label>Nro. Factura / Comprobante</Label>
                <Input placeholder="Opcional" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Productos comprados</Label>
                <Button type="button" variant="outline" size="sm" onClick={addLine}>
                  <Plus className="h-4 w-4" />
                  Agregar producto
                </Button>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                {lines.map((line, idx) => {
                  const selectedProd = activeProducts.find((p) => p.id === line.product_id)
                  const compatibleUnits = selectedProd ? getCompatibleUnits(selectedProd.base_unit) : []
                  const lineSubtotal = Number(line.quantity || 0) * Number(line.unit_cost || 0)

                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 items-end gap-2 rounded-md border border-slate-200 bg-white p-3 sm:grid-cols-12"
                    >
                      <div className="space-y-1 sm:col-span-4">
                        <Label className="text-xs">Producto</Label>
                        <Select value={line.product_id} onValueChange={(v) => updateLineProduct(idx, v)}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {activeProducts.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name} ({p.sku})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-xs">Cantidad</Label>
                        <Input
                          type="number"
                          step="0.001"
                          min="0.001"
                          value={line.quantity}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, quantity: Number(e.target.value) } : l)),
                            )
                          }
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-xs">Unidad</Label>
                        <Select
                          value={line.unit}
                          onValueChange={(v) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, unit: v as UnitType } : l)),
                            )
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {compatibleUnits.map((u) => (
                              <SelectItem key={u.value} value={u.value}>
                                {u.shortLabel}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-xs">Costo unit. (Bs)</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.unit_cost}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, unit_cost: Number(e.target.value) } : l)),
                            )
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 sm:col-span-2">
                        <div className="text-right">
                          <span className="block text-[11px] text-slate-500">Subtotal</span>
                          <span className="text-sm font-semibold text-slate-900">{formatCurrency(lineSubtotal)}</span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={lines.length === 1}
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Observaciones</Label>
                <Textarea
                  placeholder="Notas de entrega, estado de mercadería o condiciones..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
              <div className="flex flex-col justify-center rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-right">
                <span className="text-xs font-medium uppercase text-emerald-800">Total de la compra</span>
                <span className="mt-1 text-2xl font-bold text-[#14532d]">{formatCurrency(totalPurchase)}</span>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => registerMutation.mutate()} disabled={registerMutation.isPending}>
              {registerMutation.isPending ? 'Procesando transacción...' : 'Confirmar compra e ingresar stock'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Detalle de Compra */}
      <Dialog open={Boolean(detailPurchase)} onOpenChange={(o) => !o && setDetailPurchase(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Detalle de compra {detailPurchase?.purchase_number}</DialogTitle>
            <DialogDescription>
              Proveedor: {detailPurchase?.supplier?.name} | Fecha: {formatDateTime(detailPurchase?.purchase_date)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {detailPurchase?.status === 'cancelled' && (
              <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <strong>Compra anulada:</strong> {detailPurchase.cancellation_reason} (
                {formatDateTime(detailPurchase.cancelled_at)})
              </div>
            )}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                  <TableHead className="text-right">Costo unit.</TableHead>
                  <TableHead className="text-right">Subtotal</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(detailPurchase?.items ?? []).map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.product?.name ?? '-'}</TableCell>
                    <TableCell className="text-right">
                      {formatNumber(item.quantity, 3)} {item.unit}
                    </TableCell>
                    <TableCell className="text-right">{formatCurrency(item.unit_cost)}</TableCell>
                    <TableCell className="text-right font-semibold">{formatCurrency(item.subtotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex justify-end border-t pt-3 text-base font-bold text-slate-900">
              Total: {formatCurrency(detailPurchase?.total)}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Anular Compra */}
      <Dialog open={Boolean(cancelTarget)} onOpenChange={(o) => !o && setCancelTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Anular compra {cancelTarget?.purchase_number}</DialogTitle>
            <DialogDescription>
              Esta acción generará movimientos compensatorios de salida y mantendrá el historial original.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Motivo de anulación *</Label>
            <Textarea
              placeholder="Ej. Error en cantidades facturadas o devolución total al proveedor..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              Cerrar
            </Button>
            <Button variant="destructive" onClick={() => cancelMutation.mutate()} disabled={cancelMutation.isPending}>
              {cancelMutation.isPending ? 'Anulando...' : 'Confirmar anulación'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
