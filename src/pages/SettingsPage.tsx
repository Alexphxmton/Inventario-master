import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Save, Building2, Globe, Database } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/services/api'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'

export function SettingsPage() {
  const queryClient = useQueryClient()
  const settingsQuery = useQuery({ queryKey: ['business-settings'], queryFn: api.getBusinessSettings })

  const [businessName, setBusinessName] = useState('')
  const [legalName, setLegalName] = useState('')
  const [nit, setNit] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [lowStockAlert, setLowStockAlert] = useState(true)

  useEffect(() => {
    if (settingsQuery.data) {
      setBusinessName(settingsQuery.data.business_name)
      setLegalName(settingsQuery.data.legal_name ?? '')
      setNit(settingsQuery.data.nit ?? '')
      setPhone(settingsQuery.data.phone ?? '')
      setEmail(settingsQuery.data.email ?? '')
      setAddress(settingsQuery.data.address ?? '')
      setLowStockAlert(settingsQuery.data.low_stock_alert_enabled)
    }
  }, [settingsQuery.data])

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!settingsQuery.data) throw new Error('Configuración no cargada')
      return api.updateBusinessSettings(settingsQuery.data.id, {
        business_name: businessName.trim(),
        legal_name: legalName.trim() || null,
        nit: nit.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        low_stock_alert_enabled: lowStockAlert,
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['business-settings'] })
      toast.success('Configuración del establecimiento guardada')
    },
    onError: (err: Error) => toast.error(err.message),
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configuración del Sistema"
        description="Parámetros del local comercial, formato regional y políticas operativas"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" />
              Datos del establecimiento
            </CardTitle>
            <CardDescription>Información general utilizada en reportes y comprobantes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Nombre comercial *</Label>
                <Input value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Razón social</Label>
                <Input value={legalName} onChange={(e) => setLegalName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>NIT</Label>
                <Input value={nit} onChange={(e) => setNit(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Teléfono</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Correo de contacto</Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Dirección</Label>
                <Input value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="text-sm font-medium text-slate-900">Alertas de stock bajo</p>
                <p className="text-xs text-slate-500">Destacar productos cuando igualen o bajen de su stock mínimo</p>
              </div>
              <Switch checked={lowStockAlert} onCheckedChange={setLowStockAlert} />
            </div>

            <div className="flex justify-end">
              <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                <Save className="h-4 w-4" />
                {saveMutation.isPending ? 'Guardando...' : 'Guardar configuración'}
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Globe className="h-5 w-5 text-primary" />
                Configuración regional y unidades
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Moneda:</span>
                <Badge variant="outline">{settingsQuery.data?.currency ?? 'Bs'} (Bolivianos)</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Zona horaria:</span>
                <Badge variant="outline">{settingsQuery.data?.timezone ?? 'America/La_Paz'}</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Formato de fecha:</span>
                <Badge variant="outline">{settingsQuery.data?.date_format ?? 'DD/MM/YYYY'}</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Stock negativo:</span>
                <Badge variant="destructive">Bloqueado en PostgreSQL</Badge>
              </div>
              <div className="pt-2">
                <span className="block text-xs font-medium text-slate-500">Unidades habilitadas:</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(settingsQuery.data?.default_units ?? ['unidad', 'kg', 'g', 'l', 'ml', 'paquete']).map((u) => (
                    <Badge key={u} variant="secondary">
                      {u}
                    </Badge>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="h-5 w-5 text-primary" />
                Datos de prueba y producción
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-slate-600">
              <p>
                Los datos de demostración están separados de las migraciones principales en{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">supabase/seed_demo.sql</code>.
              </p>
              <p>
                Para iniciar operaciones reales tras evaluar el sistema, ejecute{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">supabase/reset_to_production.sql</code>{' '}
                en Supabase SQL Editor y cargue su catálogo real.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
