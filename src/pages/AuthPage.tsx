import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { UtensilsCrossed, ShieldAlert, Lock, Mail, User, Phone, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { isSupabaseConfigured } from '@/lib/supabase'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

const loginSchema = z.object({
  email: z.string().email('Ingrese un correo electrónico válido'),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
})

const registerSchema = z.object({
  fullName: z.string().min(3, 'Ingrese su nombre completo'),
  phone: z.string().optional(),
  email: z.string().email('Ingrese un correo electrónico válido'),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
})

type LoginFormValues = z.infer<typeof loginSchema>
type RegisterFormValues = z.infer<typeof registerSchema>

export function AuthPage() {
  const { signIn, signUp } = useAuth()
  const [submitting, setSubmitting] = useState(false)
  const [confirmationSent, setConfirmationSent] = useState(false)

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  const registerForm = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', phone: '', email: '', password: '' },
  })

  const onLogin = async (values: LoginFormValues) => {
    setSubmitting(true)
    const { error } = await signIn(values.email, values.password)
    setSubmitting(false)
    if (error) {
      toast.error(`Error al iniciar sesión: ${error}`)
      return
    }
    toast.success('Sesión iniciada correctamente')
  }

  const onRegister = async (values: RegisterFormValues) => {
    setSubmitting(true)
    const { error, needsConfirmation } = await signUp(values)
    setSubmitting(false)
    if (error) {
      toast.error(`No se pudo registrar la cuenta: ${error}`)
      return
    }
    if (needsConfirmation) {
      setConfirmationSent(true)
      toast.success('Cuenta creada. Revise su correo para confirmar el acceso.')
    } else {
      toast.success('Cuenta creada e ingresada correctamente')
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <Card className="w-full max-w-xl border-orange-200">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <CardTitle>Configuración de Supabase requerida</CardTitle>
                <CardDescription>
                  No se detectaron las variables de entorno de conexión a la base de datos.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-slate-700">
            <p>
              Para conectar Inventario Master a su base de datos real de PostgreSQL en Supabase, cree un archivo{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">.env</code> en la raíz del proyecto
              a partir de <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">.env.example</code>:
            </p>
            <pre className="overflow-x-auto rounded-md bg-slate-900 p-4 text-xs text-emerald-300">
              {`VITE_SUPABASE_URL=https://tu-proyecto.supabase.co\nVITE_SUPABASE_ANON_KEY=tu_clave_anon_publica`}
            </pre>
            <ol className="list-decimal space-y-1.5 pl-5 text-slate-600">
              <li>Ejecute las migraciones SQL de <code className="font-mono text-xs">supabase/migrations/</code> en su proyecto Supabase.</li>
              <li>Configure las variables anteriores en <code className="font-mono text-xs">.env</code> y reinicie el servidor Vite.</li>
              <li>Cree su primer usuario Administrador desde la pantalla de registro.</li>
            </ol>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#14532d] text-white shadow-sm">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">Inventario Master</h1>
          <p className="mt-1 text-sm text-slate-500">
            Sistema profesional de gestión de inventario para comida rápida
          </p>
        </div>

        <Card>
          <CardContent className="pt-6">
            <Tabs defaultValue="login">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="login">Iniciar sesión</TabsTrigger>
                <TabsTrigger value="register">Crear cuenta</TabsTrigger>
              </TabsList>

              <TabsContent value="login" className="space-y-4">
                <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="login-email">Correo electrónico</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <Input
                        id="login-email"
                        type="email"
                        placeholder="usuario@local.com"
                        className="pl-9"
                        {...loginForm.register('email')}
                      />
                    </div>
                    {loginForm.formState.errors.email && (
                      <p className="text-xs text-destructive">{loginForm.formState.errors.email.message}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="login-password">Contraseña</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <Input
                        id="login-password"
                        type="password"
                        placeholder="••••••••"
                        className="pl-9"
                        {...loginForm.register('password')}
                      />
                    </div>
                    {loginForm.formState.errors.password && (
                      <p className="text-xs text-destructive">{loginForm.formState.errors.password.message}</p>
                    )}
                  </div>

                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? 'Ingresando...' : 'Ingresar al sistema'}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="register" className="space-y-4">
                {confirmationSent ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                    <div className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                      Registro recibido
                    </div>
                    <p className="mt-1 text-emerald-800">
                      Revise su bandeja de entrada para confirmar su correo y luego inicie sesión.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={registerForm.handleSubmit(onRegister)} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-name">Nombre completo</Label>
                      <div className="relative">
                        <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                        <Input id="reg-name" placeholder="Ej. Carlos Mendoza" className="pl-9" {...registerForm.register('fullName')} />
                      </div>
                      {registerForm.formState.errors.fullName && (
                        <p className="text-xs text-destructive">{registerForm.formState.errors.fullName.message}</p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="reg-phone">Teléfono (opcional)</Label>
                      <div className="relative">
                        <Phone className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                        <Input id="reg-phone" placeholder="70000000" className="pl-9" {...registerForm.register('phone')} />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="reg-email">Correo electrónico</Label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                        <Input
                          id="reg-email"
                          type="email"
                          placeholder="admin@local.com"
                          className="pl-9"
                          {...registerForm.register('email')}
                        />
                      </div>
                      {registerForm.formState.errors.email && (
                        <p className="text-xs text-destructive">{registerForm.formState.errors.email.message}</p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="reg-password">Contraseña</Label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                        <Input
                          id="reg-password"
                          type="password"
                          placeholder="Mínimo 6 caracteres"
                          className="pl-9"
                          {...registerForm.register('password')}
                        />
                      </div>
                      {registerForm.formState.errors.password && (
                        <p className="text-xs text-destructive">{registerForm.formState.errors.password.message}</p>
                      )}
                    </div>

                    <p className="rounded-md bg-slate-50 p-2.5 text-xs text-slate-600">
                      Nota: El primer usuario registrado en el sistema recibe automáticamente el rol de{' '}
                      <strong>Administrador</strong>. Los siguientes usuarios inician como <strong>Empleado</strong>.
                    </p>

                    <Button type="submit" className="w-full" disabled={submitting}>
                      {submitting ? 'Registrando...' : 'Crear cuenta'}
                    </Button>
                  </form>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
