import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Minus, Trash2, ShoppingCart, Eye, Ban, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import { convertToBaseUnit, formatCurrency, formatDateTime, formatNumber, formatStock } from '@/lib/formatters'
import { generateIdempotencyKey } from '@/lib/utils'
import type { MenuItem, Product, Sale } from '@/types/database'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

interface CartItem {
  menuItem: MenuItem
  quantity: number
  unit_price: number
}

export function SalesPage() {
  const { can } = useAuth()
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<CartItem[]>([])
  const [notes, setNotes] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey('vta'))
  const [detailSale, setDetailSale] = useState<Sale | null>(null)
  const [cancelTarget, setCancelTarget] = useState<Sale | null>(null)
  const [cancelReason, setCancelReason] = useState('')

  const menuQuery = useQuery({ queryKey: ['menu-items'], queryFn: api.getMenuItems })
  const productsQuery = useQuery({ queryKey: ['products'], queryFn: api.getProducts })
  const salesQuery = useQuery({ queryKey: ['sales'], queryFn: () => api.getSales() })

  const productsMap = useMemo(() => {
    const map = new Map<string, Product>()
    for (const p of productsQuery.data ?? []) map.set(p.id, p)
    return map
  }, [productsQuery.data])

  const activeMenu = useMemo(
    () =>
      (menuQuery.data ?? []).filter((m) => {
        if (!m.is_active) return false
        const q = search.trim().toLowerCase()
        if (!q) return true
        return m.name.toLowerCase().includes(q) || m.category_name.toLowerCase().includes(q)
      }),
    [menuQuery.data, search],
  )

  const addToCart = (item: MenuItem) => {
    if (item.item_type === 'prepared' && !item.recipes?.some((r) => r.is_active)) {
      toast.error(`"${item.name}" no tiene una receta activa configurada.`)
      return
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.menuItem.id === item.id)
      if (existing) {
        return prev.map((c) => (c.menuItem.id === item.id ? { ...c, quantity: c.quantity + 1 } : c))
      }
      return [...prev, { menuItem: item, quantity: 1, unit_price: item.sale_price }]
    })
  }

  const updateCartQty = (menuItemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.menuItem.id === menuItemId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0),
    )
  }

  // Vista previa en tiempo real del consumo de ingredientes y verificación de stock
  const ingredientPreview = useMemo(() => {
    const reqMap = new Map<string, number>()

    for (const line of cart) {
      if (line.menuItem.item_type === 'direct_sale') {
        const prod = line.menuItem.direct_product_id ? productsMap.get(line.menuItem.direct_product_id) : undefined
        if (prod && line.menuItem.direct_quantity && line.menuItem.direct_unit) {
          try {
            const qb = convertToBaseUnit(line.menuItem.direct_quantity * line.quantity, line.menuItem.direct_unit, prod.base_unit)
            reqMap.set(prod.id, (reqMap.get(prod.id) ?? 0) + qb)
          } catch {
            // handled on server
          }
        }
      } else {
        const activeRecipe = line.menuItem.recipes?.find((r) => r.is_active)
        for (const ri of activeRecipe?.items ?? []) {
          reqMap.set(ri.product_id, (reqMap.get(ri.product_id) ?? 0) + ri.quantity_base * line.quantity)
        }
      }
    }

    return Array.from(reqMap.entries()).map(([productId, requiredBase]) => {
      const prod = productsMap.get(productId)
      const availableBase = prod?.current_stock_base ?? 0
      return {
        productId,
        product: prod,
        requiredBase,
        availableBase,
        sufficient: availableBase >= requiredBase,
      }
    })
  }, [cart, productsMap])

  const hasInsufficientStock = ingredientPreview.some((i) => !i.sufficient)
  const cartTotal = useMemo(() => cart.reduce((acc, c) => acc + c.quantity * c.unit_price, 0), [cart])

  const registerSaleMutation = useMutation({
    mutationFn: () => {
      if (cart.length === 0) throw new Error('Seleccione al menos un producto para registrar la venta')
      return api.registerSale({
        sale_date: new Date().toISOString(),
        notes: notes.trim() || undefined,
        idempotency_key: idempotencyKey,
        items: cart.map((c) => ({
          menu_item_id: c.menuItem.id,
          quantity: c.quantity,
          unit_price: c.unit_price,
        })),
      })
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['sales'] })
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-metrics'] })
      queryClient.invalidateQueries({ queryKey: ['recent-movements'] })
      toast.success(`Venta ${res.sale_number} registrada (${formatCurrency(res.total)}). Inventario descontado.`)
      setCart([])
      setNotes('')
      setIdempotencyKey(generateIdempotencyKey('vta'))
    },
    onError: (err: Error) => toast.error(err.message, { duration: 6000 }),
  })

  const cancelSaleMutation = useMutation({
    mutationFn: () => {
      if (!cancelTarget) throw new Error('Venta no seleccionada')
      return api.cancelSale(cancelTarget.id, cancelReason)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales'] })
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-metrics'] })
      queryClient.invalidateQueries({ queryKey: ['recent-movements'] })
      toast.success('Venta anulada e ingredientes restituidos al inventario')
      setCancelTarget(null)
      setCancelReason('')
    },
    onError: (err: Error) => toast.error(err.message),
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Módulo de Ventas"
        description="Registro rápido de ventas con descuento automático y atómico de ingredientes según receta"
      />

      <Tabs defaultValue="pos">
        <TabsList>
          <TabsTrigger value="pos">Registrar venta rápida</TabsTrigger>
          <TabsTrigger value="history">Historial de ventas</TabsTrigger>
        </TabsList>

        <TabsContent value="pos">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Catálogo de Menú */}
            <div className="space-y-4 lg:col-span-7">
              <Input
                placeholder="Buscar plato o bebida..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {activeMenu.map((item) => {
                  const hasRecipe = item.item_type === 'direct_sale' || item.recipes?.some((r) => r.is_active)
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => addToCart(item)}
                      disabled={!hasRecipe}
                      className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4 text-left shadow-sm transition-all hover:border-primary hover:shadow disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <div className="flex w-full items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-medium text-slate-400">{item.category_name}</span>
                          <h3 className="font-semibold text-slate-900">{item.name}</h3>
                        </div>
                        <span className="rounded-md bg-emerald-50 px-2 py-1 text-sm font-bold text-[#14532d]">
                          {formatCurrency(item.sale_price)}
                        </span>
                      </div>
                      <div className="mt-3 flex items-center justify-between text-xs">
                        <span className="text-slate-500">
                          {item.item_type === 'direct_sale' ? 'Venta directa' : 'Con receta activa'}
                        </span>
                        {!hasRecipe ? (
                          <Badge variant="warning">Sin receta activa</Badge>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-primary">
                            <Plus className="h-3.5 w-3.5" /> Agregar
                          </span>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Carrito y Descuento de Ingredientes */}
            <div className="space-y-4 lg:col-span-5">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2">
                    <ShoppingCart className="h-5 w-5 text-primary" />
                    Pedido actual
                  </CardTitle>
                  <CardDescription>Verifique cantidades antes de confirmar la venta</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {cart.length === 0 ? (
                    <div className="rounded-md border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400">
                      Toque un producto del menú para agregarlo al pedido.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {cart.map((line) => (
                        <div
                          key={line.menuItem.id}
                          className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 p-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900">{line.menuItem.name}</p>
                            <p className="text-xs text-slate-500">
                              {formatCurrency(line.unit_price)} c/u • Subtotal:{' '}
                              <strong>{formatCurrency(line.quantity * line.unit_price)}</strong>
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => updateCartQty(line.menuItem.id, -1)}
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </Button>
                            <span className="w-7 text-center text-sm font-semibold">{line.quantity}</span>
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => updateCartQty(line.menuItem.id, 1)}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-red-600"
                              onClick={() => setCart((prev) => prev.filter((c) => c.menuItem.id !== line.menuItem.id))}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Vista previa de consumo */}
                  {ingredientPreview.length > 0 && (
                    <div
                      className={`rounded-md border p-3 text-xs ${
                        hasInsufficientStock
                          ? 'border-red-200 bg-red-50 text-red-900'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-950'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
                        {hasInsufficientStock ? (
                          <>
                            <AlertTriangle className="h-4 w-4 text-red-600" />
                            Stock insuficiente en uno o más ingredientes
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                            Ingredientes a descontar automáticamente
                          </>
                        )}
                      </div>
                      <ul className="space-y-1">
                        {ingredientPreview.map((req) => (
                          <li key={req.productId} className="flex justify-between gap-2">
                            <span>{req.product?.name ?? 'Ingrediente'}</span>
                            <span className={!req.sufficient ? 'font-bold text-red-700' : ''}>
                              {req.product ? formatStock(req.requiredBase, req.product.unit) : req.requiredBase} (disp:{' '}
                              {req.product ? formatStock(req.availableBase, req.product.unit) : req.availableBase})
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-xs">Observaciones (opcional)</Label>
                    <Input
                      placeholder="Mesa, para llevar, referencia..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>

                  <div className="flex items-center justify-between border-t pt-3">
                    <span className="text-sm font-medium text-slate-600">Total a cobrar</span>
                    <span className="text-2xl font-bold text-[#14532d]">{formatCurrency(cartTotal)}</span>
                  </div>

                  <Button
                    className="w-full"
                    size="lg"
                    disabled={cart.length === 0 || hasInsufficientStock || registerSaleMutation.isPending}
                    onClick={() => registerSaleMutation.mutate()}
                  >
                    {registerSaleMutation.isPending
                      ? 'Registrando venta...'
                      : hasInsufficientStock
                        ? 'Stock insuficiente para confirmar'
                        : 'Confirmar venta y descontar inventario'}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nro. Venta</TableHead>
                    <TableHead>Fecha y hora</TableHead>
                    <TableHead>Productos</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Costo insumos</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Registrado por</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(salesQuery.data ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-10 text-center text-slate-500">
                        No hay ventas registradas todavía.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (salesQuery.data ?? []).map((sale) => (
                      <TableRow key={sale.id}>
                        <TableCell className="font-mono text-xs font-semibold text-slate-900">
                          {sale.sale_number}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">{formatDateTime(sale.sale_date)}</TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {(sale.items ?? [])
                            .map((i) => `${formatNumber(i.quantity, 0)}x ${i.menu_item?.name ?? 'Producto'}`)
                            .join(', ')}
                        </TableCell>
                        <TableCell className="text-right font-semibold">{formatCurrency(sale.total)}</TableCell>
                        <TableCell className="text-right text-slate-500">
                          {formatCurrency(sale.estimated_cost)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={sale.status === 'confirmed' ? 'success' : 'destructive'}>
                            {sale.status === 'confirmed' ? 'Confirmada' : 'Anulada'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-slate-600">{sale.creator?.full_name ?? '-'}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" onClick={() => setDetailSale(sale)}>
                              <Eye className="h-4 w-4" />
                            </Button>
                            {sale.status === 'confirmed' && can('cancel_sales') && (
                              <Button variant="ghost" size="icon" onClick={() => setCancelTarget(sale)}>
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
        </TabsContent>
      </Tabs>

      {/* Modal Detalle de Venta */}
      <Dialog open={Boolean(detailSale)} onOpenChange={(o) => !o && setDetailSale(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Detalle de venta {detailSale?.sale_number}</DialogTitle>
            <DialogDescription>
              Fecha: {formatDateTime(detailSale?.sale_date)} | Usuario: {detailSale?.creator?.full_name}
            </DialogDescription>
          </DialogHeader>
          {detailSale?.status === 'cancelled' && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <strong>Venta anulada:</strong> {detailSale.cancellation_reason} ({formatDateTime(detailSale.cancelled_at)})
            </div>
          )}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Producto</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead className="text-right">Precio unit.</TableHead>
                <TableHead className="text-right">Subtotal</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(detailSale?.items ?? []).map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium">{item.menu_item?.name ?? '-'}</TableCell>
                  <TableCell className="text-right">{formatNumber(item.quantity, 0)}</TableCell>
                  <TableCell className="text-right">{formatCurrency(item.unit_price)}</TableCell>
                  <TableCell className="text-right font-semibold">{formatCurrency(item.subtotal)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex justify-between border-t pt-3 text-sm">
            <span className="text-slate-500">Costo estimado de ingredientes: {formatCurrency(detailSale?.estimated_cost)}</span>
            <span className="text-base font-bold text-slate-900">Total venta: {formatCurrency(detailSale?.total)}</span>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Anular Venta */}
      <Dialog open={Boolean(cancelTarget)} onOpenChange={(o) => !o && setCancelTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Anular venta {cancelTarget?.sale_number}</DialogTitle>
            <DialogDescription>
              Esta acción mantendrá el registro original, generará movimientos inversos y restituirá los ingredientes al inventario.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Motivo de anulación *</Label>
            <Textarea
              placeholder="Ej. Pedido cancelado por el cliente / error de registro..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              Cerrar
            </Button>
            <Button variant="destructive" onClick={() => cancelSaleMutation.mutate()} disabled={cancelSaleMutation.isPending}>
              {cancelSaleMutation.isPending ? 'Anulando...' : 'Confirmar anulación'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
