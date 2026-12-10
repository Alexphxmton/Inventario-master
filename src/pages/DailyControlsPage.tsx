import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ClipboardList, Plus, Save, Check, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { supabase } from '@/lib/supabase'
import { formatCurrency, formatDate, getTodayInputDate } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import type { Product } from '@/types/database'

type DailyControl = { id: string; control_date: string; status: 'draft' | 'confirmed'; created_at: string }
type DailyItem = {
  id: string; control_id: string; product_id: string; product_name: string; unit: string
  advance_quantity: number; increase_quantity: number; night_quantity: number; applied_unit_price: number | null
  available_quantity: number; taken_quantity: number; total_amount: number | null
}
type DraftValues = Pick<DailyItem, 'advance_quantity' | 'increase_quantity' | 'night_quantity' | 'applied_unit_price'>

export function DailyControlsPage() {
  const { profile, roleCode } = useAuth()
  const client = useQueryClient()
  const [date, setDate] = useState(getTodayInputDate())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, DraftValues>>({})

  const controlsQuery = useQuery({
    queryKey: ['daily-controls'],
    queryFn: async () => {
      const { data, error } = await supabase.from('daily_controls').select('*').order('control_date', { ascending: false })
      if (error) throw error
      return data as DailyControl[]
    },
  })
  const productsQuery = useQuery({
    queryKey: ['daily-control-products'],
    queryFn: async () => {
      const { data, error } = await supabase.from('products').select('id,name,unit').eq('is_active', true).order('name')
      if (error) throw error
      return data as Pick<Product, 'id' | 'name' | 'unit'>[]
    },
  })
  const controls = controlsQuery.data ?? []
  const selected = controls.find((c) => c.id === selectedId) ?? controls[0] ?? null
  const itemsQuery = useQuery({
    queryKey: ['daily-control-items', selected?.id],
    enabled: Boolean(selected?.id),
    queryFn: async () => {
      const { data, error } = await supabase.from('daily_control_items').select('*').eq('control_id', selected!.id).order('product_name')
      if (error) throw error
      const rows = data as DailyItem[]
      setDrafts(Object.fromEntries(rows.map((row) => [row.id, {
        advance_quantity: row.advance_quantity, increase_quantity: row.increase_quantity,
        night_quantity: row.night_quantity, applied_unit_price: row.applied_unit_price,
      }])))
      return rows
    },
  })
  const items = itemsQuery.data ?? []
  const pendingCount = items.filter((i) => drafts[i.id]?.applied_unit_price === null || drafts[i.id]?.applied_unit_price === undefined || !Number.isFinite(Number(drafts[i.id]?.applied_unit_price)) || Number(drafts[i.id]?.applied_unit_price) < 0).length
  const economicTotal = useMemo(() => items.reduce((sum, i) => {
    const value = drafts[i.id]
    if (!value || value.applied_unit_price === null || !Number.isFinite(Number(value.applied_unit_price))) return sum
    return sum + (Number(value.advance_quantity) + Number(value.increase_quantity) - Number(value.night_quantity)) * Number(value.applied_unit_price)
  }, 0), [items, drafts])

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!profile) throw new Error('No se encontró el perfil del usuario.')
      if (!productsQuery.data?.length) throw new Error('No hay productos activos para agregar al control.')
      const { data: control, error } = await supabase.from('daily_controls').insert({ branch_id: profile.branch_id, control_date: date, created_by: profile.id }).select().single()
      if (error) throw error
      const { error: itemError } = await supabase.from('daily_control_items').insert(productsQuery.data.map((product) => ({
        control_id: control.id, product_id: product.id, product_name: product.name, unit: product.unit,
      })))
      if (itemError) {
        await supabase.from('daily_controls').delete().eq('id', control.id)
        throw itemError
      }
      return control as DailyControl
    },
    onSuccess: async (control) => { setSelectedId(control.id); await client.invalidateQueries({ queryKey: ['daily-controls'] }); toast.success('Borrador diario creado') },
    onError: (error: Error) => toast.error(error.message),
  })
  const saveMutation = useMutation({
    mutationFn: async () => {
      for (const item of items) {
        const value = drafts[item.id]
        if (!value) continue
        const { error } = await supabase.from('daily_control_items').update({
          advance_quantity: Number(value.advance_quantity), increase_quantity: Number(value.increase_quantity),
          night_quantity: Number(value.night_quantity), applied_unit_price: value.applied_unit_price === null || value.applied_unit_price === undefined || value.applied_unit_price === ('' as unknown as number) ? null : Number(value.applied_unit_price),
        }).eq('id', item.id)
        if (error) throw error
      }
    },
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ['daily-control-items', selected?.id] }); toast.success('Control guardado') },
    onError: (error: Error) => toast.error(error.message),
  })
  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!selected) return
      const { error } = await supabase.rpc('confirm_daily_control', { p_control_id: selected.id })
      if (error) throw error
    },
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ['daily-controls'] }); await client.invalidateQueries({ queryKey: ['daily-control-items', selected?.id] }); toast.success('Control confirmado') },
    onError: (error: Error) => toast.error(error.message),
  })
  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!selected || selected.status !== 'draft') throw new Error('Solo se pueden eliminar borradores.')
      const { error } = await supabase.from('daily_controls').delete().eq('id', selected.id)
      if (error) throw error
    },
    onSuccess: async () => {
      setSelectedId(null)
      await client.invalidateQueries({ queryKey: ['daily-controls'] })
      toast.success('Borrador eliminado')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  function setValue(id: string, key: keyof DraftValues, raw: string) {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], [key]: raw === '' && key === 'applied_unit_price' ? null : raw === '' ? 0 : Number(raw) } as DraftValues }))
  }
  const canEdit = selected?.status === 'draft'

  return <div className="space-y-6">
    <PageHeader title="Control diario" description="Registre cantidades y el precio unitario que el establecimiento decida aplicar en cada jornada." actions={
      <div className="flex items-center gap-2"><Input aria-label="Fecha del control" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-auto" />
        <Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending}><Plus className="mr-2 h-4 w-4" />Nuevo borrador</Button></div>
    } />
    <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
      <section className="rounded-lg border bg-white p-3">
        <h2 className="mb-2 px-2 text-sm font-semibold text-slate-800">Jornadas</h2>
        {controls.length === 0 ? <p className="p-3 text-sm text-slate-500">Aún no hay controles.</p> : controls.map((control) => <button key={control.id} onClick={() => setSelectedId(control.id)} className={`mb-1 flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm ${selected?.id === control.id ? 'bg-emerald-50 text-emerald-900' : 'hover:bg-slate-50'}`}>
          <span>{formatDate(control.control_date)}</span><Badge variant={control.status === 'draft' ? 'warning' : 'success'}>{control.status === 'draft' ? 'Borrador' : 'Confirmado'}</Badge>
        </button>)}
      </section>
      <section className="min-w-0 rounded-lg border bg-white">
        {!selected ? <div className="flex min-h-64 flex-col items-center justify-center gap-2 p-8 text-center text-slate-500"><ClipboardList className="h-8 w-8" /><p>Cree un borrador para comenzar el control de una jornada.</p></div> : <>
          <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-semibold text-slate-900">Jornada {formatDate(selected.control_date)}</h2><p className="text-xs text-slate-500">El precio aplicado es independiente del catálogo y se conserva en esta jornada.</p></div>
            <div className="flex gap-2">
              {canEdit && <><Button variant="outline" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}><Save className="mr-2 h-4 w-4" />Guardar borrador</Button><Button onClick={async () => { try { await saveMutation.mutateAsync(); await confirmMutation.mutateAsync() } catch { /* El error ya se informa desde la mutación correspondiente. */ } }} disabled={pendingCount > 0 || saveMutation.isPending || confirmMutation.isPending}><Check className="mr-2 h-4 w-4" />Confirmar</Button></>}
              {canEdit && roleCode === 'admin' && <Button variant="destructive" onClick={() => { if (window.confirm('¿Eliminar este borrador y todos sus productos? Esta acción no se puede deshacer.')) deleteMutation.mutate() }} disabled={deleteMutation.isPending}><Trash2 className="mr-2 h-4 w-4" />Eliminar borrador</Button>}
            </div>
          </div>
          {canEdit && pendingCount > 0 && <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">{pendingCount} producto(s) tienen PRECIO UNITARIO APLICADO pendiente. Complete todos los precios para habilitar la confirmación.</p>}
          <Table><TableHeader><TableRow><TableHead>Producto</TableHead><TableHead>Adelanto</TableHead><TableHead>Aumento</TableHead><TableHead>Disponible</TableHead><TableHead>Turno noche</TableHead><TableHead>Sacamos</TableHead><TableHead>PRECIO UNITARIO APLICADO</TableHead><TableHead>Saldo total</TableHead></TableRow></TableHeader>
            <TableBody>{items.map((item) => { const d = drafts[item.id] ?? item; const available = Number(d.advance_quantity) + Number(d.increase_quantity); const taken = available - Number(d.night_quantity); const price = d.applied_unit_price; const valid = price !== null && price !== undefined && Number.isFinite(Number(price)) && Number(price) >= 0
              return <TableRow key={item.id}><TableCell className="font-medium">{item.product_name}<span className="ml-1 text-xs text-slate-400">({item.unit})</span></TableCell>
                {(['advance_quantity', 'increase_quantity'] as const).map((key) => <TableCell key={key}>{canEdit ? <Input className="w-24" type="number" min="0" step="0.0001" value={d[key]} onChange={(e) => setValue(item.id, key, e.target.value)} /> : d[key]}</TableCell>)}
                <TableCell>{available}</TableCell>{canEdit ? <TableCell><Input className="w-24" type="number" min="0" step="0.0001" value={d.night_quantity} onChange={(e) => setValue(item.id, 'night_quantity', e.target.value)} /></TableCell> : <TableCell>{d.night_quantity}</TableCell>}
                <TableCell>{taken}</TableCell><TableCell>{canEdit ? <Input className="w-32" aria-label={`Precio unitario aplicado para ${item.product_name}`} type="number" min="0" step="0.0001" placeholder="Pendiente" value={price ?? ''} onChange={(e) => setValue(item.id, 'applied_unit_price', e.target.value)} /> : valid ? formatCurrency(Number(price)) : <Badge variant="warning">Pendiente</Badge>}</TableCell>
                <TableCell>{valid ? formatCurrency(taken * Number(price)) : <Badge variant="warning">Pendiente</Badge>}</TableCell></TableRow>
            })}</TableBody></Table>
          <div className="flex flex-col gap-1 border-t bg-slate-50 p-4 text-right"><span className="text-xs text-slate-500">{selected.status === 'confirmed' || pendingCount === 0 ? 'TOTAL ECONÓMICO GENERAL' : 'TOTAL ECONÓMICO GENERAL pendiente de precios'}</span><strong className="text-lg text-slate-900">{pendingCount === 0 ? formatCurrency(economicTotal) : '—'}</strong></div>
        </>}
      </section>
    </div>
  </div>
}
