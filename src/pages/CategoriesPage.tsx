import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Pencil, Power } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/services/api'
import { formatDate } from '@/lib/formatters'
import type { Category } from '@/types/database'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const categorySchema = z.object({
  name: z.string().min(2, 'El nombre es obligatorio'),
  description: z.string().optional(),
  color: z.string().min(4),
})

type CategoryForm = z.infer<typeof categorySchema>

const PRESET_COLORS = ['#14532d', '#15803d', '#991b1b', '#b45309', '#0369a1', '#be123c', '#475569']

export function CategoriesPage() {
  const queryClient = useQueryClient()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)

  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: api.getCategories })

  const form = useForm<CategoryForm>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: '', description: '', color: '#14532d' },
  })

  const openCreate = () => {
    setEditing(null)
    form.reset({ name: '', description: '', color: '#14532d' })
    setModalOpen(true)
  }

  const openEdit = (cat: Category) => {
    setEditing(cat)
    form.reset({ name: cat.name, description: cat.description ?? '', color: cat.color })
    setModalOpen(true)
  }

  const saveMutation = useMutation({
    mutationFn: (values: CategoryForm) =>
      editing
        ? api.updateCategory(editing.id, {
            name: values.name.trim(),
            description: values.description?.trim() || null,
            color: values.color,
          })
        : api.createCategory({
            name: values.name.trim(),
            description: values.description?.trim() || undefined,
            color: values.color,
          }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] })
      toast.success(editing ? 'Categoría actualizada' : 'Categoría creada')
      setModalOpen(false)
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) => api.updateCategory(id, { is_active }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] })
      toast.success('Estado de categoría actualizado')
    },
    onError: (err: Error) => toast.error(err.message),
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categorías de Inventario"
        description="Clasificación de insumos, ingredientes y bebidas del establecimiento"
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Nueva categoría
          </Button>
        }
      />

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Color</TableHead>
                <TableHead>Nombre</TableHead>
                <TableHead>Descripción</TableHead>
                <TableHead>Creación</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(categoriesQuery.data ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-slate-500">
                    No existen categorías registradas.
                  </TableCell>
                </TableRow>
              ) : (
                (categoriesQuery.data ?? []).map((cat) => (
                  <TableRow key={cat.id}>
                    <TableCell>
                      <span
                        className="inline-block h-4 w-4 rounded-full border border-slate-200"
                        style={{ backgroundColor: cat.color }}
                      />
                    </TableCell>
                    <TableCell className="font-medium text-slate-900">{cat.name}</TableCell>
                    <TableCell className="text-slate-600">{cat.description || '-'}</TableCell>
                    <TableCell className="text-xs text-slate-500">{formatDate(cat.created_at)}</TableCell>
                    <TableCell>
                      <Badge variant={cat.is_active ? 'success' : 'secondary'}>
                        {cat.is_active ? 'Activa' : 'Inactiva'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" onClick={() => openEdit(cat)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => toggleMutation.mutate({ id: cat.id, is_active: !cat.is_active })}
                        >
                          <Power className={`h-4 w-4 ${cat.is_active ? 'text-orange-600' : 'text-emerald-600'}`} />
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

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar categoría' : 'Nueva categoría'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Nombre *</Label>
              <Input placeholder="Ej. Carnes, Panadería, Verduras..." {...form.register('name')} />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Descripción</Label>
              <Textarea placeholder="Uso o tipo de productos incluidos..." {...form.register('description')} />
            </div>

            <div className="space-y-2">
              <Label>Color identificador</Label>
              <div className="flex flex-wrap gap-2">
                {PRESET_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => form.setValue('color', color)}
                    className={`h-7 w-7 rounded-full border-2 transition-transform ${
                      form.watch('color') === color ? 'scale-110 border-slate-900' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Guardando...' : 'Guardar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
