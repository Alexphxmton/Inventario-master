import { useQuery } from '@tanstack/react-query'
import {
  Package,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ShoppingBag,
  Receipt,
  Flame,
  Wallet,
  RefreshCw,
} from 'lucide-react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LineChart,
  Line,
} from 'recharts'
import { api } from '@/services/api'
import { formatCurrency, formatDateTime, formatNumber } from '@/lib/formatters'
import { PageHeader } from '@/components/shared/PageHeader'
import { StatCard } from '@/components/shared/StatCard'
import { MovementTypeBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export function DashboardPage() {
  const metricsQuery = useQuery({
    queryKey: ['dashboard-metrics'],
    queryFn: () => api.getDashboardMetrics(),
  })

  const recentMovementsQuery = useQuery({
    queryKey: ['recent-movements'],
    queryFn: () => api.getRecentMovements(10),
  })

  const metrics = metricsQuery.data
  const kpis = metrics?.kpis

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard General"
        description="Indicadores reales de inventario, compras, ventas y consumo del establecimiento"
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              metricsQuery.refetch()
              recentMovementsQuery.refetch()
            }}
            disabled={metricsQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${metricsQuery.isFetching ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>
        }
      />

      {metricsQuery.isError && (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="p-4 text-sm text-red-800">
            Error cargando métricas del dashboard: {(metricsQuery.error as Error).message}
          </CardContent>
        </Card>
      )}

      {/* 8 Indicadores Principales */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Ingredientes registrados"
          value={kpis ? kpis.total_ingredients : '...'}
          subtitle="Productos activos en catálogo"
          icon={<Package className="h-5 w-5" />}
        />
        <StatCard
          title="Stock disponible"
          value={kpis ? kpis.available_stock_count : '...'}
          subtitle="Sobre el nivel mínimo"
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Stock bajo"
          value={kpis ? kpis.low_stock_count : '...'}
          subtitle="Requieren reposición pronta"
          icon={<AlertTriangle className="h-5 w-5" />}
          tone="warning"
        />
        <StatCard
          title="Productos agotados"
          value={kpis ? kpis.out_of_stock_count : '...'}
          subtitle="Existencia en cero"
          icon={<XCircle className="h-5 w-5" />}
          tone="destructive"
        />
        <StatCard
          title="Compras del mes"
          value={kpis ? formatCurrency(kpis.month_purchases_total) : '...'}
          subtitle={kpis ? `${kpis.month_purchases_count} compras confirmadas` : ''}
          icon={<ShoppingBag className="h-5 w-5" />}
        />
        <StatCard
          title="Ventas del mes"
          value={kpis ? formatCurrency(kpis.month_sales_total) : '...'}
          subtitle={kpis ? `${kpis.month_sales_count} ventas registradas (ingresos brutos)` : ''}
          icon={<Receipt className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Consumo de ingredientes"
          value={kpis ? formatCurrency(kpis.month_consumption_cost) : '...'}
          subtitle="Costo de ingredientes usados en ventas del mes"
          icon={<Flame className="h-5 w-5" />}
          tone="warning"
        />
        <StatCard
          title="Valor del inventario"
          value={kpis ? formatCurrency(kpis.inventory_value) : '...'}
          subtitle="Valorizado al costo promedio"
          icon={<Wallet className="h-5 w-5" />}
        />
      </div>

      {/* Gráficos principales */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Compras y ventas por mes</CardTitle>
            <CardDescription>Comparativa mensual de ingresos por ventas y egresos por compras (Bs)</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics?.monthly_series ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(value: number) => formatCurrency(value)} />
                <Legend />
                <Bar dataKey="purchases" name="Compras (Bs)" fill="#ea580c" radius={[4, 4, 0, 0]} />
                <Bar dataKey="sales" name="Ventas (Bs)" fill="#14532d" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Evolución de movimientos (14 días)</CardTitle>
            <CardDescription>Cantidad diaria de entradas y salidas registradas en Kardex</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={metrics?.movement_evolution ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="entries" name="Entradas" stroke="#16a34a" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="exits" name="Salidas" stroke="#dc2626" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Productos más vendidos (30 días)</CardTitle>
            <CardDescription>Unidades vendidas por producto del menú</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {(metrics?.top_products?.length ?? 0) === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                Aún no hay ventas registradas en los últimos 30 días.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics?.top_products ?? []} layout="vertical" margin={{ left: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 12 }} />
                  <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="quantity" name="Unidades vendidas" fill="#14532d" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ingredientes con mayor consumo (30 días)</CardTitle>
            <CardDescription>Costo acumulado de consumo por ventas (Bs)</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {(metrics?.top_ingredients?.length ?? 0) === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                Aún no hay consumo de ingredientes registrado en los últimos 30 días.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics?.top_ingredients ?? []} layout="vertical" margin={{ left: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 12 }} />
                  <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value: number) => formatCurrency(value)} />
                  <Bar dataKey="cost" name="Costo consumido (Bs)" fill="#16a34a" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Actividad reciente */}
      <Card>
        <CardHeader>
          <CardTitle>Actividad reciente de inventario</CardTitle>
          <CardDescription>Últimos movimientos de compras, ventas, ajustes, mermas y anulaciones</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha y hora</TableHead>
                <TableHead>Producto</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead>Documento</TableHead>
                <TableHead>Responsable</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(recentMovementsQuery.data ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-slate-500">
                    No existen movimientos registrados todavía.
                  </TableCell>
                </TableRow>
              ) : (
                (recentMovementsQuery.data ?? []).map((mov) => (
                  <TableRow key={mov.id}>
                    <TableCell className="whitespace-nowrap text-xs text-slate-500">
                      {formatDateTime(mov.created_at)}
                    </TableCell>
                    <TableCell className="font-medium text-slate-900">
                      {mov.product?.name ?? 'Producto'}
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
                    <TableCell className="font-mono text-xs text-slate-600">
                      {mov.reference_code ?? '-'}
                    </TableCell>
                    <TableCell className="text-slate-600">{mov.creator?.full_name ?? '-'}</TableCell>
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
