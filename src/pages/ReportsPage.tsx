import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FileSpreadsheet, FileText, Info } from 'lucide-react'
import { api } from '@/services/api'
import { exportToExcel, exportToPdf } from '@/services/reportExport'
import { convertFromBaseUnit, formatCurrency, formatDate, formatNumber, formatStock, getTodayInputDate } from '@/lib/formatters'
import { PageHeader } from '@/components/shared/PageHeader'
import { StockStatusBadge } from '@/components/shared/StatusBadge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export function ReportsPage() {
  const today = getTodayInputDate()
  const monthStart = `${today.slice(0, 8)}01`
  const [startDate, setStartDate] = useState(monthStart)
  const [endDate, setEndDate] = useState(today)

  const productsQuery = useQuery({ queryKey: ['products'], queryFn: api.getProducts })
  const purchasesQuery = useQuery({
    queryKey: ['report-purchases', startDate, endDate],
    queryFn: () => api.getPurchases({ startDate, endDate }),
  })
  const salesQuery = useQuery({
    queryKey: ['report-sales', startDate, endDate],
    queryFn: () => api.getSales({ startDate, endDate }),
  })
  const movementsQuery = useQuery({
    queryKey: ['report-movements', startDate, endDate],
    queryFn: () => api.getMovements({ startDate, endDate }),
  })

  // 1. Reporte Inventario
  const inventoryRows = useMemo(() => {
    return (productsQuery.data ?? [])
      .filter((p) => p.is_active)
      .map((p) => {
        const stockDisplay = convertFromBaseUnit(p.current_stock_base, p.unit)
        const value = stockDisplay * p.unit_cost
        const estado =
          p.current_stock_base <= 0 ? 'Agotado' : p.current_stock_base <= p.min_stock_base ? 'Stock bajo' : 'Disponible'
        return {
          product: p,
          sku: p.sku,
          nombre: p.name,
          categoria: p.category?.name ?? '-',
          stock: formatStock(p.current_stock_base, p.unit),
          minimo: formatStock(p.min_stock_base, p.unit),
          costo_unit: p.unit_cost,
          valor: value,
          estado,
        }
      })
  }, [productsQuery.data])

  const totalInventoryValue = useMemo(
    () => inventoryRows.reduce((acc, r) => acc + r.valor, 0),
    [inventoryRows],
  )

  // 2. Reporte Compras
  const confirmedPurchases = useMemo(
    () => (purchasesQuery.data ?? []).filter((p) => p.status === 'confirmed'),
    [purchasesQuery.data],
  )
  const totalPurchasesAmount = useMemo(
    () => confirmedPurchases.reduce((acc, p) => acc + Number(p.total), 0),
    [confirmedPurchases],
  )

  // 3. Reporte Ventas
  const confirmedSales = useMemo(
    () => (salesQuery.data ?? []).filter((s) => s.status === 'confirmed'),
    [salesQuery.data],
  )
  const totalSalesRevenue = useMemo(
    () => confirmedSales.reduce((acc, s) => acc + Number(s.total), 0),
    [confirmedSales],
  )
  const totalSalesIngredientCost = useMemo(
    () => confirmedSales.reduce((acc, s) => acc + Number(s.estimated_cost), 0),
    [confirmedSales],
  )

  const topSoldDishes = useMemo(() => {
    const map = new Map<string, { name: string; quantity: number; revenue: number; ingredientCost: number }>()
    for (const s of confirmedSales) {
      for (const item of s.items ?? []) {
        const name = item.menu_item?.name ?? 'Producto'
        const prev = map.get(item.menu_item_id) ?? { name, quantity: 0, revenue: 0, ingredientCost: 0 }
        prev.quantity += Number(item.quantity)
        prev.revenue += Number(item.subtotal)
        prev.ingredientCost += Number(item.estimated_unit_cost) * Number(item.quantity)
        map.set(item.menu_item_id, prev)
      }
    }
    return Array.from(map.values()).sort((a, b) => b.quantity - a.quantity)
  }, [confirmedSales])

  // 4. Reporte Consumo y Mermas
  const consumptionRows = useMemo(() => {
    const map = new Map<
      string,
      { name: string; unit: string; salesQty: number; salesCost: number; wasteQty: number; wasteCost: number }
    >()
    for (const m of movementsQuery.data ?? []) {
      if (m.movement_type !== 'sale_out' && m.movement_type !== 'waste_out') continue
      const unitLabel = m.product?.unit ?? m.display_unit
      const factor = m.product?.unit_conversion_factor ?? 1
      const qtyInProductUnit = m.quantity_base / factor
      const prev = map.get(m.product_id) ?? {
        name: m.product?.name ?? 'Producto',
        unit: unitLabel,
        salesQty: 0,
        salesCost: 0,
        wasteQty: 0,
        wasteCost: 0,
      }
      if (m.movement_type === 'sale_out') {
        prev.salesQty += qtyInProductUnit
        prev.salesCost += Number(m.total_cost)
      } else {
        prev.wasteQty += qtyInProductUnit
        prev.wasteCost += Number(m.total_cost)
      }
      map.set(m.product_id, prev)
    }
    return Array.from(map.values()).sort((a, b) => b.salesCost + b.wasteCost - (a.salesCost + a.wasteCost))
  }, [movementsQuery.data])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reportes Gerenciales y Operativos"
        description="Análisis de existencias, compras, ingresos por ventas, consumo de ingredientes y mermas"
      />

      <Card>
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <Label className="text-xs">Fecha inicial</Label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Fecha final</Label>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
          <div className="flex flex-1 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <Info className="h-4 w-4 shrink-0 text-primary" />
            <span>
              Nota contable: los montos de ventas reflejan <strong>ingresos brutos por ventas</strong> y el costo de
              insumos directos; no equivalen a utilidad neta al no incluir gastos operativos (alquiler, servicios, sueldos).
            </span>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="inventory">
        <TabsList className="flex-wrap">
          <TabsTrigger value="inventory">Inventario actual</TabsTrigger>
          <TabsTrigger value="purchases">Compras por período</TabsTrigger>
          <TabsTrigger value="sales">Ventas e ingresos</TabsTrigger>
          <TabsTrigger value="consumption">Consumo y mermas</TabsTrigger>
        </TabsList>

        {/* TAB INVENTARIO */}
        <TabsContent value="inventory" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Existencias y valorización actual</CardTitle>
                <CardDescription>Valor total del inventario activo: {formatCurrency(totalInventoryValue)}</CardDescription>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    exportToExcel({
                      filename: 'reporte_inventario',
                      sheetName: 'Inventario',
                      columns: [
                        { header: 'SKU', key: 'sku' },
                        { header: 'Producto', key: 'nombre' },
                        { header: 'Categoría', key: 'categoria' },
                        { header: 'Stock actual', key: 'stock' },
                        { header: 'Stock mínimo', key: 'minimo' },
                        { header: 'Costo unit. (Bs)', key: 'costo_unit' },
                        { header: 'Valor total (Bs)', key: 'valor' },
                        { header: 'Estado', key: 'estado' },
                      ],
                      rows: inventoryRows.map((r) => ({
                        sku: r.sku,
                        nombre: r.nombre,
                        categoria: r.categoria,
                        stock: r.stock,
                        minimo: r.minimo,
                        costo_unit: Number(r.costo_unit.toFixed(2)),
                        valor: Number(r.valor.toFixed(2)),
                        estado: r.estado,
                      })),
                    })
                  }
                >
                  <FileSpreadsheet className="h-4 w-4" /> Excel
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    exportToPdf({
                      filename: 'reporte_inventario',
                      title: 'Reporte de Inventario Actual',
                      subtitle: `Valor total: ${formatCurrency(totalInventoryValue)}`,
                      columns: [
                        { header: 'SKU', key: 'sku' },
                        { header: 'Producto', key: 'nombre' },
                        { header: 'Categoría', key: 'categoria' },
                        { header: 'Stock', key: 'stock' },
                        { header: 'Mínimo', key: 'minimo' },
                        { header: 'Costo unit.', key: 'costo_fmt' },
                        { header: 'Valor total', key: 'valor_fmt' },
                        { header: 'Estado', key: 'estado' },
                      ],
                      rows: inventoryRows.map((r) => ({
                        sku: r.sku,
                        nombre: r.nombre,
                        categoria: r.categoria,
                        stock: r.stock,
                        minimo: r.minimo,
                        costo_fmt: formatCurrency(r.costo_unit),
                        valor_fmt: formatCurrency(r.valor),
                        estado: r.estado,
                      })),
                    })
                  }
                >
                  <FileText className="h-4 w-4" /> PDF
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>Producto</TableHead>
                    <TableHead>Categoría</TableHead>
                    <TableHead className="text-right">Stock actual</TableHead>
                    <TableHead className="text-right">Stock mínimo</TableHead>
                    <TableHead className="text-right">Costo unit.</TableHead>
                    <TableHead className="text-right">Valor total</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inventoryRows.map((r) => (
                    <TableRow key={r.product.id}>
                      <TableCell className="font-mono text-xs">{r.sku}</TableCell>
                      <TableCell className="font-medium">{r.nombre}</TableCell>
                      <TableCell>{r.categoria}</TableCell>
                      <TableCell className="text-right font-semibold">{r.stock}</TableCell>
                      <TableCell className="text-right text-slate-500">{r.minimo}</TableCell>
                      <TableCell className="text-right">{formatCurrency(r.costo_unit)}</TableCell>
                      <TableCell className="text-right font-medium">{formatCurrency(r.valor)}</TableCell>
                      <TableCell>
                        <StockStatusBadge
                          currentBase={r.product.current_stock_base}
                          minBase={r.product.min_stock_base}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB COMPRAS */}
        <TabsContent value="purchases" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Compras confirmadas ({confirmedPurchases.length})</CardTitle>
                <CardDescription>Total invertido en compras en el período: {formatCurrency(totalPurchasesAmount)}</CardDescription>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    exportToExcel({
                      filename: 'reporte_compras',
                      sheetName: 'Compras',
                      columns: [
                        { header: 'Nro. Compra', key: 'numero' },
                        { header: 'Fecha', key: 'fecha' },
                        { header: 'Proveedor', key: 'proveedor' },
                        { header: 'Factura', key: 'factura' },
                        { header: 'Total (Bs)', key: 'total' },
                      ],
                      rows: confirmedPurchases.map((p) => ({
                        numero: p.purchase_number,
                        fecha: formatDate(p.purchase_date),
                        proveedor: p.supplier?.name ?? '-',
                        factura: p.invoice_number ?? '-',
                        total: Number(p.total),
                      })),
                    })
                  }
                >
                  <FileSpreadsheet className="h-4 w-4" /> Excel
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    exportToPdf({
                      filename: 'reporte_compras',
                      title: 'Reporte de Compras por Período',
                      subtitle: `Del ${startDate} al ${endDate} | Total: ${formatCurrency(totalPurchasesAmount)}`,
                      columns: [
                        { header: 'Nro. Compra', key: 'numero' },
                        { header: 'Fecha', key: 'fecha' },
                        { header: 'Proveedor', key: 'proveedor' },
                        { header: 'Factura', key: 'factura' },
                        { header: 'Total', key: 'total_fmt' },
                      ],
                      rows: confirmedPurchases.map((p) => ({
                        numero: p.purchase_number,
                        fecha: formatDate(p.purchase_date),
                        proveedor: p.supplier?.name ?? '-',
                        factura: p.invoice_number ?? '-',
                        total_fmt: formatCurrency(p.total),
                      })),
                    })
                  }
                >
                  <FileText className="h-4 w-4" /> PDF
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nro. Compra</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Proveedor</TableHead>
                    <TableHead>Factura</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {confirmedPurchases.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs">{p.purchase_number}</TableCell>
                      <TableCell>{formatDate(p.purchase_date)}</TableCell>
                      <TableCell className="font-medium">{p.supplier?.name ?? '-'}</TableCell>
                      <TableCell>{p.invoice_number || '-'}</TableCell>
                      <TableCell className="text-right font-semibold">{formatCurrency(p.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB VENTAS */}
        <TabsContent value="sales" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Ventas por producto ({confirmedSales.length} tickets)</CardTitle>
                <CardDescription>
                  Ingresos brutos: {formatCurrency(totalSalesRevenue)} | Costo directo de ingredientes:{' '}
                  {formatCurrency(totalSalesIngredientCost)}
                </CardDescription>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    exportToExcel({
                      filename: 'reporte_ventas',
                      sheetName: 'Ventas',
                      columns: [
                        { header: 'Plato / Producto', key: 'name' },
                        { header: 'Cantidad vendida', key: 'quantity' },
                        { header: 'Ingresos por ventas (Bs)', key: 'revenue' },
                        { header: 'Costo ingredientes (Bs)', key: 'ingredientCost' },
                      ],
                      rows: topSoldDishes.map((d) => ({
                        name: d.name,
                        quantity: d.quantity,
                        revenue: Number(d.revenue.toFixed(2)),
                        ingredientCost: Number(d.ingredientCost.toFixed(2)),
                      })),
                    })
                  }
                >
                  <FileSpreadsheet className="h-4 w-4" /> Excel
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    exportToPdf({
                      filename: 'reporte_ventas',
                      title: 'Reporte de Ventas por Producto',
                      subtitle: `Del ${startDate} al ${endDate} | Ingresos brutos: ${formatCurrency(totalSalesRevenue)}`,
                      columns: [
                        { header: 'Plato / Producto', key: 'name' },
                        { header: 'Cantidad', key: 'quantity' },
                        { header: 'Ingresos por ventas', key: 'rev_fmt' },
                        { header: 'Costo ingredientes', key: 'cost_fmt' },
                      ],
                      rows: topSoldDishes.map((d) => ({
                        name: d.name,
                        quantity: d.quantity,
                        rev_fmt: formatCurrency(d.revenue),
                        cost_fmt: formatCurrency(d.ingredientCost),
                      })),
                      summaryLines: [
                        'Nota: Ingresos por ventas no equivale a ganancia neta (no incluye gastos operativos).',
                      ],
                    })
                  }
                >
                  <FileText className="h-4 w-4" /> PDF
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Producto del menú</TableHead>
                    <TableHead className="text-right">Cantidad vendida</TableHead>
                    <TableHead className="text-right">Ingresos por ventas</TableHead>
                    <TableHead className="text-right">Costo ingredientes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {topSoldDishes.map((d) => (
                    <TableRow key={d.name}>
                      <TableCell className="font-medium">{d.name}</TableCell>
                      <TableCell className="text-right font-semibold">{formatNumber(d.quantity, 0)}</TableCell>
                      <TableCell className="text-right font-semibold text-[#14532d]">
                        {formatCurrency(d.revenue)}
                      </TableCell>
                      <TableCell className="text-right text-slate-600">{formatCurrency(d.ingredientCost)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB CONSUMO Y MERMAS */}
        <TabsContent value="consumption" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Consumo de ingredientes y mermas</CardTitle>
                <CardDescription>Detalle comparativo entre uso productivo en ventas y pérdidas por merma</CardDescription>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    exportToExcel({
                      filename: 'reporte_consumo_mermas',
                      sheetName: 'Consumo y Mermas',
                      columns: [
                        { header: 'Ingrediente', key: 'name' },
                        { header: 'Unidad', key: 'unit' },
                        { header: 'Consumo ventas', key: 'salesQty' },
                        { header: 'Costo consumo (Bs)', key: 'salesCost' },
                        { header: 'Merma / desperdicio', key: 'wasteQty' },
                        { header: 'Costo merma (Bs)', key: 'wasteCost' },
                      ],
                      rows: consumptionRows.map((c) => ({
                        name: c.name,
                        unit: c.unit,
                        salesQty: Number(c.salesQty.toFixed(3)),
                        salesCost: Number(c.salesCost.toFixed(2)),
                        wasteQty: Number(c.wasteQty.toFixed(3)),
                        wasteCost: Number(c.wasteCost.toFixed(2)),
                      })),
                    })
                  }
                >
                  <FileSpreadsheet className="h-4 w-4" /> Excel
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    exportToPdf({
                      filename: 'reporte_consumo_mermas',
                      title: 'Reporte de Consumo de Ingredientes y Mermas',
                      subtitle: `Período: ${startDate} al ${endDate}`,
                      columns: [
                        { header: 'Ingrediente', key: 'name' },
                        { header: 'Consumo ventas', key: 'sales_fmt' },
                        { header: 'Costo consumo', key: 'sales_cost_fmt' },
                        { header: 'Merma', key: 'waste_fmt' },
                        { header: 'Costo merma', key: 'waste_cost_fmt' },
                      ],
                      rows: consumptionRows.map((c) => ({
                        name: c.name,
                        sales_fmt: `${formatNumber(c.salesQty, 2)} ${c.unit}`,
                        sales_cost_fmt: formatCurrency(c.salesCost),
                        waste_fmt: `${formatNumber(c.wasteQty, 2)} ${c.unit}`,
                        waste_cost_fmt: formatCurrency(c.wasteCost),
                      })),
                    })
                  }
                >
                  <FileText className="h-4 w-4" /> PDF
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ingrediente</TableHead>
                    <TableHead className="text-right">Consumo ventas</TableHead>
                    <TableHead className="text-right">Costo consumo</TableHead>
                    <TableHead className="text-right">Mermas</TableHead>
                    <TableHead className="text-right">Costo mermas</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {consumptionRows.map((c) => (
                    <TableRow key={c.name}>
                      <TableCell className="font-medium">{c.name}</TableCell>
                      <TableCell className="text-right">
                        {formatNumber(c.salesQty, 2)} {c.unit}
                      </TableCell>
                      <TableCell className="text-right">{formatCurrency(c.salesCost)}</TableCell>
                      <TableCell className="text-right text-red-600">
                        {formatNumber(c.wasteQty, 2)} {c.unit}
                      </TableCell>
                      <TableCell className="text-right font-medium text-red-600">
                        {formatCurrency(c.wasteCost)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
