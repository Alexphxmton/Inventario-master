-- ==============================================================================
-- MIGRACIÓN 003: FUNCIONES RPC TRANSACCIONALES Y CONSULTAS ANALÍTICAS
-- Todas las operaciones críticas corren dentro de transacciones atómicas en PostgreSQL
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. REGISTRAR COMPRA E INGRESO DE INVENTARIO (Con costo promedio ponderado)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_register_purchase(
  p_supplier_id UUID,
  p_purchase_date TIMESTAMPTZ,
  p_invoice_number TEXT,
  p_notes TEXT,
  p_items JSONB,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_role_code TEXT;
  v_branch_id UUID;
  v_existing_purchase RECORD;
  v_purchase_id UUID;
  v_purchase_number TEXT;
  v_subtotal NUMERIC(18, 2) := 0;
  v_item JSONB;
  v_product RECORD;
  v_qty NUMERIC(18, 4);
  v_unit TEXT;
  v_unit_cost NUMERIC(18, 4);
  v_qty_base NUMERIC(18, 4);
  v_item_subtotal NUMERIC(18, 2);
  v_item_factor NUMERIC(18, 6);
  v_old_cost_base NUMERIC(18, 6);
  v_new_cost_base NUMERIC(18, 6);
  v_total_stock_base NUMERIC(18, 4);
  v_new_avg_cost_base NUMERIC(18, 6);
  v_new_display_cost NUMERIC(18, 4);
  v_prev_stock_base NUMERIC(18, 4);
  v_new_stock_base NUMERIC(18, 4);
BEGIN
  -- Verificar autenticación y permisos
  SELECT r.code, p.branch_id
  INTO v_role_code, v_branch_id
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = v_user_id AND p.is_active = TRUE;

  IF v_role_code IS NULL OR v_role_code NOT IN ('admin', 'inventory_manager') THEN
    RAISE EXCEPTION 'No tiene permisos para registrar compras.';
  END IF;

  -- Idempotencia para evitar registros duplicados
  IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
    SELECT id, purchase_number, total
    INTO v_existing_purchase
    FROM public.purchases
    WHERE idempotency_key = p_idempotency_key;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'purchase_id', v_existing_purchase.id,
        'purchase_number', v_existing_purchase.purchase_number,
        'total', v_existing_purchase.total,
        'already_processed', TRUE
      );
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'La compra debe incluir al menos un producto.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.suppliers
    WHERE id = p_supplier_id AND branch_id = v_branch_id AND is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'El proveedor seleccionado no existe o está inactivo.';
  END IF;

  v_purchase_id := gen_random_uuid();
  v_purchase_number := 'CMP-' || LPAD(nextval('public.purchase_number_seq')::TEXT, 6, '0');

  -- Bloquear productos en orden determinístico por UUID para prevenir deadlocks
  PERFORM id
  FROM public.products
  WHERE branch_id = v_branch_id
    AND id IN (
      SELECT DISTINCT (elem->>'product_id')::UUID
      FROM jsonb_array_elements(p_items) AS elem
    )
  ORDER BY id
  FOR UPDATE;

  -- Insertar cabecera inicial (se actualiza subtotal/total luego de procesar ítems)
  INSERT INTO public.purchases (
    id, branch_id, purchase_number, supplier_id, purchase_date,
    invoice_number, subtotal, total, notes, status, idempotency_key, created_by
  ) VALUES (
    v_purchase_id, v_branch_id, v_purchase_number, p_supplier_id,
    COALESCE(p_purchase_date, now()), NULLIF(TRIM(p_invoice_number), ''),
    0, 0, NULLIF(TRIM(p_notes), ''), 'confirmed', NULLIF(TRIM(p_idempotency_key), ''), v_user_id
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::NUMERIC;
    v_unit := v_item->>'unit';
    v_unit_cost := (v_item->>'unit_cost')::NUMERIC;

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Todas las cantidades de compra deben ser mayores a cero.';
    END IF;
    IF v_unit_cost IS NULL OR v_unit_cost < 0 THEN
      RAISE EXCEPTION 'El costo unitario no puede ser negativo.';
    END IF;

    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND branch_id = v_branch_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Producto no encontrado en la sucursal.';
    END IF;
    IF NOT v_product.is_active THEN
      RAISE EXCEPTION 'El producto "%" está inactivo y no puede recibir compras.', v_product.name;
    END IF;

    v_qty_base := public.convert_to_base_unit(v_qty, v_unit, v_product.base_unit);
    v_item_factor := public.get_unit_conversion_factor(v_unit);
    v_item_subtotal := ROUND(v_qty * v_unit_cost, 2);
    v_subtotal := v_subtotal + v_item_subtotal;

    -- Costo promedio ponderado en unidad base
    v_prev_stock_base := v_product.current_stock_base;
    v_new_stock_base := v_prev_stock_base + v_qty_base;
    v_old_cost_base := v_product.unit_cost / v_product.unit_conversion_factor;
    v_new_cost_base := v_unit_cost / v_item_factor;

    v_total_stock_base := v_new_stock_base;
    IF v_total_stock_base > 0 THEN
      v_new_avg_cost_base := ((v_prev_stock_base * v_old_cost_base) + (v_qty_base * v_new_cost_base)) / v_total_stock_base;
    ELSE
      v_new_avg_cost_base := v_new_cost_base;
    END IF;
    v_new_display_cost := ROUND(v_new_avg_cost_base * v_product.unit_conversion_factor, 4);

    INSERT INTO public.purchase_items (
      purchase_id, product_id, quantity, unit, quantity_base, unit_cost, subtotal
    ) VALUES (
      v_purchase_id, v_product.id, v_qty, v_unit, v_qty_base, v_unit_cost, v_item_subtotal
    );

    UPDATE public.products
    SET current_stock_base = v_new_stock_base,
        unit_cost = v_new_display_cost
    WHERE id = v_product.id;

    INSERT INTO public.stock_movements (
      branch_id, product_id, movement_type, direction,
      quantity_base, display_quantity, display_unit,
      previous_stock_base, new_stock_base, unit_cost_base, total_cost,
      reference_type, reference_id, reference_code, notes, created_by
    ) VALUES (
      v_branch_id, v_product.id, 'purchase_in', 'in',
      v_qty_base, v_qty, v_unit,
      v_prev_stock_base, v_new_stock_base, v_new_cost_base, v_item_subtotal,
      'purchase', v_purchase_id, v_purchase_number,
      COALESCE(NULLIF(TRIM(p_notes), ''), 'Ingreso por compra ' || v_purchase_number),
      v_user_id
    );
  END LOOP;

  UPDATE public.purchases
  SET subtotal = v_subtotal,
      total = v_subtotal
  WHERE id = v_purchase_id;

  INSERT INTO public.audit_logs (branch_id, user_id, action, entity_type, entity_id, new_data, details)
  VALUES (
    v_branch_id, v_user_id, 'CREATE_PURCHASE', 'purchase', v_purchase_id,
    jsonb_build_object('purchase_number', v_purchase_number, 'total', v_subtotal, 'items_count', jsonb_array_length(p_items)),
    'Compra registrada: ' || v_purchase_number
  );

  RETURN jsonb_build_object(
    'purchase_id', v_purchase_id,
    'purchase_number', v_purchase_number,
    'total', v_subtotal,
    'already_processed', FALSE
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. ANULAR COMPRA (Genera movimientos compensatorios, mantiene historial)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_cancel_purchase(
  p_purchase_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_role_code TEXT;
  v_branch_id UUID;
  v_purchase RECORD;
  v_item RECORD;
  v_product RECORD;
  v_missing TEXT := '';
  v_new_stock_base NUMERIC(18, 4);
BEGIN
  SELECT r.code, p.branch_id
  INTO v_role_code, v_branch_id
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = v_user_id AND p.is_active = TRUE;

  IF v_role_code IS NULL OR v_role_code <> 'admin' THEN
    RAISE EXCEPTION 'Solo un Administrador puede anular compras.';
  END IF;

  IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Debe indicar un motivo válido para anular la compra.';
  END IF;

  SELECT *
  INTO v_purchase
  FROM public.purchases
  WHERE id = p_purchase_id AND branch_id = v_branch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Compra no encontrada.';
  END IF;

  IF v_purchase.status = 'cancelled' THEN
    RAISE EXCEPTION 'La compra % ya fue anulada anteriormente.', v_purchase.purchase_number;
  END IF;

  -- Bloquear productos involucrados
  PERFORM id
  FROM public.products
  WHERE id IN (SELECT DISTINCT product_id FROM public.purchase_items WHERE purchase_id = p_purchase_id)
  ORDER BY id
  FOR UPDATE;

  -- Validar stock suficiente para revertir sin generar stock negativo
  FOR v_item IN
    SELECT pi.product_id, SUM(pi.quantity_base) AS total_qty_base, pr.name, pr.current_stock_base, pr.base_unit
    FROM public.purchase_items pi
    JOIN public.products pr ON pr.id = pi.product_id
    WHERE pi.purchase_id = p_purchase_id
    GROUP BY pi.product_id, pr.name, pr.current_stock_base, pr.base_unit
  LOOP
    IF v_item.current_stock_base < v_item.total_qty_base THEN
      v_missing := v_missing || format('%s (disponible: %s %s, requerido para anular: %s %s); ',
        v_item.name, v_item.current_stock_base, v_item.base_unit, v_item.total_qty_base, v_item.base_unit);
    END IF;
  END LOOP;

  IF LENGTH(v_missing) > 0 THEN
    RAISE EXCEPTION 'No se puede anular la compra porque parte del stock ya fue consumido: %', v_missing;
  END IF;

  -- Generar movimientos compensatorios por cada línea de compra
  FOR v_item IN
    SELECT * FROM public.purchase_items WHERE purchase_id = p_purchase_id
  LOOP
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id;
    v_new_stock_base := v_product.current_stock_base - v_item.quantity_base;

    UPDATE public.products
    SET current_stock_base = v_new_stock_base
    WHERE id = v_product.id;

    INSERT INTO public.stock_movements (
      branch_id, product_id, movement_type, direction,
      quantity_base, display_quantity, display_unit,
      previous_stock_base, new_stock_base, unit_cost_base, total_cost,
      reference_type, reference_id, reference_code, notes, created_by
    ) VALUES (
      v_branch_id, v_product.id, 'purchase_cancel_out', 'out',
      v_item.quantity_base, v_item.quantity, v_item.unit,
      v_product.current_stock_base, v_new_stock_base,
      v_item.unit_cost / public.get_unit_conversion_factor(v_item.unit), v_item.subtotal,
      'purchase_cancellation', v_purchase.id, v_purchase.purchase_number,
      'Anulación de compra: ' || TRIM(p_reason), v_user_id
    );
  END LOOP;

  UPDATE public.purchases
  SET status = 'cancelled',
      cancelled_by = v_user_id,
      cancelled_at = now(),
      cancellation_reason = TRIM(p_reason)
  WHERE id = v_purchase.id;

  INSERT INTO public.audit_logs (branch_id, user_id, action, entity_type, entity_id, new_data, details)
  VALUES (
    v_branch_id, v_user_id, 'CANCEL_PURCHASE', 'purchase', v_purchase.id,
    jsonb_build_object('purchase_number', v_purchase.purchase_number, 'reason', TRIM(p_reason)),
    'Compra anulada: ' || v_purchase.purchase_number
  );

  RETURN jsonb_build_object(
    'purchase_id', v_purchase.id,
    'purchase_number', v_purchase.purchase_number,
    'status', 'cancelled'
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. REGISTRAR VENTA CON DESCUENTO AUTOMÁTICO DE RECETAS E INGREDIENTES
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_register_sale(
  p_sale_date TIMESTAMPTZ,
  p_notes TEXT,
  p_items JSONB,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_role_code TEXT;
  v_branch_id UUID;
  v_existing_sale RECORD;
  v_sale_id UUID;
  v_sale_number TEXT;
  v_total NUMERIC(18, 2) := 0;
  v_total_estimated_cost NUMERIC(18, 2) := 0;
  v_item JSONB;
  v_menu_item RECORD;
  v_recipe RECORD;
  v_rec_item RECORD;
  v_sale_qty NUMERIC(18, 4);
  v_unit_price NUMERIC(18, 2);
  v_item_subtotal NUMERIC(18, 2);
  v_item_est_unit_cost NUMERIC(18, 4);
  v_direct_qty_base NUMERIC(18, 4);
  v_req RECORD;
  v_product RECORD;
  v_missing_list TEXT := '';
  v_new_stock_base NUMERIC(18, 4);
  v_cost_per_base NUMERIC(18, 6);
BEGIN
  SELECT r.code, p.branch_id
  INTO v_role_code, v_branch_id
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = v_user_id AND p.is_active = TRUE;

  IF v_role_code IS NULL THEN
    RAISE EXCEPTION 'Usuario inactivo o no autorizado.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
    SELECT id, sale_number, total
    INTO v_existing_sale
    FROM public.sales
    WHERE idempotency_key = p_idempotency_key;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'sale_id', v_existing_sale.id,
        'sale_number', v_existing_sale.sale_number,
        'total', v_existing_sale.total,
        'already_processed', TRUE
      );
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'La venta debe contener al menos un producto del menú.';
  END IF;

  -- Tablas temporales por transacción para consolidar consumo de ingredientes y líneas de venta
  CREATE TEMP TABLE tmp_sale_requirements (
    product_id UUID PRIMARY KEY,
    total_qty_base NUMERIC(18, 4) NOT NULL DEFAULT 0
  ) ON COMMIT DROP;

  CREATE TEMP TABLE tmp_sale_lines (
    menu_item_id UUID NOT NULL,
    recipe_id UUID NULL,
    quantity NUMERIC(18, 4) NOT NULL,
    unit_price NUMERIC(18, 2) NOT NULL,
    subtotal NUMERIC(18, 2) NOT NULL,
    estimated_unit_cost NUMERIC(18, 4) NOT NULL DEFAULT 0
  ) ON COMMIT DROP;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_sale_qty := (v_item->>'quantity')::NUMERIC;
    IF v_sale_qty IS NULL OR v_sale_qty <= 0 THEN
      RAISE EXCEPTION 'La cantidad vendida debe ser mayor a cero.';
    END IF;

    SELECT *
    INTO v_menu_item
    FROM public.menu_items
    WHERE id = (v_item->>'menu_item_id')::UUID AND branch_id = v_branch_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Producto del menú no encontrado.';
    END IF;
    IF NOT v_menu_item.is_active THEN
      RAISE EXCEPTION 'El producto del menú "%" está inactivo.', v_menu_item.name;
    END IF;

    v_unit_price := COALESCE(NULLIF((v_item->>'unit_price')::NUMERIC, NULL), v_menu_item.sale_price);
    IF v_unit_price < 0 THEN
      RAISE EXCEPTION 'El precio unitario no puede ser negativo.';
    END IF;
    v_item_subtotal := ROUND(v_sale_qty * v_unit_price, 2);
    v_total := v_total + v_item_subtotal;
    v_item_est_unit_cost := 0;

    IF v_menu_item.item_type = 'direct_sale' THEN
      SELECT * INTO v_product FROM public.products WHERE id = v_menu_item.direct_product_id;
      IF NOT FOUND OR NOT v_product.is_active THEN
        RAISE EXCEPTION 'El producto de inventario vinculado a "%" no está disponible.', v_menu_item.name;
      END IF;

      v_direct_qty_base := public.convert_to_base_unit(
        v_menu_item.direct_quantity * v_sale_qty,
        v_menu_item.direct_unit,
        v_product.base_unit
      );
      v_cost_per_base := v_product.unit_cost / v_product.unit_conversion_factor;
      v_item_est_unit_cost := ROUND((v_direct_qty_base / v_sale_qty) * v_cost_per_base, 4);

      INSERT INTO tmp_sale_requirements (product_id, total_qty_base)
      VALUES (v_product.id, v_direct_qty_base)
      ON CONFLICT (product_id)
      DO UPDATE SET total_qty_base = tmp_sale_requirements.total_qty_base + EXCLUDED.total_qty_base;

      INSERT INTO tmp_sale_lines (menu_item_id, recipe_id, quantity, unit_price, subtotal, estimated_unit_cost)
      VALUES (v_menu_item.id, NULL, v_sale_qty, v_unit_price, v_item_subtotal, v_item_est_unit_cost);
    ELSE
      SELECT *
      INTO v_recipe
      FROM public.recipes
      WHERE menu_item_id = v_menu_item.id AND is_active = TRUE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'El plato "%" no tiene una receta activa configurada.', v_menu_item.name;
      END IF;

      IF NOT EXISTS (SELECT 1 FROM public.recipe_items WHERE recipe_id = v_recipe.id) THEN
        RAISE EXCEPTION 'La receta activa de "%" no tiene ingredientes asignados.', v_menu_item.name;
      END IF;

      FOR v_rec_item IN
        SELECT ri.*, pr.unit_cost, pr.unit_conversion_factor, pr.is_active AS product_active, pr.name AS product_name
        FROM public.recipe_items ri
        JOIN public.products pr ON pr.id = ri.product_id
        WHERE ri.recipe_id = v_recipe.id
      LOOP
        IF NOT v_rec_item.product_active THEN
          RAISE EXCEPTION 'El ingrediente "%" de la receta "%" está inactivo.', v_rec_item.product_name, v_menu_item.name;
        END IF;

        v_cost_per_base := v_rec_item.unit_cost / v_rec_item.unit_conversion_factor;
        v_item_est_unit_cost := v_item_est_unit_cost + (v_rec_item.quantity_base * v_cost_per_base);

        INSERT INTO tmp_sale_requirements (product_id, total_qty_base)
        VALUES (v_rec_item.product_id, ROUND(v_rec_item.quantity_base * v_sale_qty, 4))
        ON CONFLICT (product_id)
        DO UPDATE SET total_qty_base = tmp_sale_requirements.total_qty_base + EXCLUDED.total_qty_base;
      END LOOP;

      INSERT INTO tmp_sale_lines (menu_item_id, recipe_id, quantity, unit_price, subtotal, estimated_unit_cost)
      VALUES (v_menu_item.id, v_recipe.id, v_sale_qty, v_unit_price, v_item_subtotal, ROUND(v_item_est_unit_cost, 4));
    END IF;

    v_total_estimated_cost := v_total_estimated_cost + ROUND(v_item_est_unit_cost * v_sale_qty, 2);
  END LOOP;

  -- Bloquear todos los ingredientes requeridos en orden determinístico de UUID
  PERFORM p.id
  FROM public.products p
  JOIN tmp_sale_requirements req ON req.product_id = p.id
  ORDER BY p.id
  FOR UPDATE;

  -- Validar stock suficiente para todos los ingredientes antes de descontar
  FOR v_req IN
    SELECT req.product_id, req.total_qty_base, p.name, p.current_stock_base, p.unit, p.base_unit, p.unit_conversion_factor
    FROM tmp_sale_requirements req
    JOIN public.products p ON p.id = req.product_id
    ORDER BY p.name
  LOOP
    IF v_req.current_stock_base < v_req.total_qty_base THEN
      v_missing_list := v_missing_list || format(
        '%s (disponible: %s %s, requerido: %s %s); ',
        v_req.name,
        ROUND(v_req.current_stock_base / v_req.unit_conversion_factor, 3),
        v_req.unit,
        ROUND(v_req.total_qty_base / v_req.unit_conversion_factor, 3),
        v_req.unit
      );
    END IF;
  END LOOP;

  IF LENGTH(v_missing_list) > 0 THEN
    RAISE EXCEPTION 'Stock insuficiente para completar la venta. Ingredientes faltantes: %', v_missing_list;
  END IF;

  -- Crear registro de venta
  v_sale_id := gen_random_uuid();
  v_sale_number := 'VTA-' || LPAD(nextval('public.sale_number_seq')::TEXT, 6, '0');

  INSERT INTO public.sales (
    id, branch_id, sale_number, sale_date, total, estimated_cost, notes, status, idempotency_key, created_by
  ) VALUES (
    v_sale_id, v_branch_id, v_sale_number, COALESCE(p_sale_date, now()),
    v_total, v_total_estimated_cost, NULLIF(TRIM(p_notes), ''), 'confirmed', NULLIF(TRIM(p_idempotency_key), ''), v_user_id
  );

  INSERT INTO public.sale_items (sale_id, menu_item_id, recipe_id, quantity, unit_price, subtotal, estimated_unit_cost)
  SELECT v_sale_id, menu_item_id, recipe_id, quantity, unit_price, subtotal, estimated_unit_cost
  FROM tmp_sale_lines;

  -- Descontar stock y registrar movimientos de salida
  FOR v_req IN
    SELECT req.product_id, req.total_qty_base, p.current_stock_base, p.unit, p.unit_conversion_factor, p.unit_cost
    FROM tmp_sale_requirements req
    JOIN public.products p ON p.id = req.product_id
    ORDER BY p.id
  LOOP
    v_new_stock_base := v_req.current_stock_base - v_req.total_qty_base;
    v_cost_per_base := v_req.unit_cost / v_req.unit_conversion_factor;

    UPDATE public.products
    SET current_stock_base = v_new_stock_base
    WHERE id = v_req.product_id;

    INSERT INTO public.stock_movements (
      branch_id, product_id, movement_type, direction,
      quantity_base, display_quantity, display_unit,
      previous_stock_base, new_stock_base, unit_cost_base, total_cost,
      reference_type, reference_id, reference_code, notes, created_by
    ) VALUES (
      v_branch_id, v_req.product_id, 'sale_out', 'out',
      v_req.total_qty_base,
      ROUND(v_req.total_qty_base / v_req.unit_conversion_factor, 4),
      v_req.unit,
      v_req.current_stock_base, v_new_stock_base,
      v_cost_per_base, ROUND(v_req.total_qty_base * v_cost_per_base, 2),
      'sale', v_sale_id, v_sale_number,
      COALESCE(NULLIF(TRIM(p_notes), ''), 'Consumo por venta ' || v_sale_number),
      v_user_id
    );
  END LOOP;

  INSERT INTO public.audit_logs (branch_id, user_id, action, entity_type, entity_id, new_data, details)
  VALUES (
    v_branch_id, v_user_id, 'CREATE_SALE', 'sale', v_sale_id,
    jsonb_build_object('sale_number', v_sale_number, 'total', v_total, 'estimated_cost', v_total_estimated_cost),
    'Venta registrada: ' || v_sale_number
  );

  RETURN jsonb_build_object(
    'sale_id', v_sale_id,
    'sale_number', v_sale_number,
    'total', v_total,
    'estimated_cost', v_total_estimated_cost,
    'already_processed', FALSE
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. ANULAR VENTA (Restituye exactamente los ingredientes descontados)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_cancel_sale(
  p_sale_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_role_code TEXT;
  v_branch_id UUID;
  v_sale RECORD;
  v_mov RECORD;
  v_product RECORD;
  v_new_stock_base NUMERIC(18, 4);
BEGIN
  SELECT r.code, p.branch_id
  INTO v_role_code, v_branch_id
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = v_user_id AND p.is_active = TRUE;

  IF v_role_code IS NULL OR v_role_code <> 'admin' THEN
    RAISE EXCEPTION 'Solo un Administrador puede anular ventas.';
  END IF;

  IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Debe ingresar el motivo de anulación de la venta.';
  END IF;

  SELECT *
  INTO v_sale
  FROM public.sales
  WHERE id = p_sale_id AND branch_id = v_branch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venta no encontrada.';
  END IF;

  IF v_sale.status = 'cancelled' THEN
    RAISE EXCEPTION 'La venta % ya fue anulada previamente. No se permiten devoluciones duplicadas.', v_sale.sale_number;
  END IF;

  -- Bloquear productos de los movimientos originales de la venta
  PERFORM id
  FROM public.products
  WHERE id IN (
    SELECT DISTINCT product_id
    FROM public.stock_movements
    WHERE reference_type = 'sale' AND reference_id = v_sale.id AND movement_type = 'sale_out'
  )
  ORDER BY id
  FOR UPDATE;

  FOR v_mov IN
    SELECT *
    FROM public.stock_movements
    WHERE reference_type = 'sale' AND reference_id = v_sale.id AND movement_type = 'sale_out'
    ORDER BY product_id
  LOOP
    SELECT * INTO v_product FROM public.products WHERE id = v_mov.product_id;
    v_new_stock_base := v_product.current_stock_base + v_mov.quantity_base;

    UPDATE public.products
    SET current_stock_base = v_new_stock_base
    WHERE id = v_product.id;

    INSERT INTO public.stock_movements (
      branch_id, product_id, movement_type, direction,
      quantity_base, display_quantity, display_unit,
      previous_stock_base, new_stock_base, unit_cost_base, total_cost,
      reference_type, reference_id, reference_code, notes, created_by
    ) VALUES (
      v_branch_id, v_product.id, 'sale_cancel_in', 'in',
      v_mov.quantity_base, v_mov.display_quantity, v_mov.display_unit,
      v_product.current_stock_base, v_new_stock_base, v_mov.unit_cost_base, v_mov.total_cost,
      'sale_cancellation', v_sale.id, v_sale.sale_number,
      'Restitución por anulación de venta: ' || TRIM(p_reason), v_user_id
    );
  END LOOP;

  UPDATE public.sales
  SET status = 'cancelled',
      cancelled_by = v_user_id,
      cancelled_at = now(),
      cancellation_reason = TRIM(p_reason)
  WHERE id = v_sale.id;

  INSERT INTO public.audit_logs (branch_id, user_id, action, entity_type, entity_id, new_data, details)
  VALUES (
    v_branch_id, v_user_id, 'CANCEL_SALE', 'sale', v_sale.id,
    jsonb_build_object('sale_number', v_sale.sale_number, 'reason', TRIM(p_reason)),
    'Venta anulada y stock restituido: ' || v_sale.sale_number
  );

  RETURN jsonb_build_object(
    'sale_id', v_sale.id,
    'sale_number', v_sale.sale_number,
    'status', 'cancelled'
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. REGISTRAR AJUSTES, MERMAS, DESPERDICIOS Y DEVOLUCIONES
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_register_adjustment(
  p_product_id UUID,
  p_adjustment_type TEXT,
  p_quantity NUMERIC,
  p_unit TEXT,
  p_reason TEXT,
  p_notes TEXT DEFAULT NULL,
  p_adjustment_date TIMESTAMPTZ DEFAULT now(),
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_role_code TEXT;
  v_branch_id UUID;
  v_existing RECORD;
  v_product RECORD;
  v_qty_base NUMERIC(18, 4);
  v_new_stock_base NUMERIC(18, 4);
  v_direction TEXT;
  v_mov_type TEXT;
  v_adj_id UUID;
  v_adj_number TEXT;
  v_cost_per_base NUMERIC(18, 6);
BEGIN
  SELECT r.code, p.branch_id
  INTO v_role_code, v_branch_id
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = v_user_id AND p.is_active = TRUE;

  IF v_role_code IS NULL OR v_role_code NOT IN ('admin', 'inventory_manager') THEN
    RAISE EXCEPTION 'No tiene permisos para registrar ajustes o mermas.';
  END IF;

  IF p_adjustment_type NOT IN ('adjustment_in', 'adjustment_out', 'waste', 'return') THEN
    RAISE EXCEPTION 'Tipo de ajuste inválido: %.', p_adjustment_type;
  END IF;

  IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Debe especificar un motivo para el ajuste o merma.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
    SELECT id, adjustment_number
    INTO v_existing
    FROM public.inventory_adjustments
    WHERE idempotency_key = p_idempotency_key;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'adjustment_id', v_existing.id,
        'adjustment_number', v_existing.adjustment_number,
        'already_processed', TRUE
      );
    END IF;
  END IF;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = p_product_id AND branch_id = v_branch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado.';
  END IF;

  v_qty_base := public.convert_to_base_unit(p_quantity, p_unit, v_product.base_unit);

  IF p_adjustment_type IN ('adjustment_out', 'waste') THEN
    v_direction := 'out';
    v_mov_type := CASE WHEN p_adjustment_type = 'waste' THEN 'waste_out' ELSE 'adjustment_out' END;
    IF v_product.current_stock_base < v_qty_base THEN
      RAISE EXCEPTION 'Stock insuficiente para "%" (disponible: % %, requerido: % %).',
        v_product.name,
        ROUND(v_product.current_stock_base / v_product.unit_conversion_factor, 3),
        v_product.unit,
        p_quantity,
        p_unit;
    END IF;
    v_new_stock_base := v_product.current_stock_base - v_qty_base;
  ELSE
    v_direction := 'in';
    v_mov_type := CASE WHEN p_adjustment_type = 'return' THEN 'return_in' ELSE 'adjustment_in' END;
    v_new_stock_base := v_product.current_stock_base + v_qty_base;
  END IF;

  v_adj_id := gen_random_uuid();
  v_adj_number := 'AJU-' || LPAD(nextval('public.adjustment_number_seq')::TEXT, 6, '0');
  v_cost_per_base := v_product.unit_cost / v_product.unit_conversion_factor;

  INSERT INTO public.inventory_adjustments (
    id, branch_id, adjustment_number, product_id, adjustment_type,
    quantity, unit, quantity_base, reason, notes, adjustment_date, idempotency_key, created_by
  ) VALUES (
    v_adj_id, v_branch_id, v_adj_number, v_product.id, p_adjustment_type,
    p_quantity, p_unit, v_qty_base, TRIM(p_reason), NULLIF(TRIM(p_notes), ''),
    COALESCE(p_adjustment_date, now()), NULLIF(TRIM(p_idempotency_key), ''), v_user_id
  );

  UPDATE public.products
  SET current_stock_base = v_new_stock_base
  WHERE id = v_product.id;

  INSERT INTO public.stock_movements (
    branch_id, product_id, movement_type, direction,
    quantity_base, display_quantity, display_unit,
    previous_stock_base, new_stock_base, unit_cost_base, total_cost,
    reference_type, reference_id, reference_code, notes, created_by
  ) VALUES (
    v_branch_id, v_product.id, v_mov_type, v_direction,
    v_qty_base, p_quantity, p_unit,
    v_product.current_stock_base, v_new_stock_base,
    v_cost_per_base, ROUND(v_qty_base * v_cost_per_base, 2),
    'adjustment', v_adj_id, v_adj_number,
    TRIM(p_reason) || COALESCE(' - ' || NULLIF(TRIM(p_notes), ''), ''),
    v_user_id
  );

  INSERT INTO public.audit_logs (branch_id, user_id, action, entity_type, entity_id, new_data, details)
  VALUES (
    v_branch_id, v_user_id, 'CREATE_ADJUSTMENT', 'inventory_adjustment', v_adj_id,
    jsonb_build_object('adjustment_number', v_adj_number, 'type', p_adjustment_type, 'product_id', v_product.id, 'quantity', p_quantity, 'unit', p_unit),
    'Ajuste registrado: ' || v_adj_number || ' (' || TRIM(p_reason) || ')'
  );

  RETURN jsonb_build_object(
    'adjustment_id', v_adj_id,
    'adjustment_number', v_adj_number,
    'new_stock_base', v_new_stock_base,
    'already_processed', FALSE
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. GUARDAR RECETA CON VERSIONAMIENTO Y VALIDACIÓN DE UNIDADES
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_save_recipe(
  p_menu_item_id UUID,
  p_name TEXT,
  p_notes TEXT,
  p_items JSONB,
  p_activate BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_role_code TEXT;
  v_branch_id UUID;
  v_menu_item RECORD;
  v_next_version INTEGER;
  v_recipe_id UUID;
  v_item JSONB;
  v_product RECORD;
  v_qty NUMERIC(18, 4);
  v_unit TEXT;
  v_qty_base NUMERIC(18, 4);
BEGIN
  SELECT r.code, p.branch_id
  INTO v_role_code, v_branch_id
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = v_user_id AND p.is_active = TRUE;

  IF v_role_code IS NULL OR v_role_code NOT IN ('admin', 'inventory_manager') THEN
    RAISE EXCEPTION 'No tiene permisos para crear o modificar recetas.';
  END IF;

  SELECT *
  INTO v_menu_item
  FROM public.menu_items
  WHERE id = p_menu_item_id AND branch_id = v_branch_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto del menú no encontrado.';
  END IF;

  IF v_menu_item.item_type <> 'prepared' THEN
    RAISE EXCEPTION 'Solo los platos preparados pueden tener recetas. "%" es de venta directa.', v_menu_item.name;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'La receta debe incluir al menos un ingrediente.';
  END IF;

  SELECT COALESCE(MAX(version), 0) + 1
  INTO v_next_version
  FROM public.recipes
  WHERE menu_item_id = p_menu_item_id;

  IF p_activate THEN
    UPDATE public.recipes
    SET is_active = FALSE
    WHERE menu_item_id = p_menu_item_id AND is_active = TRUE;
  END IF;

  v_recipe_id := gen_random_uuid();

  INSERT INTO public.recipes (
    id, branch_id, menu_item_id, version, name, notes, is_active, created_by
  ) VALUES (
    v_recipe_id, v_branch_id, p_menu_item_id, v_next_version,
    COALESCE(NULLIF(TRIM(p_name), ''), 'Receta ' || v_menu_item.name || ' v' || v_next_version),
    NULLIF(TRIM(p_notes), ''), p_activate, v_user_id
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::NUMERIC;
    v_unit := v_item->>'unit';

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND branch_id = v_branch_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Ingrediente no encontrado.';
    END IF;

    v_qty_base := public.convert_to_base_unit(v_qty, v_unit, v_product.base_unit);

    INSERT INTO public.recipe_items (recipe_id, product_id, quantity, unit, quantity_base)
    VALUES (v_recipe_id, v_product.id, v_qty, v_unit, v_qty_base);
  END LOOP;

  INSERT INTO public.audit_logs (branch_id, user_id, action, entity_type, entity_id, new_data, details)
  VALUES (
    v_branch_id, v_user_id, 'SAVE_RECIPE', 'recipe', v_recipe_id,
    jsonb_build_object('menu_item_id', p_menu_item_id, 'version', v_next_version, 'is_active', p_activate),
    'Receta guardada: ' || v_menu_item.name || ' v' || v_next_version
  );

  RETURN jsonb_build_object(
    'recipe_id', v_recipe_id,
    'version', v_next_version,
    'is_active', p_activate
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. ADMINISTRACIÓN SEGURA DE USUARIOS Y ROLES
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_admin_update_user(
  p_target_user_id UUID,
  p_role_code TEXT,
  p_is_active BOOLEAN,
  p_full_name TEXT,
  p_phone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_admin_role TEXT;
  v_branch_id UUID;
  v_new_role_id UUID;
  v_other_active_admins INTEGER;
BEGIN
  SELECT r.code, p.branch_id
  INTO v_admin_role, v_branch_id
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = v_admin_id AND p.is_active = TRUE;

  IF v_admin_role IS NULL OR v_admin_role <> 'admin' THEN
    RAISE EXCEPTION 'Solo un Administrador puede modificar usuarios y permisos.';
  END IF;

  SELECT id INTO v_new_role_id FROM public.roles WHERE code = p_role_code;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rol inválido: %.', p_role_code;
  END IF;

  -- Proteger que siempre exista al menos un administrador activo
  IF p_role_code <> 'admin' OR NOT p_is_active THEN
    SELECT COUNT(*)
    INTO v_other_active_admins
    FROM public.profiles p
    JOIN public.roles r ON r.id = p.role_id
    WHERE p.branch_id = v_branch_id
      AND r.code = 'admin'
      AND p.is_active = TRUE
      AND p.id <> p_target_user_id;

    IF v_other_active_admins = 0 THEN
      RAISE EXCEPTION 'Debe permanecer al menos un Administrador activo en el sistema.';
    END IF;
  END IF;

  UPDATE public.profiles
  SET role_id = v_new_role_id,
      is_active = p_is_active,
      full_name = COALESCE(NULLIF(TRIM(p_full_name), ''), full_name),
      phone = NULLIF(TRIM(p_phone), '')
  WHERE id = p_target_user_id AND branch_id = v_branch_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuario no encontrado en la sucursal.';
  END IF;

  INSERT INTO public.audit_logs (branch_id, user_id, action, entity_type, entity_id, new_data, details)
  VALUES (
    v_branch_id, v_admin_id, 'UPDATE_USER_ACCESS', 'profile', p_target_user_id,
    jsonb_build_object('role_code', p_role_code, 'is_active', p_is_active),
    'Actualización de permisos de usuario'
  );

  RETURN jsonb_build_object('updated', TRUE, 'user_id', p_target_user_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. CONSULTA ANALÍTICA DEL DASHBOARD PRINCIPAL (Datos reales desde PostgreSQL)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_dashboard_metrics()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_branch_id UUID;
  v_is_active BOOLEAN;
  v_tz TEXT := 'America/La_Paz';
  v_month_start TIMESTAMPTZ;
  v_total_ingredients INTEGER;
  v_available_stock_count INTEGER;
  v_low_stock_count INTEGER;
  v_out_of_stock_count INTEGER;
  v_inventory_value NUMERIC(18, 2);
  v_month_purchases_total NUMERIC(18, 2);
  v_month_purchases_count INTEGER;
  v_month_sales_total NUMERIC(18, 2);
  v_month_sales_count INTEGER;
  v_month_consumption_cost NUMERIC(18, 2);
  v_monthly_series JSONB;
  v_top_products JSONB;
  v_top_ingredients JSONB;
  v_movement_evolution JSONB;
BEGIN
  SELECT branch_id, is_active INTO v_branch_id, v_is_active
  FROM public.profiles WHERE id = v_user_id;

  IF NOT COALESCE(v_is_active, FALSE) THEN
    RAISE EXCEPTION 'Acceso no autorizado.';
  END IF;

  v_month_start := date_trunc('month', now() AT TIME ZONE v_tz) AT TIME ZONE v_tz;

  SELECT
    COUNT(*) FILTER (WHERE is_active),
    COUNT(*) FILTER (WHERE is_active AND current_stock_base > min_stock_base),
    COUNT(*) FILTER (WHERE is_active AND current_stock_base > 0 AND current_stock_base <= min_stock_base),
    COUNT(*) FILTER (WHERE is_active AND current_stock_base = 0),
    COALESCE(ROUND(SUM(CASE WHEN is_active THEN (current_stock_base / unit_conversion_factor) * unit_cost ELSE 0 END), 2), 0)
  INTO
    v_total_ingredients,
    v_available_stock_count,
    v_low_stock_count,
    v_out_of_stock_count,
    v_inventory_value
  FROM public.products
  WHERE branch_id = v_branch_id;

  SELECT COALESCE(SUM(total), 0), COUNT(*)
  INTO v_month_purchases_total, v_month_purchases_count
  FROM public.purchases
  WHERE branch_id = v_branch_id AND status = 'confirmed' AND purchase_date >= v_month_start;

  SELECT COALESCE(SUM(total), 0), COUNT(*)
  INTO v_month_sales_total, v_month_sales_count
  FROM public.sales
  WHERE branch_id = v_branch_id AND status = 'confirmed' AND sale_date >= v_month_start;

  SELECT COALESCE(SUM(total_cost), 0)
  INTO v_month_consumption_cost
  FROM public.stock_movements
  WHERE branch_id = v_branch_id AND movement_type = 'sale_out' AND created_at >= v_month_start;

  -- Serie mensual de compras vs ventas (últimos 6 meses)
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_monthly_series
  FROM (
    WITH months AS (
      SELECT generate_series(
        date_trunc('month', (now() AT TIME ZONE v_tz) - INTERVAL '5 months'),
        date_trunc('month', now() AT TIME ZONE v_tz),
        INTERVAL '1 month'
      ) AS month_local
    )
    SELECT
      to_char(m.month_local, 'MM/YYYY') AS label,
      COALESCE((
        SELECT SUM(p.total)
        FROM public.purchases p
        WHERE p.branch_id = v_branch_id
          AND p.status = 'confirmed'
          AND date_trunc('month', p.purchase_date AT TIME ZONE v_tz) = m.month_local
      ), 0) AS purchases,
      COALESCE((
        SELECT SUM(s.total)
        FROM public.sales s
        WHERE s.branch_id = v_branch_id
          AND s.status = 'confirmed'
          AND date_trunc('month', s.sale_date AT TIME ZONE v_tz) = m.month_local
      ), 0) AS sales
    FROM months m
    ORDER BY m.month_local
  ) t;

  -- Platos más vendidos (últimos 30 días)
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_top_products
  FROM (
    SELECT
      mi.name,
      SUM(si.quantity) AS quantity,
      SUM(si.subtotal) AS revenue
    FROM public.sale_items si
    JOIN public.sales s ON s.id = si.sale_id
    JOIN public.menu_items mi ON mi.id = si.menu_item_id
    WHERE s.branch_id = v_branch_id
      AND s.status = 'confirmed'
      AND s.sale_date >= (now() - INTERVAL '30 days')
    GROUP BY mi.id, mi.name
    ORDER BY quantity DESC
    LIMIT 6
  ) t;

  -- Ingredientes con mayor consumo (últimos 30 días)
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_top_ingredients
  FROM (
    SELECT
      pr.name,
      pr.unit,
      ROUND(SUM(sm.quantity_base / pr.unit_conversion_factor), 2) AS consumed,
      ROUND(SUM(sm.total_cost), 2) AS cost
    FROM public.stock_movements sm
    JOIN public.products pr ON pr.id = sm.product_id
    WHERE sm.branch_id = v_branch_id
      AND sm.movement_type = 'sale_out'
      AND sm.created_at >= (now() - INTERVAL '30 days')
    GROUP BY pr.id, pr.name, pr.unit
    ORDER BY cost DESC, consumed DESC
    LIMIT 6
  ) t;

  -- Evolución de movimientos de los últimos 14 días
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_movement_evolution
  FROM (
    WITH days AS (
      SELECT generate_series(
        date_trunc('day', (now() AT TIME ZONE v_tz) - INTERVAL '13 days'),
        date_trunc('day', now() AT TIME ZONE v_tz),
        INTERVAL '1 day'
      ) AS day_local
    )
    SELECT
      to_char(d.day_local, 'DD/MM') AS label,
      COALESCE((
        SELECT COUNT(*)
        FROM public.stock_movements sm
        WHERE sm.branch_id = v_branch_id
          AND sm.direction = 'in'
          AND date_trunc('day', sm.created_at AT TIME ZONE v_tz) = d.day_local
      ), 0) AS entries,
      COALESCE((
        SELECT COUNT(*)
        FROM public.stock_movements sm
        WHERE sm.branch_id = v_branch_id
          AND sm.direction = 'out'
          AND date_trunc('day', sm.created_at AT TIME ZONE v_tz) = d.day_local
      ), 0) AS exits
    FROM days d
    ORDER BY d.day_local
  ) t;

  RETURN jsonb_build_object(
    'kpis', jsonb_build_object(
      'total_ingredients', v_total_ingredients,
      'available_stock_count', v_available_stock_count,
      'low_stock_count', v_low_stock_count,
      'out_of_stock_count', v_out_of_stock_count,
      'inventory_value', v_inventory_value,
      'month_purchases_total', v_month_purchases_total,
      'month_purchases_count', v_month_purchases_count,
      'month_sales_total', v_month_sales_total,
      'month_sales_count', v_month_sales_count,
      'month_consumption_cost', v_month_consumption_cost
    ),
    'monthly_series', v_monthly_series,
    'top_products', v_top_products,
    'top_ingredients', v_top_ingredients,
    'movement_evolution', v_movement_evolution
  );
END;
$$;
