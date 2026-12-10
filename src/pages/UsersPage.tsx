import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Shield, Pencil, History } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/services/api'
import { formatDateTime } from '@/lib/formatters'
import type { Profile, RoleCode } from '@/types/database'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export function UsersPage() {
  const queryClient = useQueryClient()
  const [editingUser, setEditingUser] = useState<Profile | null>(null)
  const [roleCode, setRoleCode] = useState<RoleCode>('employee')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [isActive, setIsActive] = useState(true)

  const profilesQuery = useQuery({ queryKey: ['profiles'], queryFn: api.getProfiles })
  const rolesQuery = useQuery({ queryKey: ['roles'], queryFn: api.getRoles })
  const auditLogsQuery = useQuery({ queryKey: ['audit-logs'], queryFn: () => api.getAuditLogs(100) })

  const openEdit = (u: Profile) => {
    setEditingUser(u)
    setRoleCode(u.role?.code ?? 'employee')
    setFullName(u.full_name)
    setPhone(u.phone ?? '')
    setIsActive(u.is_active)
  }

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editingUser) throw new Error('Usuario no seleccionado')
      return api.adminUpdateUser({
        target_user_id: editingUser.id,
        role_code: roleCode,
        is_active: isActive,
        full_name: fullName.trim(),
        phone: phone.trim() || undefined,
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profiles'] })
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] })
      toast.success('Permisos y datos de usuario actualizados')
      setEditingUser(null)
    },
    onError: (err: Error) => toast.error(err.message),
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuarios, Roles y Seguridad"
        description="Administración de accesos protegida por políticas RLS en PostgreSQL"
      />

      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">Usuarios del establecimiento</TabsTrigger>
          <TabsTrigger value="roles">Matriz de roles</TabsTrigger>
          <TabsTrigger value="audit">Bitácora de auditoría</TabsTrigger>
        </TabsList>

        <TabsContent value="users" className="space-y-4">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Usuario</TableHead>
                    <TableHead>Correo</TableHead>
                    <TableHead>Teléfono</TableHead>
                    <TableHead>Rol asignado</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(profilesQuery.data ?? []).map((u) => (
                    <TableRow key={u.id}>
                      <TableCell className="font-medium text-slate-900">{u.full_name}</TableCell>
                      <TableCell className="text-slate-600">{u.email}</TableCell>
                      <TableCell className="text-slate-600">{u.phone || '-'}</TableCell>
                      <TableCell>
                        <Badge variant={u.role?.code === 'admin' ? 'default' : 'secondary'}>
                          {u.role?.name ?? 'Sin rol'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.is_active ? 'success' : 'destructive'}>
                          {u.is_active ? 'Activo' : 'Suspendido'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(u)}>
                          <Pencil className="h-4 w-4" />
                          Gestionar
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          <p className="text-xs text-slate-500">
            Para agregar nuevos colaboradores, pídales que creen su cuenta en la pantalla de registro; luego asigne aquí
            su rol definitivo (Administrador, Encargado de inventario o Empleado).
          </p>
        </TabsContent>

        <TabsContent value="roles">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {(rolesQuery.data ?? []).map((role) => (
              <Card key={role.id}>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <Shield className="h-5 w-5 text-primary" />
                    <CardTitle>{role.name}</CardTitle>
                  </div>
                  <CardDescription>{role.description}</CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-slate-600">
                  <span className="font-mono text-[11px] text-slate-400">Código RLS: {role.code}</span>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="audit">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-5 w-5 text-primary" />
                Registro de acciones críticas
              </CardTitle>
              <CardDescription>Últimos 100 eventos registrados automáticamente por PostgreSQL</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Usuario</TableHead>
                    <TableHead>Acción</TableHead>
                    <TableHead>Entidad</TableHead>
                    <TableHead>Detalle</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(auditLogsQuery.data ?? []).map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-xs text-slate-500">{formatDateTime(log.created_at)}</TableCell>
                      <TableCell className="font-medium">{log.user?.full_name ?? 'Sistema'}</TableCell>
                      <TableCell className="font-mono text-xs">{log.action}</TableCell>
                      <TableCell className="text-xs text-slate-600">{log.entity_type}</TableCell>
                      <TableCell className="text-xs text-slate-700">{log.details || '-'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(editingUser)} onOpenChange={(o) => !o && setEditingUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Gestionar usuario: {editingUser?.full_name}</DialogTitle>
            <DialogDescription>{editingUser?.email}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Nombre completo</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Teléfono</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Rol del sistema</Label>
              <Select value={roleCode} onValueChange={(v) => setRoleCode(v as RoleCode)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Administrador</SelectItem>
                  <SelectItem value="inventory_manager">Encargado de inventario</SelectItem>
                  <SelectItem value="employee">Empleado</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={isActive} onCheckedChange={setIsActive} />
              <span className="text-sm text-slate-700">Usuario activo con acceso al sistema</span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingUser(null)}>
              Cancelar
            </Button>
            <Button onClick={() => updateMutation.mutate()} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
