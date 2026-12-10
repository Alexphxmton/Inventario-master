import React from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

interface StatCardProps {
  title: string
  value: string | number
  subtitle?: string
  icon: React.ReactNode
  tone?: 'default' | 'success' | 'warning' | 'destructive'
}

const TONE_STYLES = {
  default: 'bg-emerald-50 text-primary',
  success: 'bg-emerald-50 text-emerald-700',
  warning: 'bg-orange-50 text-orange-600',
  destructive: 'bg-red-50 text-red-600',
}

export function StatCard({ title, value, subtitle, icon, tone = 'default' }: StatCardProps) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{title}</p>
            <p className="mt-2 truncate text-2xl font-bold text-slate-900">{value}</p>
            {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', TONE_STYLES[tone])}>
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
