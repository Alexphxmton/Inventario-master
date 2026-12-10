import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, ChefHat, Pencil, History, Trash2, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import { convertToBaseUnit, formatCurrency, formatDateTime, formatNumber, getCompatibleUnits } from '@/lib/formatters'
import type { MenuItem, Product, Recipe, UnitType } from '@/types/database'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

interface DraftIngredient {
  product_id: string
  quantity: number
  unit: UnitType
}

function calculateRecipeCost(recipe: Recipe | undefined, productsMap: Map<string, Product>): number {
  if (!recipe?.items) return 0
  let total = 0
  for (const item of recipe.items) {
    const prod = item.product ?? productsMap.get(item.product_id)
    if (!prod) continue
    const costPerBase = prod.unit_cost / prod.unit_conversion_factor
    total += item.quantity_base * costPerBase
  }
  return total
}

export function RecipesPage() {
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const canManage = can('manage_recipes')

  const [menuModalOpen, setMenuModalOpen] = useState(false)
  const [editingMenu, setEditingMenu] = useState<MenuItem | null>(null)
  const [recipeModalMenu, setRecipeModalMenu] = useState<MenuItem | null>(null)
  const [historyMenu, setHistoryMenu] = useState<MenuItem | null>(null)

  // Menu item form state
  const [sku, setSku] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [categoryName, setCategoryName] = useState('Hamburguesas')
  const [salePrice, setSalePrice] = useState(0)
  const [itemType, setItemType] = useState<'prepared' | 'direct_sale'>('prepared')
  const [directProductId, setDirectProductId] = useState('')
  const [directQuantity, setDirectQuantity] = useState(1)
  const [directUnit, setDirectUnit] = useState<UnitType>('unidad')
  const [isActive, setIsActive] = useState(true)

  // Recipe editor state
  const [recipeName, setRecipeName] = useState('')
  const [recipeNotes, setRecipeNotes] = useState('')
  const [recipeActivate, setRecipeActivate] = useState(true)
  const [recipeLines, setRecipeLines] = useState<DraftIngredient[]>([])

  const menuQuery = useQuery({ queryKey: ['menu-items'], queryFn: api.getMenuItems })
  const productsQuery = useQuery({ queryKey: ['products'], queryFn: api.getProducts })

  const productsMap = useMemo(() => {
    const map = new Map<string, Product>()
    for (const p of productsQuery.data ?? []) map.set(p.id, p)
    return map
  }, [productsQuery.data])

  const activeProducts = useMemo(() => (productsQuery.data ?? []).filter((p) => p.is_active), [productsQuery.data])
  const directSaleProducts = useMemo(() => activeProducts.filter((p) => p.is_direct_sale), [activeProducts])

  const openCreateMenu = () => {
    setEditingMenu(null)
    setSku('')
    setName('')
    setDescription('')
    setCategoryName('Hamburguesas')
    setSalePrice(0)
    setItemType('prepared')
    const firstDirect = directSaleProducts[0] ?? activeProducts[0]
    setDirectProductId(firstDirect?.id ?? '')
    setDirectQuantity(1)
    setDirectUnit(firstDirect?.unit ?? 'unidad')
    setIsActive(true)
    setMenuModalOpen(true)
  }

  const openEditMenu = (item: MenuItem) => {
    setEditingMenu(item)
    setSku(item.sku)
    setName(item.name)
    setDescription(item.description ?? '')
    setCategoryName(item.category_name)
    setSalePrice(item.sale_price)
    setItemType(item.item_type)
    setDirectProductId(item.direct_product_id ?? '')
    setDirectQuantity(item.direct_quantity ?? 1)
    setDirectUnit(item.direct_unit ?? 'unidad')
    setIsActive(item.is_active)
    setMenuModalOpen(true)
  }

  const openRecipeEditor = (item: MenuItem) => {
    const activeRecipe = item.recipes?.find((r) => r.is_active) ?? item.recipes?.[0]
    setRecipeModalMenu(item)
    setRecipeName(activeRecipe?.name ?? `Receta ${item.name}`)
    setRecipeNotes(activeRecipe?.notes ?? '')
    setRecipeActivate(true)
    if (activeRecipe?.items && activeRecipe.items.length > 0) {
      setRecipeLines(
        activeRecipe.items.map((ri) => ({
          product_id: ri.product_id,
          quantity: ri.quantity,
          unit: ri.unit,
        })),
      )
    } else if (activeProducts[0]) {
      setRecipeLines([{ product_id: activeProducts[0].id, quantity: 1, unit: activeProducts[0].unit }])
    } else {
      setRecipeLines([])
    }
  }

  const saveMenuMutation = useMutation({
    mutationFn: () => {
      if (!sku.trim() || !name.trim()) throw new Error('SKU y nombre del plato son obligatorios')
      if (itemType === 'direct_sale' && !directProductId) {
        throw new Error('Seleccione el producto de inventario para venta directa')
      }
      const payload = {
        sku: sku.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim() || undefined,
        category_name: categoryName.trim() || 'Platos Principales',
        sale_price: Number(salePrice),
        item_type: itemType,
        direct_product_id: itemType === 'direct_sale' ? directProductId : null,
        direct_quantity: itemType === 'direct_sale' ? Number(directQuantity) : null,
        direct_unit: itemType === 'direct_sale' ? directUnit : null,
        is_active: isActive,
      }
      return editingMenu ? api.updateMenuItem(editingMenu.id, payload) : api.createMenuItem(payload)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['menu-items'] })
      toast.success(editingMenu ? 'Producto del menú actualizado' : 'Producto del menú creado')
      setMenuModalOpen(false)
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const saveRecipeMutation = useMutation({
    mutationFn: () => {
      if (!recipeModalMenu) throw new Error('Plato no seleccionado')
      if (recipeLines.length === 0) throw new Error('Agregue al menos un ingrediente')
      const uniqueIds = new Set(recipeLines.map((l) => l.product_id))
      if (uniqueIds.size !== recipeLines.length) {
        throw new Error('No repita el mismo ingrediente en la misma receta; sume su cantidad.')
      }
      return api.saveRecipe({
        menu_item_id: recipeModalMenu.id,
        name: recipeName.trim() || `Receta ${recipeModalMenu.name}`,
        notes: recipeNotes.trim() || undefined,
        activate: recipeActivate,
        items: recipeLines,
      })
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['menu-items'] })
      toast.success(`Receta guardada (Versión v${res.version})`)
      setRecipeModalMenu(null)
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const toggleRecipeMutation = useMutation({
    mutationFn: ({ recipeId, menuItemId, active }: { recipeId: string; menuItemId: string; active: boolean }) =>
      api.toggleRecipeActive(recipeId, menuItemId, active),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['menu-items'] })
      toast.success('Estado de versión de receta actualizado')
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const draftEstimatedCost = useMemo(() => {
    let total = 0
    for (const line of recipeLines) {
      const prod = productsMap.get(line.product_id)
      if (!prod) continue
      try {
        const qtyBase = convertToBaseUnit(Number(line.quantity || 0), line.unit, prod.base_unit)
        total += qtyBase * (prod.unit_cost / prod.unit_conversion_factor)
      } catch {
        // ignore incompatible intermediate selection
      }
    }
    return total
  }, [recipeLines, productsMap])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Menú y Recetas"
        description="Defina los platos preparados, sus ingredientes exactos y productos de venta directa"
        actions={
          canManage && (
            <Button onClick={openCreateMenu}>
              <Plus className="h-4 w-4" />
              Nuevo producto del menú
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(menuQuery.data ?? []).map((item) => {
          const activeRecipe = item.recipes?.find((r) => r.is_active)
          const estCost =
            item.item_type === 'prepared'
              ? calculateRecipeCost(activeRecipe, productsMap)
              : (() => {
                  if (!item.direct_product_id || !item.direct_quantity || !item.direct_unit) return 0
                  const prod = productsMap.get(item.direct_product_id)
                  if (!prod) return 0
                  try {
                    const qb = convertToBaseUnit(item.direct_quantity, item.direct_unit, prod.base_unit)
                    return qb * (prod.unit_cost / prod.unit_conversion_factor)
                  } catch {
                    return 0
                  }
                })()

          return (
            <Card key={item.id} className={!item.is_active ? 'opacity-65' : ''}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-500">{item.sku}</span>
                      <Badge variant={item.item_type === 'prepared' ? 'default' : 'secondary'}>
                        {item.item_type === 'prepared' ? 'Plato preparado' : 'Venta directa'}
                      </Badge>
                    </div>
                    <CardTitle className="mt-1.5">{item.name}</CardTitle>
                    <CardDescription className="mt-0.5">{item.category_name}</CardDescription>
                  </div>
                  <div className="text-right">
                    <span className="text-lg font-bold text-[#14532d]">{formatCurrency(item.sale_price)}</span>
                    <span className="block text-[11px] text-slate-500">Costo est.: {formatCurrency(estCost)}</span>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                {item.item_type === 'direct_sale' ? (
                  <div className="rounded-md bg-slate-50 p-3 text-xs text-slate-600">
                    Descuenta directamente:{' '}
                    <strong>
                      {item.direct_quantity} {item.direct_unit}
                    </strong>{' '}
                    de <strong>{item.direct_product?.name ?? 'Producto vinculado'}</strong>
                  </div>
                ) : activeRecipe ? (
                  <div className="rounded-md border border-slate-200 bg-slate-50/60 p-3">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        {activeRecipe.name} (v{activeRecipe.version})
                      </span>
                      <Badge variant="success">Activa</Badge>
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600">
                      {(activeRecipe.items ?? []).map((ri) => (
                        <li key={ri.id} className="flex justify-between">
                          <span>{ri.product?.name ?? 'Ingrediente'}</span>
                          <span className="font-medium">
                            {formatNumber(ri.quantity, 3)} {ri.unit}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="rounded-md border border-orange-200 bg-orange-50 p-3 text-xs text-orange-800">
                    Sin receta activa. Configure los ingredientes para habilitar ventas.
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Badge variant={item.is_active ? 'success' : 'secondary'}>
                    {item.is_active ? 'Activo' : 'Inactivo'}
                  </Badge>
                  <div className="flex items-center gap-1">
                    {item.item_type === 'prepared' && (
                      <Button variant="outline" size="sm" onClick={() => setHistoryMenu(item)}>
                        <History className="h-3.5 w-3.5" />
                        Versiones ({item.recipes?.length ?? 0})
                      </Button>
                    )}
                    {canManage && item.item_type === 'prepared' && (
                      <Button size="sm" onClick={() => openRecipeEditor(item)}>
                        <ChefHat className="h-3.5 w-3.5" />
                        {activeRecipe ? 'Editar receta' : 'Crear receta'}
                      </Button>
                    )}
                    {canManage && (
                      <Button variant="ghost" size="icon" onClick={() => openEditMenu(item)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Modal Crear / Editar Producto del Menú */}
      <Dialog open={menuModalOpen} onOpenChange={setMenuModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingMenu ? 'Editar producto del menú' : 'Nuevo producto del menú'}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Código SKU *</Label>
                <Input placeholder="MNU-HAM-01" value={sku} onChange={(e) => setSku(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Categoría de menú *</Label>
                <Input placeholder="Hamburguesas, Bebidas..." value={categoryName} onChange={(e) => setCategoryName(e.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Nombre del plato / producto *</Label>
                <Input placeholder="Ej. Hamburguesa simple" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Precio de venta (Bs) *</Label>
                <Input type="number" step="0.50" value={salePrice} onChange={(e) => setSalePrice(Number(e.target.value))} />
              </div>
              <div className="space-y-1.5">
                <Label>Tipo de descuento *</Label>
                <Select value={itemType} onValueChange={(v) => setItemType(v as 'prepared' | 'direct_sale')}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="prepared">Plato preparado (usa receta)</SelectItem>
                    <SelectItem value="direct_sale">Venta directa (sin receta)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {itemType === 'direct_sale' && (
              <div className="grid grid-cols-1 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Producto de inventario vinculado</Label>
                  <Select
                    value={directProductId}
                    onValueChange={(v) => {
                      setDirectProductId(v)
                      const prod = productsMap.get(v)
                      if (prod) setDirectUnit(prod.unit)
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccione producto" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeProducts.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Cantidad ({directUnit})</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={directQuantity}
                    onChange={(e) => setDirectQuantity(Number(e.target.value))}
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Descripción</Label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>

            <div className="flex items-center gap-2">
              <Switch checked={isActive} onCheckedChange={setIsActive} />
              <span className="text-sm text-slate-700">Disponible para la venta</span>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setMenuModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => saveMenuMutation.mutate()} disabled={saveMenuMutation.isPending}>
              {saveMenuMutation.isPending ? 'Guardando...' : 'Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Editor de Receta (Crea nueva versión automáticamente) */}
      <Dialog open={Boolean(recipeModalMenu)} onOpenChange={(o) => !o && setRecipeModalMenu(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Receta de preparación: {recipeModalMenu?.name}</DialogTitle>
            <DialogDescription>
              Cada guardado genera una nueva versión para mantener historial de cambios.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Nombre de la receta</Label>
                <Input value={recipeName} onChange={(e) => setRecipeName(e.target.value)} />
              </div>
              <div className="flex items-end justify-between rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5">
                <div>
                  <span className="block text-xs text-emerald-800">Costo estimado de preparación</span>
                  <span className="text-lg font-bold text-[#14532d]">{formatCurrency(draftEstimatedCost)}</span>
                </div>
                <div className="text-right text-xs text-slate-600">
                  Precio venta: <strong>{formatCurrency(recipeModalMenu?.sale_price)}</strong>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Ingredientes necesarios por unidad vendida</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (!activeProducts[0]) return
                    setRecipeLines((prev) => [
                      ...prev,
                      { product_id: activeProducts[0].id, quantity: 1, unit: activeProducts[0].unit },
                    ])
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Agregar ingrediente
                </Button>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                {recipeLines.map((line, idx) => {
                  const prod = productsMap.get(line.product_id)
                  const units = prod ? getCompatibleUnits(prod.base_unit) : []
                  return (
                    <div key={idx} className="grid grid-cols-1 items-end gap-2 rounded bg-white p-2.5 sm:grid-cols-12">
                      <div className="sm:col-span-6">
                        <Label className="text-xs">Ingrediente</Label>
                        <Select
                          value={line.product_id}
                          onValueChange={(v) => {
                            const selected = productsMap.get(v)
                            if (!selected) return
                            setRecipeLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, product_id: v, unit: selected.unit } : l)),
                            )
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {activeProducts.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name} ({p.unit})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="sm:col-span-3">
                        <Label className="text-xs">Cantidad</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={line.quantity}
                          onChange={(e) =>
                            setRecipeLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, quantity: Number(e.target.value) } : l)),
                            )
                          }
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <Label className="text-xs">Unidad</Label>
                        <Select
                          value={line.unit}
                          onValueChange={(v) =>
                            setRecipeLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, unit: v as UnitType } : l)),
                            )
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {units.map((u) => (
                              <SelectItem key={u.value} value={u.value}>
                                {u.shortLabel}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="flex justify-end sm:col-span-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={recipeLines.length === 1}
                          onClick={() => setRecipeLines((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Notas o cambios realizados</Label>
              <Textarea value={recipeNotes} onChange={(e) => setRecipeNotes(e.target.value)} />
            </div>

            <div className="flex items-center gap-2">
              <Switch checked={recipeActivate} onCheckedChange={setRecipeActivate} />
              <span className="text-sm text-slate-700">Activar esta versión inmediatamente para las ventas</span>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setRecipeModalMenu(null)}>
              Cancelar
            </Button>
            <Button onClick={() => saveRecipeMutation.mutate()} disabled={saveRecipeMutation.isPending}>
              {saveRecipeMutation.isPending ? 'Guardando...' : 'Guardar nueva versión de receta'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Historial de Versiones de Receta */}
      <Dialog open={Boolean(historyMenu)} onOpenChange={(o) => !o && setHistoryMenu(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Historial de versiones: {historyMenu?.name}</DialogTitle>
            <DialogDescription>Versiones registradas y trazabilidad de cambios de receta</DialogDescription>
          </DialogHeader>
          <div className="max-h-96 overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Versión</TableHead>
                  <TableHead>Nombre / Notas</TableHead>
                  <TableHead>Ingredientes</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Estado</TableHead>
                  {canManage && <TableHead className="text-right">Acción</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {(historyMenu?.recipes ?? [])
                  .slice()
                  .sort((a, b) => b.version - a.version)
                  .map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono font-semibold">v{r.version}</TableCell>
                      <TableCell>
                        <div className="font-medium">{r.name}</div>
                        {r.notes && <div className="text-xs text-slate-500">{r.notes}</div>}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {(r.items ?? []).map((i) => `${i.product?.name}: ${i.quantity} ${i.unit}`).join(', ')}
                      </TableCell>
                      <TableCell className="text-xs text-slate-500">{formatDateTime(r.created_at)}</TableCell>
                      <TableCell>
                        <Badge variant={r.is_active ? 'success' : 'secondary'}>
                          {r.is_active ? 'Activa' : 'Histórica'}
                        </Badge>
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              toggleRecipeMutation.mutate({
                                recipeId: r.id,
                                menuItemId: historyMenu!.id,
                                active: !r.is_active,
                              })
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {r.is_active ? 'Desactivar' : 'Activar'}
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
