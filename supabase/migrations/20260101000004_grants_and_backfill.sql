-- ==============================================================================
-- MIGRACIÓN 004: PERMISOS DE ESQUEMA/TABLAS (GRANTS) Y BACKFILL DE PERFILES
-- Soluciona "permission denied for table profiles" en proyectos Supabase donde
-- los privilegios por defecto del rol authenticated no están asignados.
-- ==============================================================================

-- 1. Privilegios de esquema y secuencias para usuarios autenticados
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- 2. Privilegios de lectura sobre todas las tablas del negocio (controladas por RLS)
GRANT SELECT ON
  public.branches,
  public.business_settings,
  public.roles,
  public.profiles,
  public.categories,
  public.products,
  public.suppliers,
  public.purchases,
  public.purchase_items,
  public.menu_items,
  public.recipes,
  public.recipe_items,
  public.sales,
  public.sale_items,
  public.stock_movements,
  public.inventory_adjustments,
  public.audit_logs
TO authenticated;

-- 3. Privilegios de escritura solo en tablas con CRUD directo protegido por RLS
-- (Las operaciones críticas como compras, ventas, ajustes y anulaciones solo corren vía RPC)
GRANT INSERT, UPDATE, DELETE ON
  public.categories,
  public.products,
  public.suppliers,
  public.menu_items,
  public.recipes,
  public.recipe_items
TO authenticated;

GRANT UPDATE ON
  public.branches,
  public.business_settings,
  public.profiles
TO authenticated;

-- 4. Privilegios de ejecución sobre funciones auxiliares y RPCs transaccionales
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- 5. Backfill seguro para usuarios creados en auth.users antes de aplicar migraciones
DO $$
DECLARE
  v_user RECORD;
  v_admin_role_id UUID;
  v_emp_role_id UUID;
  v_admin_exists BOOLEAN;
BEGIN
  SELECT id INTO v_admin_role_id FROM public.roles WHERE code = 'admin';
  SELECT id INTO v_emp_role_id FROM public.roles WHERE code = 'employee';

  FOR v_user IN
    SELECT u.id, u.email, u.raw_user_meta_data
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE p.id IS NULL
    ORDER BY u.created_at ASC
  LOOP
    SELECT EXISTS (
      SELECT 1
      FROM public.profiles p
      JOIN public.roles r ON r.id = p.role_id
      WHERE r.code = 'admin' AND p.is_active = TRUE
    ) INTO v_admin_exists;

    INSERT INTO public.profiles (id, branch_id, role_id, full_name, email, phone, is_active)
    VALUES (
      v_user.id,
      '00000000-0000-0000-0000-000000000001',
      CASE WHEN NOT v_admin_exists THEN v_admin_role_id ELSE v_emp_role_id END,
      COALESCE(NULLIF(TRIM(v_user.raw_user_meta_data->>'full_name'), ''), split_part(v_user.email, '@', 1)),
      v_user.email,
      v_user.raw_user_meta_data->>'phone',
      TRUE
    )
    ON CONFLICT (id) DO NOTHING;
  END LOOP;
END $$;
