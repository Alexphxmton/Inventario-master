-- ==============================================================================
-- DATOS DE DEMOSTRACIÓN (SEPARADOS DE PRODUCCIÓN)
-- ==============================================================================
-- INSTRUCCIONES:
-- 1. Ejecute primero las 3 migraciones en supabase/migrations/.
-- 2. Cree su primer usuario Administrador desde la pantalla de Registro de la app.
-- 3. Ejecute este script en el SQL Editor de Supabase para cargar:
--    - 10 categorías base
--    - 4 proveedores de ejemplo
--    - 14 ingredientes y productos de venta directa
--    - 5 productos del menú (Hamburguesa simple, doble, Salchipapa, Papas fritas, Gaseosa)
--    - Recetas activas configuradas (editables desde la aplicación)
--    - 1 compra inicial de abastecimiento (si existe un usuario en profiles)
-- ==============================================================================

DO $$
DECLARE
  v_branch_id UUID := '00000000-0000-0000-0000-000000000001';
  v_admin_id UUID;
  v_cat_carnes UUID;
  v_cat_panaderia UUID;
  v_cat_verduras UUID;
  v_cat_lacteos UUID;
  v_cat_embutidos UUID;
  v_cat_bebidas UUID;
  v_cat_salsas UUID;
  v_cat_aceites UUID;
  v_cat_envases UUID;
  v_cat_otros UUID;

  v_sup_1 UUID;
  v_sup_2 UUID;
  v_sup_3 UUID;

  v_prod_pan UUID;
  v_prod_carne UUID;
  v_prod_queso UUID;
  v_prod_tomate UUID;
  v_prod_lechuga UUID;
  v_prod_papa UUID;
  v_prod_salchicha UUID;
  v_prod_salsa UUID;
  v_prod_aceite UUID;
  v_prod_gaseosa UUID;
  v_prod_envase UUID;

  v_menu_hamb_simple UUID;
  v_menu_hamb_doble UUID;
  v_menu_salchipapa UUID;
  v_menu_papas UUID;
  v_menu_gaseosa UUID;

  v_rec_id UUID;
  v_purchase_id UUID;
BEGIN
  SELECT id INTO v_admin_id FROM public.profiles WHERE is_active = TRUE ORDER BY created_at ASC LIMIT 1;

  -- 1. CATEGORÍAS
  INSERT INTO public.categories (branch_id, name, description, color) VALUES
    (v_branch_id, 'Carnes', 'Carnes de res, pollo y preparados cárnicos', '#991b1b'),
    (v_branch_id, 'Panadería', 'Panes de hamburguesa, hot dog y masas', '#b45309'),
    (v_branch_id, 'Verduras', 'Vegetales frescos para preparación diaria', '#15803d'),
    (v_branch_id, 'Lácteos', 'Quesos, mantequillas y derivados', '#ca8a04'),
    (v_branch_id, 'Embutidos', 'Salchichas, chorizos y fiambres', '#c2410c'),
    (v_branch_id, 'Bebidas', 'Gaseosas, aguas y jugos de venta directa', '#0369a1'),
    (v_branch_id, 'Salsas y condimentos', 'Mayonesa, kétchup, mostaza y aderezos', '#be123c'),
    (v_branch_id, 'Aceites', 'Aceite vegetal para freidora y plancha', '#a16207'),
    (v_branch_id, 'Envases y empaques', 'Cajas, bolsas, vasos y servilletas', '#475569'),
    (v_branch_id, 'Otros', 'Insumos varios del establecimiento', '#334155')
  ON CONFLICT (branch_id, name) DO NOTHING;

  SELECT id INTO v_cat_carnes FROM public.categories WHERE branch_id = v_branch_id AND name = 'Carnes';
  SELECT id INTO v_cat_panaderia FROM public.categories WHERE branch_id = v_branch_id AND name = 'Panadería';
  SELECT id INTO v_cat_verduras FROM public.categories WHERE branch_id = v_branch_id AND name = 'Verduras';
  SELECT id INTO v_cat_lacteos FROM public.categories WHERE branch_id = v_branch_id AND name = 'Lácteos';
  SELECT id INTO v_cat_embutidos FROM public.categories WHERE branch_id = v_branch_id AND name = 'Embutidos';
  SELECT id INTO v_cat_bebidas FROM public.categories WHERE branch_id = v_branch_id AND name = 'Bebidas';
  SELECT id INTO v_cat_salsas FROM public.categories WHERE branch_id = v_branch_id AND name = 'Salsas y condimentos';
  SELECT id INTO v_cat_aceites FROM public.categories WHERE branch_id = v_branch_id AND name = 'Aceites';
  SELECT id INTO v_cat_envases FROM public.categories WHERE branch_id = v_branch_id AND name = 'Envases y empaques';
  SELECT id INTO v_cat_otros FROM public.categories WHERE branch_id = v_branch_id AND name = 'Otros';

  -- 2. PROVEEDORES DE PRUEBA
  INSERT INTO public.suppliers (branch_id, name, nit, phone, address, email, notes)
  VALUES
    (v_branch_id, 'Frigorífico Los Andes (DEMO)', '1020304050', '71500100', 'Zona Mercado Abasto', 'ventas@losandes.demo', 'Proveedor demo de carnes y embutidos')
  ON CONFLICT DO NOTHING;
  SELECT id INTO v_sup_1 FROM public.suppliers WHERE branch_id = v_branch_id AND name LIKE 'Frigorífico Los Andes%' LIMIT 1;

  INSERT INTO public.suppliers (branch_id, name, nit, phone, address, email, notes)
  VALUES
    (v_branch_id, 'Panificadora Central (DEMO)', '2030405060', '72500200', 'Av. Blanco Galindo km 3', 'pedidos@pancentral.demo', 'Entrega diaria de pan de hamburguesa')
  ON CONFLICT DO NOTHING;
  SELECT id INTO v_sup_2 FROM public.suppliers WHERE branch_id = v_branch_id AND name LIKE 'Panificadora Central%' LIMIT 1;

  INSERT INTO public.suppliers (branch_id, name, nit, phone, address, email, notes)
  VALUES
    (v_branch_id, 'Distribuidora Mayorista La Paz (DEMO)', '3040506070', '73500300', 'Av. Buenos Aires #450', 'contacto@mayorista.demo', 'Bebidas, aceites, salsas y verduras')
  ON CONFLICT DO NOTHING;
  SELECT id INTO v_sup_3 FROM public.suppliers WHERE branch_id = v_branch_id AND name LIKE 'Distribuidora Mayorista%' LIMIT 1;

  -- 3. PRODUCTOS E INGREDIENTES
  INSERT INTO public.products (branch_id, sku, name, description, category_id, unit, unit_cost, sale_price, min_stock, is_direct_sale)
  VALUES
    (v_branch_id, 'ING-PAN-001', 'Pan de hamburguesa', 'Pan brioche artesanal para hamburguesa', v_cat_panaderia, 'unidad', 1.20, NULL, 30, FALSE),
    (v_branch_id, 'ING-CAR-001', 'Carne para hamburguesa (120g)', 'Medallón de carne de res molida', v_cat_carnes, 'unidad', 4.50, NULL, 30, FALSE),
    (v_branch_id, 'ING-LAC-001', 'Queso cheddar en láminas', 'Lámina individual de queso cheddar', v_cat_lacteos, 'unidad', 1.10, NULL, 30, FALSE),
    (v_branch_id, 'ING-VER-001', 'Tomate fresco', 'Tomate perita seleccionado', v_cat_verduras, 'kg', 8.00, NULL, 2, FALSE),
    (v_branch_id, 'ING-VER-002', 'Lechuga crespa', 'Lechuga hidropónica lavada', v_cat_verduras, 'kg', 12.00, NULL, 1.5, FALSE),
    (v_branch_id, 'ING-VER-003', 'Papa holandesa', 'Papa pelada y cortada para freír', v_cat_verduras, 'kg', 7.50, NULL, 10, FALSE),
    (v_branch_id, 'ING-EMB-001', 'Salchicha vienesa', 'Salchicha tipo vienesa de primera', v_cat_embutidos, 'unidad', 1.50, NULL, 40, FALSE),
    (v_branch_id, 'ING-SAL-001', 'Salsa de la casa / aderezo', 'Mezcla de salsas para salchipapa y hamburguesa', v_cat_salsas, 'l', 22.00, NULL, 2, FALSE),
    (v_branch_id, 'ING-ACE-001', 'Aceite vegetal refinado', 'Aceite para fritura profunda', v_cat_aceites, 'l', 14.00, NULL, 5, FALSE),
    (v_branch_id, 'BEB-GAS-001', 'Gaseosa personal 500ml', 'Bebida gaseosa embotellada de venta directa', v_cat_bebidas, 'unidad', 4.00, 7.00, 24, TRUE),
    (v_branch_id, 'ENV-CAJ-001', 'Caja de cartón para llevar', 'Empaque térmico desechable', v_cat_envases, 'paquete', 35.00, NULL, 3, FALSE)
  ON CONFLICT (branch_id, sku) DO NOTHING;

  SELECT id INTO v_prod_pan FROM public.products WHERE branch_id = v_branch_id AND sku = 'ING-PAN-001';
  SELECT id INTO v_prod_carne FROM public.products WHERE branch_id = v_branch_id AND sku = 'ING-CAR-001';
  SELECT id INTO v_prod_queso FROM public.products WHERE branch_id = v_branch_id AND sku = 'ING-LAC-001';
  SELECT id INTO v_prod_tomate FROM public.products WHERE branch_id = v_branch_id AND sku = 'ING-VER-001';
  SELECT id INTO v_prod_lechuga FROM public.products WHERE branch_id = v_branch_id AND sku = 'ING-VER-002';
  SELECT id INTO v_prod_papa FROM public.products WHERE branch_id = v_branch_id AND sku = 'ING-VER-003';
  SELECT id INTO v_prod_salchicha FROM public.products WHERE branch_id = v_branch_id AND sku = 'ING-EMB-001';
  SELECT id INTO v_prod_salsa FROM public.products WHERE branch_id = v_branch_id AND sku = 'ING-SAL-001';
  SELECT id INTO v_prod_aceite FROM public.products WHERE branch_id = v_branch_id AND sku = 'ING-ACE-001';
  SELECT id INTO v_prod_gaseosa FROM public.products WHERE branch_id = v_branch_id AND sku = 'BEB-GAS-001';
  SELECT id INTO v_prod_envase FROM public.products WHERE branch_id = v_branch_id AND sku = 'ENV-CAJ-001';

  -- 4. PRODUCTOS DEL MENÚ Y RECETAS DE EJEMPLO (EDITABLES)
  INSERT INTO public.menu_items (branch_id, sku, name, description, category_name, sale_price, item_type, direct_product_id, direct_quantity, direct_unit)
  VALUES
    (v_branch_id, 'MNU-HAM-01', 'Hamburguesa simple', 'Pan, carne de res, queso cheddar, tomate y lechuga', 'Hamburguesas', 18.00, 'prepared', NULL, NULL, NULL),
    (v_branch_id, 'MNU-HAM-02', 'Hamburguesa doble', 'Doble carne de res, doble queso cheddar, tomate y lechuga', 'Hamburguesas', 26.00, 'prepared', NULL, NULL, NULL),
    (v_branch_id, 'MNU-SAL-01', 'Salchipapa', 'Porción de papas fritas con salchicha y salsa', 'Salchipapas', 16.00, 'prepared', NULL, NULL, NULL),
    (v_branch_id, 'MNU-PAP-01', 'Papas fritas', 'Porción individual de papas fritas crujientes', 'Guarniciones', 10.00, 'prepared', NULL, NULL, NULL),
    (v_branch_id, 'MNU-BEB-01', 'Gaseosa 500ml', 'Bebida gaseosa fría de venta directa', 'Bebidas', 7.00, 'direct_sale', v_prod_gaseosa, 1, 'unidad')
  ON CONFLICT (branch_id, sku) DO NOTHING;

  SELECT id INTO v_menu_hamb_simple FROM public.menu_items WHERE branch_id = v_branch_id AND sku = 'MNU-HAM-01';
  SELECT id INTO v_menu_hamb_doble FROM public.menu_items WHERE branch_id = v_branch_id AND sku = 'MNU-HAM-02';
  SELECT id INTO v_menu_salchipapa FROM public.menu_items WHERE branch_id = v_branch_id AND sku = 'MNU-SAL-01';
  SELECT id INTO v_menu_papas FROM public.menu_items WHERE branch_id = v_branch_id AND sku = 'MNU-PAP-01';

  -- Receta: Hamburguesa simple
  IF NOT EXISTS (SELECT 1 FROM public.recipes WHERE menu_item_id = v_menu_hamb_simple) THEN
    INSERT INTO public.recipes (branch_id, menu_item_id, version, name, notes, is_active, created_by)
    VALUES (v_branch_id, v_menu_hamb_simple, 1, 'Receta Estándar Hamburguesa Simple', 'Cantidades de ejemplo editables', TRUE, v_admin_id)
    RETURNING id INTO v_rec_id;
    INSERT INTO public.recipe_items (recipe_id, product_id, quantity, unit, quantity_base) VALUES
      (v_rec_id, v_prod_pan, 1, 'unidad', 1),
      (v_rec_id, v_prod_carne, 1, 'unidad', 1),
      (v_rec_id, v_prod_queso, 1, 'unidad', 1),
      (v_rec_id, v_prod_tomate, 30, 'g', 30),
      (v_rec_id, v_prod_lechuga, 20, 'g', 20);
  END IF;

  -- Receta: Hamburguesa doble
  IF NOT EXISTS (SELECT 1 FROM public.recipes WHERE menu_item_id = v_menu_hamb_doble) THEN
    INSERT INTO public.recipes (branch_id, menu_item_id, version, name, notes, is_active, created_by)
    VALUES (v_branch_id, v_menu_hamb_doble, 1, 'Receta Estándar Hamburguesa Doble', 'Cantidades de ejemplo editables', TRUE, v_admin_id)
    RETURNING id INTO v_rec_id;
    INSERT INTO public.recipe_items (recipe_id, product_id, quantity, unit, quantity_base) VALUES
      (v_rec_id, v_prod_pan, 1, 'unidad', 1),
      (v_rec_id, v_prod_carne, 2, 'unidad', 2),
      (v_rec_id, v_prod_queso, 2, 'unidad', 2),
      (v_rec_id, v_prod_tomate, 40, 'g', 40),
      (v_rec_id, v_prod_lechuga, 25, 'g', 25);
  END IF;

  -- Receta: Salchipapa
  IF NOT EXISTS (SELECT 1 FROM public.recipes WHERE menu_item_id = v_menu_salchipapa) THEN
    INSERT INTO public.recipes (branch_id, menu_item_id, version, name, notes, is_active, created_by)
    VALUES (v_branch_id, v_menu_salchipapa, 1, 'Receta Estándar Salchipapa', 'Cantidades de ejemplo editables', TRUE, v_admin_id)
    RETURNING id INTO v_rec_id;
    INSERT INTO public.recipe_items (recipe_id, product_id, quantity, unit, quantity_base) VALUES
      (v_rec_id, v_prod_papa, 200, 'g', 200),
      (v_rec_id, v_prod_salchicha, 2, 'unidad', 2),
      (v_rec_id, v_prod_salsa, 20, 'ml', 20),
      (v_rec_id, v_prod_aceite, 15, 'ml', 15);
  END IF;

  -- Receta: Papas fritas
  IF NOT EXISTS (SELECT 1 FROM public.recipes WHERE menu_item_id = v_menu_papas) THEN
    INSERT INTO public.recipes (branch_id, menu_item_id, version, name, notes, is_active, created_by)
    VALUES (v_branch_id, v_menu_papas, 1, 'Receta Estándar Papas Fritas', 'Cantidades de ejemplo editables', TRUE, v_admin_id)
    RETURNING id INTO v_rec_id;
    INSERT INTO public.recipe_items (recipe_id, product_id, quantity, unit, quantity_base) VALUES
      (v_rec_id, v_prod_papa, 250, 'g', 250),
      (v_rec_id, v_prod_aceite, 15, 'ml', 15);
  END IF;

  -- 5. COMPRA INICIAL DE STOCK DE DEMOSTRACIÓN (Solo si ya existe un usuario y no hay compras previas)
  IF v_admin_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.purchases WHERE branch_id = v_branch_id) THEN
    v_purchase_id := gen_random_uuid();
    INSERT INTO public.purchases (
      id, branch_id, purchase_number, supplier_id, purchase_date, invoice_number,
      subtotal, total, notes, status, idempotency_key, created_by
    ) VALUES (
      v_purchase_id, v_branch_id, 'CMP-DEMO-001', v_sup_3, now(), 'FAC-DEMO-001',
      1637.00, 1637.00, 'Stock inicial de demostración', 'confirmed', 'seed-demo-purchase-001', v_admin_id
    );

    INSERT INTO public.purchase_items (purchase_id, product_id, quantity, unit, quantity_base, unit_cost, subtotal) VALUES
      (v_purchase_id, v_prod_pan, 100, 'unidad', 100, 1.20, 120.00),
      (v_purchase_id, v_prod_carne, 100, 'unidad', 100, 4.50, 450.00),
      (v_purchase_id, v_prod_queso, 100, 'unidad', 100, 1.10, 110.00),
      (v_purchase_id, v_prod_tomate, 10, 'kg', 10000, 8.00, 80.00),
      (v_purchase_id, v_prod_lechuga, 5, 'kg', 5000, 12.00, 60.00),
      (v_purchase_id, v_prod_papa, 30, 'kg', 30000, 7.50, 225.00),
      (v_purchase_id, v_prod_salchicha, 100, 'unidad', 100, 1.50, 150.00),
      (v_purchase_id, v_prod_salsa, 5, 'l', 5000, 22.00, 110.00),
      (v_purchase_id, v_prod_aceite, 10, 'l', 10000, 14.00, 140.00),
      (v_purchase_id, v_prod_gaseosa, 48, 'unidad', 48, 4.00, 192.00);

    UPDATE public.products SET current_stock_base = 100 WHERE id IN (v_prod_pan, v_prod_carne, v_prod_queso, v_prod_salchicha);
    UPDATE public.products SET current_stock_base = 10000 WHERE id IN (v_prod_tomate, v_prod_aceite);
    UPDATE public.products SET current_stock_base = 5000 WHERE id IN (v_prod_lechuga, v_prod_salsa);
    UPDATE public.products SET current_stock_base = 30000 WHERE id = v_prod_papa;
    UPDATE public.products SET current_stock_base = 48 WHERE id = v_prod_gaseosa;

    INSERT INTO public.stock_movements (
      branch_id, product_id, movement_type, direction, quantity_base, display_quantity, display_unit,
      previous_stock_base, new_stock_base, unit_cost_base, total_cost, reference_type, reference_id, reference_code, notes, created_by
    )
    SELECT
      v_branch_id, pi.product_id, 'purchase_in', 'in', pi.quantity_base, pi.quantity, pi.unit,
      0, pi.quantity_base, pi.unit_cost / public.get_unit_conversion_factor(pi.unit), pi.subtotal,
      'purchase', v_purchase_id, 'CMP-DEMO-001', 'Carga inicial de demostración', v_admin_id
    FROM public.purchase_items pi
    WHERE pi.purchase_id = v_purchase_id;
  END IF;
END $$;
