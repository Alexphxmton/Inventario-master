import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import type { Profile, RoleCode } from '@/types/database'

export type PermissionAction =
  | 'view_dashboard'
  | 'view_inventory'
  | 'manage_products'
  | 'manage_categories'
  | 'view_purchases'
  | 'create_purchases'
  | 'cancel_purchases'
  | 'manage_suppliers'
  | 'view_recipes'
  | 'manage_recipes'
  | 'create_sales'
  | 'cancel_sales'
  | 'view_movements'
  | 'create_adjustments'
  | 'view_reports'
  | 'manage_users'
  | 'manage_settings'
  | 'manage_daily_controls'

const ROLE_PERMISSIONS: Record<RoleCode, PermissionAction[]> = {
  admin: [
    'view_dashboard',
    'view_inventory',
    'manage_products',
    'manage_categories',
    'view_purchases',
    'create_purchases',
    'cancel_purchases',
    'manage_suppliers',
    'view_recipes',
    'manage_recipes',
    'create_sales',
    'cancel_sales',
    'view_movements',
    'create_adjustments',
    'view_reports',
    'manage_users',
    'manage_settings',
    'manage_daily_controls',
  ],
  inventory_manager: [
    'view_dashboard',
    'view_inventory',
    'manage_products',
    'manage_categories',
    'view_purchases',
    'create_purchases',
    'manage_suppliers',
    'view_recipes',
    'manage_recipes',
    'create_sales',
    'view_movements',
    'create_adjustments',
    'view_reports',
    'manage_daily_controls',
  ],
  employee: [
    'view_dashboard',
    'view_inventory',
    'view_recipes',
    'create_sales',
    'view_movements',
  ],
}

interface AuthContextValue {
  session: Session | null
  user: User | null
  profile: Profile | null
  profileError: string | null
  roleCode: RoleCode | null
  loading: boolean
  isAuthenticated: boolean
  can: (action: PermissionAction) => boolean
  refreshProfile: () => Promise<void>
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signUp: (params: { email: string; password: string; fullName: string; phone?: string }) => Promise<{ error: string | null; needsConfirmation?: boolean }>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchProfile = useCallback(async (userId: string): Promise<{ profile: Profile | null; error: string | null }> => {
    if (!isSupabaseConfigured) return { profile: null, error: null }
    const { data, error } = await supabase
      .from('profiles')
      .select('*, role:roles(*)')
      .eq('id', userId)
      .single()

    if (error) {
      console.error('Error cargando perfil:', error.message)
      return { profile: null, error: error.message }
    }
    return { profile: data as Profile, error: null }
  }, [])

  const refreshProfile = useCallback(async () => {
    if (!user) return
    const loaded = await fetchProfile(user.id)
    setProfile(loaded.profile)
    setProfileError(loaded.error)
  }, [fetchProfile, user])

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    let mounted = true

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setUser(data.session?.user ?? null)
      if (data.session?.user) {
        const res = await fetchProfile(data.session.user.id)
        if (mounted) {
          setProfile(res.profile)
          setProfileError(res.error)
        }
      }
      if (mounted) setLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      if (!mounted) return
      setSession(newSession)
      setUser(newSession?.user ?? null)
      if (newSession?.user) {
        const res = await fetchProfile(newSession.user.id)
        if (mounted) {
          setProfile(res.profile)
          setProfileError(res.error)
        }
      } else {
        setProfile(null)
        setProfileError(null)
      }
      setLoading(false)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [fetchProfile])

  const roleCode: RoleCode | null = profile?.role?.code ?? null

  const can = useCallback(
    (action: PermissionAction) => {
      if (!profile || !profile.is_active || !roleCode) return false
      return ROLE_PERMISSIONS[roleCode]?.includes(action) ?? false
    },
    [profile, roleCode],
  )

  const signIn = async (email: string, password: string) => {
    if (!isSupabaseConfigured) return { error: 'Supabase no está configurado.' }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return { error: error.message }
    return { error: null }
  }

  const signUp = async (params: { email: string; password: string; fullName: string; phone?: string }) => {
    if (!isSupabaseConfigured) return { error: 'Supabase no está configurado.' }
    const { data, error } = await supabase.auth.signUp({
      email: params.email,
      password: params.password,
      options: {
        data: {
          full_name: params.fullName,
          phone: params.phone || null,
        },
      },
    })
    if (error) return { error: error.message }
    return {
      error: null,
      needsConfirmation: !data.session,
    }
  }

  const signOut = async () => {
    if (!isSupabaseConfigured) return
    await supabase.auth.signOut()
    setProfile(null)
    setSession(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        profileError,
        roleCode,
        loading,
        isAuthenticated: Boolean(session && user && profile?.is_active),
        can,
        refreshProfile,
        signIn,
        signUp,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return ctx
}
