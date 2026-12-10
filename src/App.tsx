import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { AuthProvider, useAuth, type PermissionAction } from '@/contexts/AuthContext'
import { AppLayout } from '@/components/layout/AppLayout'
import { AuthPage } from '@/pages/AuthPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { InventoryPage } from '@/pages/InventoryPage'
import { ProductsPage } from '@/pages/ProductsPage'
import { CategoriesPage } from '@/pages/CategoriesPage'
import { PurchasesPage } from '@/pages/PurchasesPage'
import { SuppliersPage } from '@/pages/SuppliersPage'
import { RecipesPage } from '@/pages/RecipesPage'
import { SalesPage } from '@/pages/SalesPage'
import { MovementsPage } from '@/pages/MovementsPage'
import { AdjustmentsPage } from '@/pages/AdjustmentsPage'
import { ReportsPage } from '@/pages/ReportsPage'
import { UsersPage } from '@/pages/UsersPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { DailyControlsPage } from '@/pages/DailyControlsPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
})

function ProtectedRoute({
  permission,
  children,
}: {
  permission?: PermissionAction
  children: React.ReactNode
}) {
  const { isAuthenticated, loading, can, profile } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Verificando sesión...
      </div>
    )
  }

  if (!isAuthenticated) {
    if (profile && !profile.is_active) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
          <div className="max-w-md rounded-lg border border-red-200 bg-white p-6 text-center shadow-sm">
            <h2 className="text-lg font-semibold text-red-700">Cuenta suspendida</h2>
            <p className="mt-2 text-sm text-slate-600">
              Su usuario ha sido desactivado por un Administrador. Contacte con la administración del local.
            </p>
          </div>
        </div>
      )
    }
    return <Navigate to="/login" replace />
  }

  if (permission && !can(permission)) {
    return (
      <div className="rounded-lg border border-orange-200 bg-orange-50 p-6 text-sm text-orange-900">
        No tiene permisos asignados para acceder a esta sección.
      </div>
    )
  }

  return <>{children}</>
}

function AppRoutes() {
  const { isAuthenticated, loading, user, profile, profileError, refreshProfile, signOut } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Cargando aplicación...
      </div>
    )
  }

  if (user && !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="max-w-lg space-y-4 rounded-lg border border-orange-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">No se pudo cargar el perfil del usuario</h2>
          <p className="text-sm text-slate-600">
            Tu sesión está activa (<strong>{user.email}</strong>), pero PostgreSQL devolvió un error al consultar la tabla{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">profiles</code>:
          </p>
          <pre className="overflow-x-auto rounded bg-slate-900 p-3 text-xs text-orange-300">
            {profileError || 'Perfil no encontrado en public.profiles'}
          </pre>
          <p className="text-xs text-slate-600">
            Ejecuta la migración <code className="font-mono">supabase/migrations/20260101000004_grants_and_backfill.sql</code> en el SQL Editor de Supabase y luego presiona <strong>Reintentar</strong>.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => refreshProfile()}
              className="rounded-md bg-[#14532d] px-4 py-2 text-sm font-medium text-white hover:bg-[#14532d]/90"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={() => signOut()}
              className="rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <Routes>
      <Route path="/login" element={isAuthenticated ? <Navigate to="/" replace /> : <AuthPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route
          index
          element={
            <ProtectedRoute permission="view_dashboard">
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="inventario"
          element={
            <ProtectedRoute permission="view_inventory">
              <InventoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="productos"
          element={
            <ProtectedRoute permission="view_inventory">
              <ProductsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="categorias"
          element={
            <ProtectedRoute permission="manage_categories">
              <CategoriesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="compras"
          element={
            <ProtectedRoute permission="view_purchases">
              <PurchasesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="proveedores"
          element={
            <ProtectedRoute permission="manage_suppliers">
              <SuppliersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="recetas"
          element={
            <ProtectedRoute permission="view_recipes">
              <RecipesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="ventas"
          element={
            <ProtectedRoute permission="create_sales">
              <SalesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="movimientos"
          element={
            <ProtectedRoute permission="view_movements">
              <MovementsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="ajustes"
          element={
            <ProtectedRoute permission="create_adjustments">
              <AdjustmentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reportes"
          element={
            <ProtectedRoute permission="view_reports">
              <ReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="usuarios"
          element={
            <ProtectedRoute permission="manage_users">
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="configuracion"
          element={
            <ProtectedRoute permission="manage_settings">
              <SettingsPage />
            </ProtectedRoute>
          }
        />
        <Route path="control-diario" element={<ProtectedRoute permission="manage_daily_controls"><DailyControlsPage /></ProtectedRoute>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <AppRoutes />
        </BrowserRouter>
        <Toaster position="top-right" richColors closeButton />
      </AuthProvider>
    </QueryClientProvider>
  )
}
