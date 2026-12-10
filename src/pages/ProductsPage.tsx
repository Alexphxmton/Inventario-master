import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Search, Pencil, History, Power, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import { formatCurrency, formatDateTime, formatNumber, formatStock, UNIT_OPTIONS } from '@/lib/formatters'
import type { Product, UnitType } from '@/types/database'
import { PageHeader } from '@/components/shared/PageHeader'
import { MovementTypeBadge, StockStatusBadge } from '@/components/shared/StatusBadge'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const productSchema = z.object({
  sku: z.string().min(2, 'El código SKU es obligatorio'),
  name: z.string().min(2, 'El nombre es obligatorio'),
  description: z.string().optional(),
  category_id: z.string().uuid('Seleccione una categoría'),
  unit: z.enum(['unidad', 'kg', 'g', 'l', 'ml', 'paquete']),
  unit_cost: z.coerce.number().min(0, 'El costo no puede ser negativo'),
  sale_price: z.union([z.coerce.number().min(0), z.literal('')]).optional(),
  min_stock: z.coerce.number().min(0, 'El stock mínimo no puede ser negativo'),
  is_direct_sale: z.boolean().default(false),
  is_active: z.boolean().default(true),
})

type ProductFormValues = z.infer<typeof productSchema>

export function ProductsPage() {
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [availabilityFilter, setAvailabilityFilter] = useState('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null)

  const productsQuery = useQuery({ queryKey: ['products'], queryFn: api.getProducts })
  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: api.getCategories })
  const productMovementsQuery = useQuery({
    queryKey: ['product-movements', historyProduct?.id],
    queryFn: () => api.getMovements({ productId: historyProduct!.id }),
    enabled: Boolean(historyProduct),
  })

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      sku: '',
      name: '',
      description: '',
      category_id: '',
      unit: 'unidad',
      unit_cost: 0,
      sale_price: '',
      min_stock: 5,
      is_direct_sale: false,
      is_active: true,
    },
  })

  const openCreate = () => {
    setEditing(null)
    form.reset({
      sku: '',
      name: '',
      description: '',
      category_id: categoriesQuery.data?.[0]?.id ?? '',
      unit: 'unidad',
      unit_cost: 0,
      sale_price: '',
      min_stock: 5,
      is_direct_sale: false,
      is_active: true,
    })
    setModalOpen(true)
  }

  const openEdit = (p: Product) => {
    setEditing(p)
    form.reset({
      sku: p.sku,
      name: p.name,
      description: p.description ?? '',
      category_id: p.category_id,
      unit: p.unit,
      unit_cost: p.unit_cost,
      sale_price: p.sale_price ?? '',
      min_stock: p.min_stock,
      is_direct_sale: p.is_direct_sale,
      is_active: p.is_active,
    })
    setModalOpen(true)
  }

  const saveMutation = useMutation({
    mutationFn: async (values: ProductFormValues) => {
      const payload = {
        sku: values.sku.trim().toUpperCase(),
        name: values.name.trim(),
        description: values.description?.trim() || undefined,
        category_id: values.category_id,
        unit: values.unit as UnitType,
        unit_cost: values.unit_cost,
        sale_price: values.sale_price === '' || values.sale_price === undefined ? null : Number(values.sale_price),
        min_stock: values.min_stock,
        is_direct_sale: values.is_direct_sale,
        is_active: values.is_active,
      }
      if (editing) {
        return api.updateProduct(editing.id, payload)
      }
      return api.createProduct(payload)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      toast.success(editing ? 'Producto actualizado correctamente' : 'Producto registrado correctamente')
      setModalOpen(false)
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) => api.updateProduct(id, { is_active }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      toast.success('Estado del producto actualizado')
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteProduct(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      toast.success('Producto eliminado')
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (productsQuery.data ?? []).filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !p.sku.toLowerCase().includes(q)) return false
      if (categoryFilter !== 'all' && p.category_id !== categoryFilter) return false
      if (availabilityFilter === 'active' && !p.is_active) return false
      if (availabilityFilter === 'inactive' && p.is_active) return false
      if (availabilityFilter === 'available' && (!p.is_active || p.current_stock_base <= 0)) return false
      if (availabilityFilter === 'low' && (!p.is_active || p.current_stock_base <= 0 || p.current_stock_base > p.min_stock_base))
        return false
      if (availabilityFilter === 'out' && (!p.is_active || p.current_stock_base > 0)) return false
      return true
    })
  }, [productsQuery.data, search, categoryFilter, availabilityFilter])

  const canManage = can('manage_products')

  return (
    <div className="space-y-6">
      <PageHeader
        title="Productos e Ingredientes"
        description="Catálogo maestro de insumos, ingredientes y productos de venta directa"
        actions={
          canManage && (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Nuevo producto
            </Button>
          )
        }
      />

      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar por nombre o código SKU..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Categoría" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las categorías</SelectItem>
                {(categoriesQuery.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={availabilityFilter} onValueChange={setAvailabilityFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Disponibilidad" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="active">Activos</SelectItem>
                <SelectItem value="inactive">Inactivos</SelectItem>
                <SelectItem value="available">Con stock</SelectItem>
                <SelectItem value="low">Stock bajo</SelectItem>
                <SelectItem value="out">Agotados</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>SKU</TableHead>
                <TableHead>Nombre</TableHead>
                <TableHead>Categoría</TableHead>
                <TableHead>Unidad</TableHead>
                <TableHead className="text-right">Costo unit.</TableHead>
                <TableHead className="text-right">Stock actual</TableHead>
                <TableHead>Disponibilidad</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-10 text-center text-slate-500">
                    No se encontraron productos registrados.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs text-slate-500">{p.sku}</TableCell>
                    <TableCell>
                      <div className="font-medium text-slate-900">{p.name}</div>
                      {p.description && <div className="text-xs text-slate-500 line-clamp-1">{p.description}</div>}
                    </TableCell>
                    <TableCell>{p.category?.name ?? '-'}</TableCell>
                    <TableCell>{p.unit}</TableCell>
                    <TableCell className="text-right">{formatCurrency(p.unit_cost)}</TableCell>
                    <TableCell className="text-right font-semibold">{formatStock(p.current_stock_base, p.unit)}</TableCell>
                    <TableCell>
                      <StockStatusBadge currentBase={p.current_stock_base} minBase={p.min_stock_base} />
                    </TableCell>
                    <TableCell>
                      <Badge variant={p.is_active ? 'success' : 'secondary'}>
                        {p.is_active ? 'Activo' : 'Inactivo'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Ver historial de movimientos"
                          onClick={() => setHistoryProduct(p)}
                        >
                          <History className="h-4 w-4" />
                        </Button>
                        {canManage && (
                          <>
                            <Button variant="ghost" size="icon" title="Editar" onClick={() => openEdit(p)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              title={p.is_active ? 'Desactivar' : 'Activar'}
                              onClick={() => toggleActiveMutation.mutate({ id: p.id, is_active: !p.is_active })}
                            >
                              <Power className={`h-4 w-4 ${p.is_active ? 'text-orange-600' : 'text-emerald-600'}`} />
                            </Button>
                            {can('manage_users') && (
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Eliminar (solo sin historial)"
                                onClick={() => deleteMutation.mutate(p.id)}
                              >
                                <Trash2 className="h-4 w-4 text-red-600" />
                              </Button>
                            )}
                          </>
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

      {/* Modal Crear / Editar Producto */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar producto' : 'Registrar producto o ingrediente'}</DialogTitle>
            <DialogDescription>
              Configure la unidad base, el costo inicial y el stock mínimo de alerta.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Código SKU *</Label>
                <Input placeholder="Ej. ING-CAR-001" {...form.register('sku')} />
                {form.formState.errors.sku && (
                  <p className="text-xs text-destructive">{form.formState.errors.sku.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Categoría *</Label>
                <Select
                  value={form.watch('category_id')}
                  onValueChange={(v) => form.setValue('category_id', v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccione categoría" />
                  </SelectTrigger>
                  <SelectContent>
                    {(categoriesQuery.data ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {form.formState.errors.category_id && (
                  <p className="text-xs text-destructive">{form.formState.errors.category_id.message}</p>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Nombre del producto o ingrediente *</Label>
                <Input placeholder="Ej. Carne molida de res" {...form.register('name')} />
                {form.formState.errors.name && (
                  <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Descripción</Label>
                <Textarea placeholder="Especificaciones, presentación o marca..." {...form.register('description')} />
              </div>

              <div className="space-y-1.5">
                <Label>Unidad de medida *</Label>
                <Select
                  value={form.watch('unit')}
                  onValueChange={(v) => form.setValue('unit', v as UnitType)}
                  disabled={Boolean(editing && editing.current_stock_base > 0)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNIT_OPTIONS.map((u) => (
                      <SelectItem key={u.value} value={u.value}>
                        {u.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {editing && editing.current_stock_base > 0 && (
                  <p className="text-[11px] text-slate-500">No se cambia la unidad con stock activo.</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Stock mínimo de alerta *</Label>
                <Input type="number" step="0.01" {...form.register('min_stock')} />
              </div>

              <div className="space-y-1.5">
                <Label>Costo unitario (Bs) *</Label>
                <Input type="number" step="0.01" {...form.register('unit_cost')} />
              </div>

              <div className="space-y-1.5">
                <Label>Precio de venta opcional (Bs)</Label>
                <Input type="number" step="0.01" placeholder="Opcional" {...form.register('sale_price')} />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center gap-2">
                <Switch
                  checked={form.watch('is_direct_sale')}
                  onCheckedChange={(v) => form.setValue('is_direct_sale', v)}
                />
                <span className="text-sm text-slate-700">Producto apto para venta directa (ej. gaseosa)</span>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={form.watch('is_active')}
                  onCheckedChange={(v) => form.setValue('is_active', v)}
                />
                <span className="text-sm text-slate-700">Activo</span>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Guardando...' : editing ? 'Guardar cambios' : 'Registrar producto'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Historial de Movimientos del Producto */}
      <Dialog open={Boolean(historyProduct)} onOpenChange={(open) => !open && setHistoryProduct(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Historial de movimientos: {historyProduct?.name}</DialogTitle>
            <DialogDescription>
              SKU: {historyProduct?.sku} | Stock actual:{' '}
              {historyProduct ? formatStock(historyProduct.current_stock_base, historyProduct.unit) : '-'}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-96 overflow-y-auto rounded-md border border-slate-200">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                  <TableHead>Documento</TableHead>
                  <TableHead>Responsable</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(productMovementsQuery.data ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-6 text-center text-slate-500">
                      Este producto aún no registra movimientos.
                    </TableCell>
                  </TableRow>
                ) : (
                  (productMovementsQuery.data ?? []).map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="text-xs text-slate-500">{formatDateTime(m.created_at)}</TableCell>
                      <TableCell>
                        <MovementTypeBadge type={m.movement_type} />
                      </TableCell>
                      <TableCell
                        className={`text-right font-semibold ${
                          m.direction === 'in' ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {m.direction === 'in' ? '+' : '-'}
                        {formatNumber(m.display_quantity, 3)} {m.display_unit}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{m.reference_code ?? '-'}</TableCell>
                      <TableCell>{m.creator?.full_name ?? '-'}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
