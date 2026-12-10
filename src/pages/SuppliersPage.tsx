import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Search, Pencil, History, Power } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/services/api'
import { formatCurrency, formatDate } from '@/lib/formatters'
import type { Supplier } from '@/types/database'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const supplierSchema = z.object({
  name: z.string().min(2, 'El nombre del proveedor es obligatorio'),
  nit: z.string().optional(),
  phone: z.string().min(5, 'El teléfono es obligatorio'),
  address: z.string().optional(),
  email: z.string().email('Correo inválido').optional().or(z.literal('')),
  notes: z.string().optional(),
})

type SupplierForm = z.infer<typeof supplierSchema>

export function SuppliersPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [historySupplier, setHistorySupplier] = useState<Supplier | null>(null)

  const suppliersQuery = useQuery({ queryKey: ['suppliers'], queryFn: api.getSuppliers })
  const supplierPurchasesQuery = useQuery({
    queryKey: ['supplier-purchases', historySupplier?.id],
    queryFn: () => api.getPurchases({ supplierId: historySupplier!.id }),
    enabled: Boolean(historySupplier),
  })

  const form = useForm<SupplierForm>({
    resolver: zodResolver(supplierSchema),
    defaultValues: { name: '', nit: '', phone: '', address: '', email: '', notes: '' },
  })

  const openCreate = () => {
    setEditing(null)
    form.reset({ name: '', nit: '', phone: '', address: '', email: '', notes: '' })
    setModalOpen(true)
  }

  const openEdit = (sup: Supplier) => {
    setEditing(sup)
    form.reset({
      name: sup.name,
      nit: sup.nit ?? '',
      phone: sup.phone,
      address: sup.address ?? '',
      email: sup.email ?? '',
      notes: sup.notes ?? '',
    })
    setModalOpen(true)
  }

  const saveMutation = useMutation({
    mutationFn: (values: SupplierForm) => {
      const payload = {
        name: values.name.trim(),
        nit: values.nit?.trim() || undefined,
        phone: values.phone.trim(),
        address: values.address?.trim() || undefined,
        email: values.email?.trim() || undefined,
        notes: values.notes?.trim() || undefined,
      }
      return editing ? api.updateSupplier(editing.id, payload) : api.createSupplier(payload)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] })
      toast.success(editing ? 'Proveedor actualizado' : 'Proveedor registrado')
      setModalOpen(false)
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) => api.updateSupplier(id, { is_active }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] })
      toast.success('Estado del proveedor actualizado')
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (suppliersQuery.data ?? []).filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.nit ?? '').toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q),
    )
  }, [suppliersQuery.data, search])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Proveedores"
        description="Directorio de proveedores e historial de abastecimiento"
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Nuevo proveedor
          </Button>
        }
      />

      <Card>
        <CardContent className="p-4">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Buscar por nombre, NIT o teléfono..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Proveedor</TableHead>
                <TableHead>NIT</TableHead>
                <TableHead>Teléfono</TableHead>
                <TableHead>Dirección</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-slate-500">
                    No se encontraron proveedores.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <div className="font-medium text-slate-900">{s.name}</div>
                      {s.email && <div className="text-xs text-slate-500">{s.email}</div>}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-slate-600">{s.nit || '-'}</TableCell>
                    <TableCell>{s.phone}</TableCell>
                    <TableCell className="text-slate-600">{s.address || '-'}</TableCell>
                    <TableCell>
                      <Badge variant={s.is_active ? 'success' : 'secondary'}>
                        {s.is_active ? 'Activo' : 'Inactivo'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Historial de compras"
                          onClick={() => setHistorySupplier(s)}
                        >
                          <History className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Editar" onClick={() => openEdit(s)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title={s.is_active ? 'Desactivar' : 'Activar'}
                          onClick={() => toggleMutation.mutate({ id: s.id, is_active: !s.is_active })}
                        >
                          <Power className={`h-4 w-4 ${s.is_active ? 'text-orange-600' : 'text-emerald-600'}`} />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Modal Crear / Editar */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar proveedor' : 'Registrar proveedor'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Nombre o razón social *</Label>
                <Input {...form.register('name')} />
                {form.formState.errors.name && (
                  <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label>NIT (opcional)</Label>
                <Input {...form.register('nit')} />
              </div>
              <div className="space-y-1.5">
                <Label>Teléfono *</Label>
                <Input {...form.register('phone')} />
                {form.formState.errors.phone && (
                  <p className="text-xs text-destructive">{form.formState.errors.phone.message}</p>
                )}
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Correo electrónico (opcional)</Label>
                <Input type="email" {...form.register('email')} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Dirección</Label>
                <Input {...form.register('address')} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Observaciones</Label>
                <Textarea {...form.register('notes')} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Guardando...' : 'Guardar proveedor'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Historial de Compras */}
      <Dialog open={Boolean(historySupplier)} onOpenChange={(o) => !o && setHistorySupplier(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Compras realizadas a {historySupplier?.name}</DialogTitle>
            <DialogDescription>Teléfono: {historySupplier?.phone}</DialogDescription>
          </DialogHeader>
          <div className="max-h-96 overflow-y-auto rounded-md border border-slate-200">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nro. Compra</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Factura</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(supplierPurchasesQuery.data ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-6 text-center text-slate-500">
                      Sin compras registradas con este proveedor.
                    </TableCell>
                  </TableRow>
                ) : (
                  (supplierPurchasesQuery.data ?? []).map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs">{p.purchase_number}</TableCell>
                      <TableCell className="text-xs">{formatDate(p.purchase_date)}</TableCell>
                      <TableCell className="text-xs">{p.invoice_number || '-'}</TableCell>
                      <TableCell className="text-right font-semibold">{formatCurrency(p.total)}</TableCell>
                      <TableCell>
                        <Badge variant={p.status === 'confirmed' ? 'success' : 'destructive'}>
                          {p.status === 'confirmed' ? 'Confirmada' : 'Anulada'}
                        </Badge>
                      </TableCell>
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
