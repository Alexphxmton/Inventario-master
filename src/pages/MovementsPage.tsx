import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Download } from 'lucide-react'
import { api } from '@/services/api'
import { exportToExcel } from '@/services/reportExport'
import { formatDateTime, formatNumber, formatStock } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { PageHeader } from '@/components/shared/PageHeader'
import { getMovementTypeLabel, MovementTypeBadge } from '@/components/shared/StatusBadge'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export function MovementsPage() {
  const { can } = useAuth()
  const [searchParams] = useSearchParams()
  const [productId, setProductId] = useState(searchParams.get('product') || 'all')
  const [categoryId, setCategoryId] = useState('all')
  const [movementType, setMovementType] = useState('all')
  const [userId, setUserId] = useState('all')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const productsQuery = useQuery({ queryKey: ['products'], queryFn: api.getProducts })
  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: api.getCategories })
  const profilesQuery = useQuery({
    queryKey: ['profiles'],
    queryFn: api.getProfiles,
    enabled: can('create_purchases') || can('manage_users'),
  })

  const movementsQuery = useQuery({
    queryKey: ['movements', productId, categoryId, movementType, userId, startDate, endDate],
    queryFn: () =>
      api.getMovements({
        productId,
        categoryId,
        movementType,
        userId,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      }),
  })

  const handleExport = () => {
    const rows = (movementsQuery.data ?? []).map((m) => ({
      fecha: formatDateTime(m.created_at),
      producto: m.product?.name ?? '',
      tipo: getMovementTypeLabel(m.movement_type),
      cantidad: `${m.direction === 'in' ? '+' : '-'}${m.display_quantity} ${m.display_unit}`,
      stock_nuevo: m.product ? formatStock(m.new_stock_base, m.product.unit) : String(m.new_stock_base),
      documento: m.reference_code ?? '',
      responsable: m.creator?.full_name ?? '',
      observaciones: m.notes ?? '',
    }))
    exportToExcel({
      filename: 'movimientos_inventario',
      sheetName: 'Movimientos',
      columns: [
        { header: 'Fecha y hora', key: 'fecha' },
        { header: 'Producto', key: 'producto' },
        { header: 'Tipo de movimiento', key: 'tipo' },
        { header: 'Cantidad', key: 'cantidad' },
        { header: 'Stock resultante', key: 'stock_nuevo' },
        { header: 'Documento', key: 'documento' },
        { header: 'Responsable', key: 'responsable' },
        { header: 'Observaciones', key: 'observaciones' },
      ],
      rows,
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Movimientos de Inventario (Kardex)"
        description="Historial completo e inmutable de entradas, salidas, ajustes, mermas y anulaciones"
        actions={
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="h-4 w-4" />
            Exportar Excel
          </Button>
        }
      />

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="space-y-1">
            <Label className="text-xs">Producto</Label>
            <Select value={productId} onValueChange={setProductId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                {(productsQuery.data ?? []).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Categoría</Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {(categoriesQuery.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Tipo de movimiento</Label>
            <Select value={movementType} onValueChange={setMovementType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="purchase_in">Entrada por compra</SelectItem>
                <SelectItem value="sale_out">Salida por venta</SelectItem>
                <SelectItem value="adjustment_in">Ajuste positivo</SelectItem>
                <SelectItem value="adjustment_out">Ajuste negativo</SelectItem>
                <SelectItem value="waste_out">Merma / desperdicio</SelectItem>
                <SelectItem value="return_in">Devolución</SelectItem>
                <SelectItem value="purchase_cancel_out">Anulación de compra</SelectItem>
                <SelectItem value="sale_cancel_in">Anulación de venta</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Usuario</Label>
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                {(profilesQuery.data ?? []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Fecha inicial</Label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Fecha final</Label>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha y hora</TableHead>
                <TableHead>Producto</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead className="text-right">Stock resultante</TableHead>
                <TableHead>Documento</TableHead>
                <TableHead>Responsable</TableHead>
                <TableHead>Observaciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(movementsQuery.data ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-slate-500">
                    No existen movimientos con los filtros aplicados.
                  </TableCell>
                </TableRow>
              ) : (
                (movementsQuery.data ?? []).map((mov) => (
                  <TableRow key={mov.id}>
                    <TableCell className="whitespace-nowrap text-xs text-slate-500">
                      {formatDateTime(mov.created_at)}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-slate-900">{mov.product?.name ?? '-'}</div>
                      <div className="text-[11px] text-slate-500">{mov.product?.category?.name}</div>
                    </TableCell>
                    <TableCell>
                      <MovementTypeBadge type={mov.movement_type} />
                    </TableCell>
                    <TableCell
                      className={`text-right font-semibold ${
                        mov.direction === 'in' ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {mov.direction === 'in' ? '+' : '-'}
                      {formatNumber(mov.display_quantity, 3)} {mov.display_unit}
                    </TableCell>
                    <TableCell className="text-right text-slate-600">
                      {mov.product ? formatStock(mov.new_stock_base, mov.product.unit) : mov.new_stock_base}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-slate-600">{mov.reference_code ?? '-'}</TableCell>
                    <TableCell className="text-slate-600">{mov.creator?.full_name ?? '-'}</TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-slate-500">{mov.notes || '-'}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
