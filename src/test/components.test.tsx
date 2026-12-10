import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { StockStatusBadge } from '@/components/shared/StatusBadge'
import { StatCard } from '@/components/shared/StatCard'
import { AuthProvider } from '@/contexts/AuthContext'
import { AuthPage } from '@/pages/AuthPage'
import { isSupabaseConfigured } from '@/lib/supabase'
import { Package } from 'lucide-react'

describe('Componentes UI y estados visuales', () => {
  it('muestra correctamente las etiquetas de estado de stock', () => {
    const { rerender } = render(<StockStatusBadge currentBase={0} minBase={10} />)
    expect(screen.getByText('Agotado')).toBeInTheDocument()

    rerender(<StockStatusBadge currentBase={5} minBase={10} />)
    expect(screen.getByText('Stock bajo')).toBeInTheDocument()

    rerender(<StockStatusBadge currentBase={25} minBase={10} />)
    expect(screen.getByText('Disponible')).toBeInTheDocument()
  })

  it('renderiza StatCard con título y valor', () => {
    render(<StatCard title="Ventas del mes" value="Bs 4.500,00" icon={<Package className="h-4 w-4" />} />)
    expect(screen.getByText('Ventas del mes')).toBeInTheDocument()
    expect(screen.getByText('Bs 4.500,00')).toBeInTheDocument()
  })

  it('renderiza AuthPage según el estado de configuración de Supabase', () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <AuthPage />
        </AuthProvider>
      </MemoryRouter>,
    )
    if (isSupabaseConfigured) {
      expect(screen.getByText(/Ingresar al sistema/i)).toBeInTheDocument()
    } else {
      expect(screen.getByText(/Configuración de Supabase requerida/i)).toBeInTheDocument()
    }
  })
})
