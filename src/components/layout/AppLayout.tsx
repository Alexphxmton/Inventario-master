import React, { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Boxes,
  Package,
  Tags,
  ShoppingBag,
  Truck,
  ChefHat,
  Receipt,
  ArrowLeftRight,
  AlertTriangle,
  BarChart3,
  Users,
  Settings,
  Menu,
  X,
  LogOut,
  UtensilsCrossed,
  Clock,
  ClipboardList,
} from 'lucide-react'
import { useAuth, type PermissionAction } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { DEFAULT_TIMEZONE } from '@/lib/formatters'

interface NavItem {
  label: string
  to: string
  icon: React.ComponentType<{ className?: string }>
  permission: PermissionAction
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Principal',
    items: [
      { label: 'Dashboard', to: '/', icon: LayoutDashboard, permission: 'view_dashboard' },
      { label: 'Ventas', to: '/ventas', icon: Receipt, permission: 'create_sales' },
    ],
  },
  {
    title: 'Inventario y Catálogo',
    items: [
      { label: 'Inventario', to: '/inventario', icon: Boxes, permission: 'view_inventory' },
      { label: 'Productos e ingredientes', to: '/productos', icon: Package, permission: 'view_inventory' },
      { label: 'Categorías', to: '/categorias', icon: Tags, permission: 'manage_categories' },
      { label: 'Recetas y menú', to: '/recetas', icon: ChefHat, permission: 'view_recipes' },
    ],
  },
  {
    title: 'Abastecimiento y Control',
    items: [
      { label: 'Compras', to: '/compras', icon: ShoppingBag, permission: 'view_purchases' },
      { label: 'Proveedores', to: '/proveedores', icon: Truck, permission: 'manage_suppliers' },
      { label: 'Movimientos', to: '/movimientos', icon: ArrowLeftRight, permission: 'view_movements' },
      { label: 'Ajustes y mermas', to: '/ajustes', icon: AlertTriangle, permission: 'create_adjustments' },
      { label: 'Control diario', to: '/control-diario', icon: ClipboardList, permission: 'manage_daily_controls' },
    ],
  },
  {
    title: 'Análisis y Administración',
    items: [
      { label: 'Reportes', to: '/reportes', icon: BarChart3, permission: 'view_reports' },
      { label: 'Usuarios y permisos', to: '/usuarios', icon: Users, permission: 'manage_users' },
      { label: 'Configuración', to: '/configuracion', icon: Settings, permission: 'manage_settings' },
    ],
  },
]

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  inventory_manager: 'Encargado de inventario',
  employee: 'Empleado',
}

export function AppLayout() {
  const { profile, roleCode, can, signOut } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#14532d] text-white">
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15">
            <UtensilsCrossed className="h-5 w-5 text-emerald-200" />
          </div>
          <div className="leading-tight">
            <span className="block text-sm font-bold tracking-tight">Inventario Master</span>
            <span className="block text-[11px] text-emerald-200/80">Gestión de Inventario</span>
          </div>
        </div>
        <button
          type="button"
          className="rounded-md p-1 text-emerald-100 hover:bg-white/10 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Cerrar menú"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => can(item.permission))
          if (visibleItems.length === 0) return null
          return (
            <div key={group.title}>
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-emerald-200/70">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon
                  const isActive =
                    item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-white text-[#14532d] shadow-sm'
                          : 'text-emerald-50/90 hover:bg-white/10 hover:text-white',
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  )
                })}
              </div>
            </div>
          )
        })}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="rounded-lg bg-white/10 p-3">
          <p className="truncate text-sm font-medium text-white">{profile?.full_name}</p>
          <p className="truncate text-xs text-emerald-200/80">{profile?.email}</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <Badge className="border-emerald-300/30 bg-emerald-800/70 text-[11px] text-emerald-100">
              {ROLE_LABELS[roleCode ?? ''] ?? 'Usuario'}
            </Badge>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-emerald-100 hover:bg-white/15 hover:text-white"
              onClick={() => signOut()}
            >
              <LogOut className="mr-1 h-3.5 w-3.5" />
              Salir
            </Button>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Sidebar Desktop */}
      <aside className="hidden w-64 shrink-0 lg:block lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Sidebar Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw]">{sidebarContent}</div>
        </div>
      )}

      {/* Contenido Principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Abrir menú"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div className="hidden items-center gap-2 text-xs text-slate-500 sm:flex">
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              <span className="font-medium text-slate-700">Sucursal Principal</span>
              <span>•</span>
              <Clock className="h-3.5 w-3.5" />
              <span>{DEFAULT_TIMEZONE}</span>
              <span>•</span>
              <span>Moneda: Bs</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="outline" className="hidden sm:inline-flex">
              {ROLE_LABELS[roleCode ?? ''] ?? 'Usuario'}
            </Badge>
            <span className="text-sm font-medium text-slate-700 truncate max-w-[140px] sm:max-w-xs">
              {profile?.full_name}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
