-- ==============================================================================
-- LIMPIEZA DE DATOS DE DEMOSTRACIÓN PARA PASE A PRODUCCIÓN
-- ==============================================================================
-- PRECAUCIÓN: Este script elimina todas las operaciones transaccionales, recetas,
-- productos, proveedores y categorías para iniciar el local con datos reales.
-- NO elimina los usuarios registrados ni los roles del sistema.
-- ==============================================================================

BEGIN;

-- Deshabilitar temporalmente el trigger de inmutabilidad únicamente durante el reset administrativo
ALTER TABLE public.stock_movements DISABLE TRIGGER trg_stock_movements_immutable;
ALTER TABLE public.products DISABLE TRIGGER trg_prevent_product_delete;

TRUNCATE TABLE
  public.audit_logs,
  public.stock_movements,
  public.inventory_adjustments,
  public.sale_items,
  public.sales,
  public.purchase_items,
  public.purchases,
  public.recipe_items,
  public.recipes,
  public.menu_items,
  public.products,
  public.suppliers,
  public.categories
RESTART IDENTITY CASCADE;

ALTER TABLE public.stock_movements ENABLE TRIGGER trg_stock_movements_immutable;
ALTER TABLE public.products ENABLE TRIGGER trg_prevent_product_delete;

ALTER SEQUENCE public.purchase_number_seq RESTART WITH 1;
ALTER SEQUENCE public.sale_number_seq RESTART WITH 1;
ALTER SEQUENCE public.adjustment_number_seq RESTART WITH 1;

COMMIT;
