-- ==============================================================================
-- MIGRACIÓN 002: SEGURIDAD Y POLÍTICAS ROW LEVEL SECURITY (RLS)
-- ==============================================================================

-- Funciones auxiliares para evaluación segura de identidad y rol en RLS
CREATE OR REPLACE FUNCTION public.get_my_role_code()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.code
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = auth.uid() AND p.is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.get_my_branch_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.branch_id
  FROM public.profiles p
  WHERE p.id = auth.uid() AND p.is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active = TRUE
  );
$$;

-- Habilitar RLS en todas las tablas del negocio
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- BRANCHES & BUSINESS SETTINGS
-- ------------------------------------------------------------------------------
CREATE POLICY "Active users can read their branch"
  ON public.branches FOR SELECT
  TO authenticated
  USING (public.is_active_user() AND id = public.get_my_branch_id());

CREATE POLICY "Admins can update their branch"
  ON public.branches FOR UPDATE
  TO authenticated
  USING (public.get_my_role_code() = 'admin' AND id = public.get_my_branch_id())
  WITH CHECK (public.get_my_role_code() = 'admin' AND id = public.get_my_branch_id());

CREATE POLICY "Active users can read business settings"
  ON public.business_settings FOR SELECT
  TO authenticated
  USING (public.is_active_user() AND branch_id = public.get_my_branch_id());

CREATE POLICY "Admins can update business settings"
  ON public.business_settings FOR UPDATE
  TO authenticated
  USING (public.get_my_role_code() = 'admin' AND branch_id = public.get_my_branch_id())
  WITH CHECK (public.get_my_role_code() = 'admin' AND branch_id = public.get_my_branch_id());

-- ------------------------------------------------------------------------------
-- ROLES & PROFILES
-- ------------------------------------------------------------------------------
CREATE POLICY "Authenticated active users can read roles"
  ON public.roles FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Users can read own profile and admins can read branch profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR (public.get_my_role_code() = 'admin' AND branch_id = public.get_my_branch_id())
    OR (public.get_my_role_code() = 'inventory_manager' AND branch_id = public.get_my_branch_id())
  );

CREATE POLICY "Users can update own non-privileged profile fields"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid() AND public.is_active_user())
  WITH CHECK (
    id = auth.uid()
    AND role_id = (SELECT role_id FROM public.profiles WHERE id = auth.uid())
    AND is_active = (SELECT is_active FROM public.profiles WHERE id = auth.uid())
    AND branch_id = (SELECT branch_id FROM public.profiles WHERE id = auth.uid())
  );

CREATE POLICY "Admins can update branch profiles"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.get_my_role_code() = 'admin' AND branch_id = public.get_my_branch_id())
  WITH CHECK (public.get_my_role_code() = 'admin' AND branch_id = public.get_my_branch_id());

-- ------------------------------------------------------------------------------
-- CATEGORIES & PRODUCTS
-- ------------------------------------------------------------------------------
CREATE POLICY "Active branch users can view categories"
  ON public.categories FOR SELECT
  TO authenticated
  USING (public.is_active_user() AND branch_id = public.get_my_branch_id());

CREATE POLICY "Admin and inventory manager can manage categories"
  ON public.categories FOR ALL
  TO authenticated
  USING (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id())
  WITH CHECK (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id());

CREATE POLICY "Active branch users can view products"
  ON public.products FOR SELECT
  TO authenticated
  USING (public.is_active_user() AND branch_id = public.get_my_branch_id());

CREATE POLICY "Admin and inventory manager can insert products"
  ON public.products FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_my_role_code() IN ('admin', 'inventory_manager')
    AND branch_id = public.get_my_branch_id()
    AND current_stock_base >= 0
  );

CREATE POLICY "Admin and inventory manager can update products metadata"
  ON public.products FOR UPDATE
  TO authenticated
  USING (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id())
  WITH CHECK (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id());

CREATE POLICY "Only admin can delete unused products"
  ON public.products FOR DELETE
  TO authenticated
  USING (public.get_my_role_code() = 'admin' AND branch_id = public.get_my_branch_id());

-- ------------------------------------------------------------------------------
-- SUPPLIERS
-- ------------------------------------------------------------------------------
CREATE POLICY "Admin and inventory manager can read suppliers"
  ON public.suppliers FOR SELECT
  TO authenticated
  USING (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id());

CREATE POLICY "Admin and inventory manager can manage suppliers"
  ON public.suppliers FOR ALL
  TO authenticated
  USING (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id())
  WITH CHECK (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id());

-- ------------------------------------------------------------------------------
-- PURCHASES & PURCHASE ITEMS (Solo lectura directa; escritura vía RPC transaccional)
-- ------------------------------------------------------------------------------
CREATE POLICY "Admin and inventory manager can read purchases"
  ON public.purchases FOR SELECT
  TO authenticated
  USING (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id());

CREATE POLICY "Admin and inventory manager can read purchase items"
  ON public.purchase_items FOR SELECT
  TO authenticated
  USING (
    public.get_my_role_code() IN ('admin', 'inventory_manager')
    AND EXISTS (
      SELECT 1 FROM public.purchases p
      WHERE p.id = purchase_items.purchase_id AND p.branch_id = public.get_my_branch_id()
    )
  );

-- ------------------------------------------------------------------------------
-- MENU ITEMS & RECIPES
-- ------------------------------------------------------------------------------
CREATE POLICY "Active branch users can view menu items"
  ON public.menu_items FOR SELECT
  TO authenticated
  USING (public.is_active_user() AND branch_id = public.get_my_branch_id());

CREATE POLICY "Admin and inventory manager can manage menu items"
  ON public.menu_items FOR ALL
  TO authenticated
  USING (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id())
  WITH CHECK (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id());

CREATE POLICY "Active branch users can view recipes"
  ON public.recipes FOR SELECT
  TO authenticated
  USING (public.is_active_user() AND branch_id = public.get_my_branch_id());

CREATE POLICY "Admin and inventory manager can manage recipes"
  ON public.recipes FOR ALL
  TO authenticated
  USING (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id())
  WITH CHECK (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id());

CREATE POLICY "Active branch users can view recipe items"
  ON public.recipe_items FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND EXISTS (
      SELECT 1 FROM public.recipes r
      WHERE r.id = recipe_items.recipe_id AND r.branch_id = public.get_my_branch_id()
    )
  );

CREATE POLICY "Admin and inventory manager can manage recipe items"
  ON public.recipe_items FOR ALL
  TO authenticated
  USING (
    public.get_my_role_code() IN ('admin', 'inventory_manager')
    AND EXISTS (
      SELECT 1 FROM public.recipes r
      WHERE r.id = recipe_items.recipe_id AND r.branch_id = public.get_my_branch_id()
    )
  )
  WITH CHECK (
    public.get_my_role_code() IN ('admin', 'inventory_manager')
    AND EXISTS (
      SELECT 1 FROM public.recipes r
      WHERE r.id = recipe_items.recipe_id AND r.branch_id = public.get_my_branch_id()
    )
  );

-- ------------------------------------------------------------------------------
-- SALES & SALE ITEMS (Solo lectura directa; escritura y anulación vía RPC)
-- ------------------------------------------------------------------------------
CREATE POLICY "Admins see all branch sales; employees see own sales"
  ON public.sales FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND branch_id = public.get_my_branch_id()
    AND (
      public.get_my_role_code() IN ('admin', 'inventory_manager')
      OR created_by = auth.uid()
    )
  );

CREATE POLICY "Users can view sale items of accessible sales"
  ON public.sale_items FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sales s
      WHERE s.id = sale_items.sale_id
        AND s.branch_id = public.get_my_branch_id()
        AND (
          public.get_my_role_code() IN ('admin', 'inventory_manager')
          OR s.created_by = auth.uid()
        )
    )
  );

-- ------------------------------------------------------------------------------
-- STOCK MOVEMENTS & INVENTORY ADJUSTMENTS (Inmutables; lectura por rol)
-- ------------------------------------------------------------------------------
CREATE POLICY "Admins and inventory managers see all movements; employees see own"
  ON public.stock_movements FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND branch_id = public.get_my_branch_id()
    AND (
      public.get_my_role_code() IN ('admin', 'inventory_manager')
      OR created_by = auth.uid()
    )
  );

CREATE POLICY "Admin and inventory manager can read adjustments"
  ON public.inventory_adjustments FOR SELECT
  TO authenticated
  USING (
    public.get_my_role_code() IN ('admin', 'inventory_manager')
    AND branch_id = public.get_my_branch_id()
  );

-- ------------------------------------------------------------------------------
-- AUDIT LOGS
-- ------------------------------------------------------------------------------
CREATE POLICY "Only admins can read audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.get_my_role_code() = 'admin' AND branch_id = public.get_my_branch_id());

-- ------------------------------------------------------------------------------
-- GRANTS EXPLÍCITOS PARA EL ROL AUTHENTICATED
-- ------------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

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

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
