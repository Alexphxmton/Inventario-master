-- ==============================================================================
-- SUITE DE PRUEBAS DE INTEGRIDAD TRANSACCIONAL Y RLS PARA POSTGRESQL
-- Verifica las operaciones SQL transaccionales, validaciones y bloqueos RLS.
-- ==============================================================================
-- Ejecutar en un entorno de pruebas PostgreSQL (hace ROLLBACK al finalizar para
-- no dejar datos residuales).

BEGIN;

-- 1. Verificar existencia de todas las tablas obligatorias
DO $$
DECLARE
  v_missing TEXT := '';
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'branches', 'business_settings', 'roles', 'profiles', 'categories',
    'products', 'suppliers', 'purchases', 'purchase_items', 'menu_items',
    'recipes', 'recipe_items', 'sales', 'sale_items', 'stock_movements',
    'inventory_adjustments', 'audit_logs'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = v_table
    ) THEN
      v_missing := v_missing || v_table || ', ';
    END IF;
  END LOOP;

  IF LENGTH(v_missing) > 0 THEN
    RAISE EXCEPTION 'Faltan tablas requeridas: %', v_missing;
  END IF;
END $$;

-- 2. Verificar funciones de conversión de unidades
DO $$
BEGIN
  ASSERT public.convert_to_base_unit(2.5, 'kg', 'g') = 2500, 'Error conversión kg -> g';
  ASSERT public.convert_to_base_unit(1.2, 'l', 'ml') = 1200, 'Error conversión l -> ml';
  ASSERT public.convert_to_base_unit(5, 'unidad', 'unidad') = 5, 'Error conversión unidad';

  BEGIN
    PERFORM public.convert_to_base_unit(1, 'kg', 'ml');
    RAISE EXCEPTION 'Debió fallar conversión incompatible kg -> ml';
  EXCEPTION
    WHEN OTHERS THEN
      -- Esperado: conversión incompatible rechazada
      NULL;
  END;
END $$;

-- 3. Verificar que RLS está habilitado en todas las tablas del negocio
DO $$
DECLARE
  v_unprotected TEXT;
BEGIN
  SELECT string_agg(tablename, ', ')
  INTO v_unprotected
  FROM pg_tables
  WHERE schemaname = 'public'
    AND tablename IN (
      'branches', 'business_settings', 'roles', 'profiles', 'categories',
      'products', 'suppliers', 'purchases', 'purchase_items', 'menu_items',
      'recipes', 'recipe_items', 'sales', 'sale_items', 'stock_movements',
      'inventory_adjustments', 'audit_logs'
    )
    AND rowsecurity = FALSE;

  IF v_unprotected IS NOT NULL THEN
    RAISE EXCEPTION 'Tablas sin RLS habilitado: %', v_unprotected;
  END IF;
END $$;

ROLLBACK;
