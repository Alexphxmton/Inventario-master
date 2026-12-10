-- ==============================================================================
-- MIGRACIÓN 001: ESQUEMA INICIAL DE BASE DE DATOS
-- Sistema Profesional de Gestión de Inventario para Local de Comida Rápida
-- Zona horaria: America/La_Paz | Moneda: Bolivianos (Bs)
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. SUCURSALES Y CONFIGURACIÓN DEL NEGOCIO (Arquitectura lista para multi-sucursal)
-- ------------------------------------------------------------------------------
CREATE TABLE public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  nit TEXT,
  currency TEXT NOT NULL DEFAULT 'Bs',
  timezone TEXT NOT NULL DEFAULT 'America/La_Paz',
  date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  is_main BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Sucursal principal por defecto (ID determinístico para arranque inicial)
INSERT INTO public.branches (id, code, name, address, phone, currency, timezone, date_format, is_main, is_active)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'SUC-001',
  'Sucursal Principal',
  'Av. Principal #100',
  '+591 70000000',
  'Bs',
  'America/La_Paz',
  'DD/MM/YYYY',
  TRUE,
  TRUE
) ON CONFLICT (id) DO NOTHING;

CREATE TABLE public.business_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL UNIQUE REFERENCES public.branches(id) ON DELETE CASCADE,
  business_name TEXT NOT NULL DEFAULT 'Mi Local de Comida Rápida',
  legal_name TEXT,
  nit TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  currency TEXT NOT NULL DEFAULT 'Bs',
  timezone TEXT NOT NULL DEFAULT 'America/La_Paz',
  date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  low_stock_alert_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  allow_negative_stock BOOLEAN NOT NULL DEFAULT FALSE CHECK (allow_negative_stock = FALSE),
  default_units JSONB NOT NULL DEFAULT '["unidad", "kg", "g", "l", "ml", "paquete"]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.business_settings (branch_id, business_name)
VALUES ('00000000-0000-0000-0000-000000000001', 'GastroStock Express')
ON CONFLICT (branch_id) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. ROLES Y PERFILES DE USUARIO
-- ------------------------------------------------------------------------------
CREATE TABLE public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code IN ('admin', 'inventory_manager', 'employee')),
  name TEXT NOT NULL,
  description TEXT,
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.roles (id, code, name, description, permissions) VALUES
  (
    '10000000-0000-0000-0000-000000000001',
    'admin',
    'Administrador',
    'Acceso completo: administración de usuarios, configuración, compras, ventas, inventario, reportes y anulaciones.',
    '{"all": true, "manage_users": true, "manage_settings": true, "purchases": true, "sales": true, "inventory": true, "recipes": true, "reports": true, "cancellations": true}'::jsonb
  ),
  (
    '10000000-0000-0000-0000-000000000002',
    'inventory_manager',
    'Encargado de inventario',
    'Registrar compras, entradas, ajustes, mermas, recetas, consultar movimientos y reportes de inventario.',
    '{"purchases": true, "inventory": true, "adjustments": true, "recipes": true, "reports_inventory": true, "suppliers": true}'::jsonb
  ),
  (
    '10000000-0000-0000-0000-000000000003',
    'employee',
    'Empleado',
    'Consultar productos, existencias, registrar ventas y consultar sus propios movimientos.',
    '{"sales": true, "view_products": true, "view_stock": true, "view_own_movements": true}'::jsonb
  )
ON CONFLICT (code) DO NOTHING;

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES public.branches(id),
  role_id UUID NOT NULL REFERENCES public.roles(id),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_profiles_branch_id ON public.profiles(branch_id);
CREATE INDEX idx_profiles_role_id ON public.profiles(role_id);

-- ------------------------------------------------------------------------------
-- 3. FUNCIONES AUXILIARES DE UNIDADES Y CONVERSIÓN
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_base_unit(p_unit TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  CASE p_unit
    WHEN 'kg' THEN RETURN 'g';
    WHEN 'g' THEN RETURN 'g';
    WHEN 'l' THEN RETURN 'ml';
    WHEN 'ml' THEN RETURN 'ml';
    WHEN 'unidad' THEN RETURN 'unidad';
    WHEN 'paquete' THEN RETURN 'paquete';
    ELSE
      RAISE EXCEPTION 'Unidad de medida no soportada: %. Use unidad, kg, g, l, ml o paquete.', p_unit;
  END CASE;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_unit_conversion_factor(p_unit TEXT)
RETURNS NUMERIC
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  CASE p_unit
    WHEN 'kg' THEN RETURN 1000;
    WHEN 'g' THEN RETURN 1;
    WHEN 'l' THEN RETURN 1000;
    WHEN 'ml' THEN RETURN 1;
    WHEN 'unidad' THEN RETURN 1;
    WHEN 'paquete' THEN RETURN 1;
    ELSE
      RAISE EXCEPTION 'Unidad de medida no soportada: %.', p_unit;
  END CASE;
END;
$$;

CREATE OR REPLACE FUNCTION public.convert_to_base_unit(
  p_quantity NUMERIC,
  p_from_unit TEXT,
  p_target_base_unit TEXT
)
RETURNS NUMERIC
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_from_base TEXT;
  v_factor NUMERIC;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'La cantidad debe ser mayor a cero (valor recibido: %).', p_quantity;
  END IF;

  v_from_base := public.get_base_unit(p_from_unit);
  IF v_from_base <> p_target_base_unit THEN
    RAISE EXCEPTION 'Conversión de unidad incompatible: no se puede convertir "%" (base "%") hacia la unidad base "%".',
      p_from_unit, v_from_base, p_target_base_unit;
  END IF;

  v_factor := public.get_unit_conversion_factor(p_from_unit);
  RETURN ROUND(p_quantity * v_factor, 4);
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. CATEGORÍAS Y PRODUCTOS / INGREDIENTES
-- ------------------------------------------------------------------------------
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES public.branches(id),
  name TEXT NOT NULL,
  description TEXT,
  color TEXT NOT NULL DEFAULT '#14532d',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(branch_id, name)
);

CREATE INDEX idx_categories_branch_id ON public.categories(branch_id);

CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES public.branches(id),
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  category_id UUID NOT NULL REFERENCES public.categories(id),
  unit TEXT NOT NULL CHECK (unit IN ('unidad', 'kg', 'g', 'l', 'ml', 'paquete')),
  base_unit TEXT NOT NULL CHECK (base_unit IN ('unidad', 'g', 'ml', 'paquete')),
  unit_conversion_factor NUMERIC(18, 6) NOT NULL DEFAULT 1 CHECK (unit_conversion_factor > 0),
  unit_cost NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  sale_price NUMERIC(18, 2) NULL CHECK (sale_price IS NULL OR sale_price >= 0),
  min_stock NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  min_stock_base NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (min_stock_base >= 0),
  current_stock_base NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (current_stock_base >= 0),
  is_direct_sale BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(branch_id, sku)
);

CREATE INDEX idx_products_branch_id ON public.products(branch_id);
CREATE INDEX idx_products_category_id ON public.products(category_id);
CREATE INDEX idx_products_name ON public.products(name);
CREATE INDEX idx_products_sku ON public.products(sku);

-- Sincronizar automáticamente base_unit, unit_conversion_factor y min_stock_base
CREATE OR REPLACE FUNCTION public.sync_product_units()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.base_unit := public.get_base_unit(NEW.unit);
  NEW.unit_conversion_factor := public.get_unit_conversion_factor(NEW.unit);
  NEW.min_stock_base := ROUND(NEW.min_stock * NEW.unit_conversion_factor, 4);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_products_sync_units
BEFORE INSERT OR UPDATE OF unit, min_stock ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.sync_product_units();

-- ------------------------------------------------------------------------------
-- 5. PROVEEDORES Y COMPRAS
-- ------------------------------------------------------------------------------
CREATE TABLE public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES public.branches(id),
  name TEXT NOT NULL,
  nit TEXT,
  phone TEXT NOT NULL,
  address TEXT,
  email TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_suppliers_branch_id ON public.suppliers(branch_id);
CREATE INDEX idx_suppliers_name ON public.suppliers(name);

CREATE SEQUENCE IF NOT EXISTS public.purchase_number_seq START 1;

CREATE TABLE public.purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES public.branches(id),
  purchase_number TEXT NOT NULL UNIQUE,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id),
  purchase_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  invoice_number TEXT,
  subtotal NUMERIC(18, 2) NOT NULL CHECK (subtotal >= 0),
  total NUMERIC(18, 2) NOT NULL CHECK (total >= 0),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  idempotency_key TEXT UNIQUE,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  cancelled_by UUID NULL REFERENCES public.profiles(id),
  cancelled_at TIMESTAMPTZ NULL,
  cancellation_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_purchases_branch_id ON public.purchases(branch_id);
CREATE INDEX idx_purchases_supplier_id ON public.purchases(supplier_id);
CREATE INDEX idx_purchases_purchase_date ON public.purchases(purchase_date DESC);

CREATE TABLE public.purchase_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id UUID NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  quantity NUMERIC(18, 4) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL CHECK (unit IN ('unidad', 'kg', 'g', 'l', 'ml', 'paquete')),
  quantity_base NUMERIC(18, 4) NOT NULL CHECK (quantity_base > 0),
  unit_cost NUMERIC(18, 4) NOT NULL CHECK (unit_cost >= 0),
  subtotal NUMERIC(18, 2) NOT NULL CHECK (subtotal >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_purchase_items_purchase_id ON public.purchase_items(purchase_id);
CREATE INDEX idx_purchase_items_product_id ON public.purchase_items(product_id);

-- ------------------------------------------------------------------------------
-- 6. PRODUCTOS DEL MENÚ Y RECETAS (CON VERSIONAMIENTO)
-- ------------------------------------------------------------------------------
CREATE TABLE public.menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES public.branches(id),
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  category_name TEXT NOT NULL DEFAULT 'Platos Principales',
  sale_price NUMERIC(18, 2) NOT NULL CHECK (sale_price >= 0),
  item_type TEXT NOT NULL DEFAULT 'prepared' CHECK (item_type IN ('prepared', 'direct_sale')),
  direct_product_id UUID NULL REFERENCES public.products(id),
  direct_quantity NUMERIC(18, 4) NULL CHECK (direct_quantity IS NULL OR direct_quantity > 0),
  direct_unit TEXT NULL CHECK (direct_unit IS NULL OR direct_unit IN ('unidad', 'kg', 'g', 'l', 'ml', 'paquete')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(branch_id, sku),
  CONSTRAINT chk_direct_sale_product CHECK (
    (item_type = 'prepared') OR
    (item_type = 'direct_sale' AND direct_product_id IS NOT NULL AND direct_quantity IS NOT NULL AND direct_unit IS NOT NULL)
  )
);

CREATE INDEX idx_menu_items_branch_id ON public.menu_items(branch_id);
CREATE INDEX idx_menu_items_direct_product_id ON public.menu_items(direct_product_id);

CREATE TABLE public.recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES public.branches(id),
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  name TEXT NOT NULL,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(menu_item_id, version)
);

CREATE UNIQUE INDEX uq_active_recipe_per_menu_item
  ON public.recipes(menu_item_id)
  WHERE is_active = TRUE;

CREATE INDEX idx_recipes_branch_id ON public.recipes(branch_id);
CREATE INDEX idx_recipes_menu_item_id ON public.recipes(menu_item_id);

CREATE TABLE public.recipe_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id UUID NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  quantity NUMERIC(18, 4) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL CHECK (unit IN ('unidad', 'kg', 'g', 'l', 'ml', 'paquete')),
  quantity_base NUMERIC(18, 4) NOT NULL CHECK (quantity_base > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(recipe_id, product_id)
);

CREATE INDEX idx_recipe_items_recipe_id ON public.recipe_items(recipe_id);
CREATE INDEX idx_recipe_items_product_id ON public.recipe_items(product_id);

-- ------------------------------------------------------------------------------
-- 7. VENTAS Y DETALLES DE VENTA
-- ------------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.sale_number_seq START 1;

CREATE TABLE public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES public.branches(id),
  sale_number TEXT NOT NULL UNIQUE,
  sale_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  total NUMERIC(18, 2) NOT NULL CHECK (total >= 0),
  estimated_cost NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (estimated_cost >= 0),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  idempotency_key TEXT UNIQUE,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  cancelled_by UUID NULL REFERENCES public.profiles(id),
  cancelled_at TIMESTAMPTZ NULL,
  cancellation_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sales_branch_id ON public.sales(branch_id);
CREATE INDEX idx_sales_sale_date ON public.sales(sale_date DESC);
CREATE INDEX idx_sales_created_by ON public.sales(created_by);

CREATE TABLE public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id),
  recipe_id UUID NULL REFERENCES public.recipes(id),
  quantity NUMERIC(18, 4) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(18, 2) NOT NULL CHECK (unit_price >= 0),
  subtotal NUMERIC(18, 2) NOT NULL CHECK (subtotal >= 0),
  estimated_unit_cost NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (estimated_unit_cost >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sale_items_sale_id ON public.sale_items(sale_id);
CREATE INDEX idx_sale_items_menu_item_id ON public.sale_items(menu_item_id);

-- ------------------------------------------------------------------------------
-- 8. AJUSTES, MERMAS Y MOVIMIENTOS DE INVENTARIO (KARDEX INMUTABLE)
-- ------------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.adjustment_number_seq START 1;

CREATE TABLE public.inventory_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES public.branches(id),
  adjustment_number TEXT NOT NULL UNIQUE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('adjustment_in', 'adjustment_out', 'waste', 'return')),
  quantity NUMERIC(18, 4) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL CHECK (unit IN ('unidad', 'kg', 'g', 'l', 'ml', 'paquete')),
  quantity_base NUMERIC(18, 4) NOT NULL CHECK (quantity_base > 0),
  reason TEXT NOT NULL,
  notes TEXT,
  adjustment_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  idempotency_key TEXT UNIQUE,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_adjustments_branch_id ON public.inventory_adjustments(branch_id);
CREATE INDEX idx_adjustments_product_id ON public.inventory_adjustments(product_id);
CREATE INDEX idx_adjustments_date ON public.inventory_adjustments(adjustment_date DESC);

CREATE TABLE public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES public.branches(id),
  product_id UUID NOT NULL REFERENCES public.products(id),
  movement_type TEXT NOT NULL CHECK (
    movement_type IN (
      'purchase_in',
      'sale_out',
      'adjustment_in',
      'adjustment_out',
      'waste_out',
      'return_in',
      'purchase_cancel_out',
      'sale_cancel_in'
    )
  ),
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  quantity_base NUMERIC(18, 4) NOT NULL CHECK (quantity_base > 0),
  display_quantity NUMERIC(18, 4) NOT NULL CHECK (display_quantity > 0),
  display_unit TEXT NOT NULL,
  previous_stock_base NUMERIC(18, 4) NOT NULL,
  new_stock_base NUMERIC(18, 4) NOT NULL CHECK (new_stock_base >= 0),
  unit_cost_base NUMERIC(18, 6) NOT NULL DEFAULT 0,
  total_cost NUMERIC(18, 2) NOT NULL DEFAULT 0,
  reference_type TEXT NOT NULL CHECK (reference_type IN ('purchase', 'sale', 'adjustment', 'purchase_cancellation', 'sale_cancellation')),
  reference_id UUID NULL,
  reference_code TEXT NULL,
  notes TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_stock_movements_branch_id ON public.stock_movements(branch_id);
CREATE INDEX idx_stock_movements_product_id ON public.stock_movements(product_id);
CREATE INDEX idx_stock_movements_type ON public.stock_movements(movement_type);
CREATE INDEX idx_stock_movements_created_at ON public.stock_movements(created_at DESC);
CREATE INDEX idx_stock_movements_created_by ON public.stock_movements(created_by);
CREATE INDEX idx_stock_movements_reference ON public.stock_movements(reference_type, reference_id);

-- ------------------------------------------------------------------------------
-- 9. BITÁCORA DE AUDITORÍA
-- ------------------------------------------------------------------------------
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES public.branches(id),
  user_id UUID NULL REFERENCES public.profiles(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID NULL,
  old_data JSONB NULL,
  new_data JSONB NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_branch_id ON public.audit_logs(branch_id);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- ------------------------------------------------------------------------------
-- 10. TRIGGERS DE UPDATED_AT, INMUTABILIDAD E INTEGRIDAD HISTÓRICA
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_branches_updated_at BEFORE UPDATE ON public.branches FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_settings_updated_at BEFORE UPDATE ON public.business_settings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_roles_updated_at BEFORE UPDATE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_categories_updated_at BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_suppliers_updated_at BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_purchases_updated_at BEFORE UPDATE ON public.purchases FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_menu_items_updated_at BEFORE UPDATE ON public.menu_items FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_recipes_updated_at BEFORE UPDATE ON public.recipes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_sales_updated_at BEFORE UPDATE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Evitar modificación o eliminación de movimientos confirmados
CREATE OR REPLACE FUNCTION public.prevent_stock_movement_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Los movimientos de inventario confirmados son inmutables y no pueden modificarse ni eliminarse.';
END;
$$;

CREATE TRIGGER trg_stock_movements_immutable
BEFORE UPDATE OR DELETE ON public.stock_movements
FOR EACH ROW
EXECUTE FUNCTION public.prevent_stock_movement_mutation();

-- Evitar eliminación física de productos con historial asociado
CREATE OR REPLACE FUNCTION public.prevent_product_delete_with_history()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.stock_movements WHERE product_id = OLD.id LIMIT 1)
     OR EXISTS (SELECT 1 FROM public.purchase_items WHERE product_id = OLD.id LIMIT 1)
     OR EXISTS (SELECT 1 FROM public.recipe_items WHERE product_id = OLD.id LIMIT 1)
     OR EXISTS (SELECT 1 FROM public.inventory_adjustments WHERE product_id = OLD.id LIMIT 1)
     OR EXISTS (SELECT 1 FROM public.menu_items WHERE direct_product_id = OLD.id LIMIT 1) THEN
    RAISE EXCEPTION 'No se puede eliminar físicamente el producto "%" porque tiene movimientos, compras, recetas o platos asociados. Desactívelo en su lugar.', OLD.name;
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER trg_prevent_product_delete
BEFORE DELETE ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.prevent_product_delete_with_history();

-- Crear perfil automático al registrar un usuario en auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role_id UUID;
  v_requested_role TEXT;
  v_admin_exists BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.roles r ON r.id = p.role_id
    WHERE r.code = 'admin' AND p.is_active = TRUE
  ) INTO v_admin_exists;

  v_requested_role := COALESCE(NEW.raw_user_meta_data->>'role_code', '');

  -- Si aún no existe ningún administrador activo, el primer usuario registrado se convierte en Administrador
  IF NOT v_admin_exists THEN
    SELECT id INTO v_role_id FROM public.roles WHERE code = 'admin';
  ELSIF v_requested_role IN ('admin', 'inventory_manager', 'employee') AND current_setting('role', true) = 'service_role' THEN
    SELECT id INTO v_role_id FROM public.roles WHERE code = v_requested_role;
  ELSE
    SELECT id INTO v_role_id FROM public.roles WHERE code = 'employee';
  END IF;

  INSERT INTO public.profiles (id, branch_id, role_id, full_name, email, phone, is_active)
  VALUES (
    NEW.id,
    '00000000-0000-0000-0000-000000000001',
    v_role_id,
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1)),
    NEW.email,
    NEW.raw_user_meta_data->>'phone',
    TRUE
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user();
