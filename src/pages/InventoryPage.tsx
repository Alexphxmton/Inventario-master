import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Search, AlertTriangle, ShoppingBag, SlidersHorizontal, ArrowLeftRight } from 'lucide-react'
import { api } from '@/services/api'
import { convertFromBaseUnit, formatCurrency, formatStock } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { PageHeader } from '@/components/shared/PageHeader'
import { StockStatusBadge } from '@/components/shared/StatusBadge'
import { StatCard } from '@/components/shared/StatCard'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Button } from '@/components/ui/button'

export function InventoryPage() {
  const { can } = useAuth()
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  const productsQuery = useQuery({ queryKey: ['products'], queryFn: api.getProducts })
  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: api.getCategories })

  const activeProducts = useMemo(
    () => (productsQuery.data ?? []).filter((p) => p.is_active),
    [productsQuery.data],
  )

  const summary = useMemo(() => {
    let available = 0
    let low = 0
    let out = 0
    let totalValue = 0

    for (const p of activeProducts) {
      const displayStock = convertFromBaseUnit(p.current_stock_base, p.unit)
      totalValue += displayStock * p.unit_cost
      if (p.current_stock_base <= 0) out++
      else if (p.current_stock_base <= p.min_stock_base) low++
      else available++
    }
    return { available, low, out, totalValue }
  }, [activeProducts])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return activeProducts.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !p.sku.toLowerCase().includes(q)) return false
      if (categoryFilter !== 'all' && p.category_id !== categoryFilter) return false
      if (statusFilter === 'available' && p.current_stock_base <= p.min_stock_base) return false
      if (statusFilter === 'low' && (p.current_stock_base <= 0 || p.current_stock_base > p.min_stock_base)) return false
      if (statusFilter === 'out' && p.current_stock_base > 0) return false
      return true
    })
  }, [activeProducts, search, categoryFilter, statusFilter])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Control de Inventario"
        description="Existencias en tiempo real, alertas de reposición y valorización al costo promedio"
        actions={
          <>
            {can('create_purchases') && (
              <Button asChild size="sm">
                <Link to="/compras">
                  <ShoppingBag className="h-4 w-4" />
                  Registrar compra
                </Link>
              </Button>
            )}
            {can('create_adjustments') && (
              <Button asChild variant="outline" size="sm">
                <Link to="/ajustes">
                  <SlidersHorizontal className="h-4 w-4" />
                  Ajuste / Merma
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Stock normal" value={summary.available} icon={<AlertTriangle className="h-5 w-5" />} tone="success" />
        <StatCard title="Stock bajo (reponer)" value={summary.low} icon={<AlertTriangle className="h-5 w-5" />} tone="warning" />
        <StatCard title="Agotados" value={summary.out} icon={<AlertTriangle className="h-5 w-5" />} tone="destructive" />
        <StatCard title="Valor estimado" value={formatCurrency(summary.totalValue)} icon={<ShoppingBag className="h-5 w-5" />} />
      </div>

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
                {(categoriesQuery.data ?? []).map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Estado de stock" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los estados</SelectItem>
                <SelectItem value="available">Disponible</SelectItem>
                <SelectItem value="low">Stock bajo</SelectItem>
                <SelectItem value="out">Agotado</SelectItem>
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
                <TableHead>Producto / Ingrediente</TableHead>
                <TableHead>Categoría</TableHead>
                <TableHead className="text-right">Stock actual</TableHead>
                <TableHead className="text-right">Stock mínimo</TableHead>
                <TableHead className="text-right">Costo unit.</TableHead>
                <TableHead className="text-right">Valor total</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Kardex</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-10 text-center text-slate-500">
                    No se encontraron productos con los filtros seleccionados.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((p) => {
                  const displayStock = convertFromBaseUnit(p.current_stock_base, p.unit)
                  const totalValue = displayStock * p.unit_cost
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs text-slate-500">{p.sku}</TableCell>
                      <TableCell>
                        <div className="font-medium text-slate-900">{p.name}</div>
                        {p.is_direct_sale && (
                          <span className="text-[11px] text-emerald-700">Venta directa habilitada</span>
                        )}
                      </TableCell>
                      <TableCell>{p.category?.name ?? '-'}</TableCell>
                      <TableCell className="text-right font-semibold text-slate-900">
                        {formatStock(p.current_stock_base, p.unit)}
                      </TableCell>
                      <TableCell className="text-right text-slate-500">
                        {formatStock(p.min_stock_base, p.unit)}
                      </TableCell>
                      <TableCell className="text-right">{formatCurrency(p.unit_cost)}</TableCell>
                      <TableCell className="text-right font-medium">{formatCurrency(totalValue)}</TableCell>
                      <TableCell>
                        <StockStatusBadge currentBase={p.current_stock_base} minBase={p.min_stock_base} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button asChild variant="ghost" size="sm">
                          <Link to={`/movimientos?product=${p.id}`}>
                            <ArrowLeftRight className="h-4 w-4" />
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
