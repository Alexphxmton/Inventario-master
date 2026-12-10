-- Control diario por producto. El precio se captura en cada jornada y se conserva
-- como parte del detalle, sin relación automática con costos o precios del catálogo.
CREATE TABLE public.daily_controls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  control_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed')),
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  confirmed_by UUID REFERENCES public.profiles(id),
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (branch_id, control_date),
  CHECK ((status = 'draft' AND confirmed_at IS NULL) OR (status = 'confirmed' AND confirmed_at IS NOT NULL))
);

CREATE TABLE public.daily_control_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  control_id UUID NOT NULL REFERENCES public.daily_controls(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  product_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  advance_quantity NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (advance_quantity >= 0),
  increase_quantity NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (increase_quantity >= 0),
  night_quantity NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (night_quantity >= 0),
  applied_unit_price NUMERIC(18,4) CHECK (applied_unit_price IS NULL OR applied_unit_price >= 0),
  available_quantity NUMERIC(18,4) GENERATED ALWAYS AS (advance_quantity + increase_quantity) STORED,
  taken_quantity NUMERIC(18,4) GENERATED ALWAYS AS (advance_quantity + increase_quantity - night_quantity) STORED,
  total_amount NUMERIC(20,4) GENERATED ALWAYS AS ((advance_quantity + increase_quantity - night_quantity) * applied_unit_price) STORED,
  UNIQUE (control_id, product_id)
);

CREATE INDEX idx_daily_controls_branch_date ON public.daily_controls(branch_id, control_date DESC);
CREATE INDEX idx_daily_control_items_control ON public.daily_control_items(control_id);
ALTER TABLE public.daily_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_control_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Branch users can read daily controls" ON public.daily_controls FOR SELECT TO authenticated
  USING (public.is_active_user() AND branch_id = public.get_my_branch_id());
CREATE POLICY "Authorized users create daily controls" ON public.daily_controls FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id() AND created_by = auth.uid() AND status = 'draft');
CREATE POLICY "Authorized users update daily drafts" ON public.daily_controls FOR UPDATE TO authenticated
  USING (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id() AND status = 'draft')
  WITH CHECK (public.get_my_role_code() IN ('admin', 'inventory_manager') AND branch_id = public.get_my_branch_id() AND status = 'draft');
CREATE POLICY "Authorized users delete daily drafts" ON public.daily_controls FOR DELETE TO authenticated
  USING (public.get_my_role_code() = 'admin' AND branch_id = public.get_my_branch_id() AND status = 'draft');
CREATE POLICY "Branch users can read daily control items" ON public.daily_control_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.daily_controls c WHERE c.id = control_id AND c.branch_id = public.get_my_branch_id()));
CREATE POLICY "Authorized users manage daily draft items" ON public.daily_control_items FOR ALL TO authenticated
  USING (public.get_my_role_code() IN ('admin', 'inventory_manager') AND EXISTS (SELECT 1 FROM public.daily_controls c WHERE c.id = control_id AND c.branch_id = public.get_my_branch_id() AND c.status = 'draft'))
  WITH CHECK (public.get_my_role_code() IN ('admin', 'inventory_manager') AND EXISTS (SELECT 1 FROM public.daily_controls c WHERE c.id = control_id AND c.branch_id = public.get_my_branch_id() AND c.status = 'draft'));

CREATE OR REPLACE FUNCTION public.confirm_daily_control(p_control_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_control public.daily_controls%ROWTYPE;
BEGIN
  IF public.get_my_role_code() NOT IN ('admin', 'inventory_manager') THEN
    RAISE EXCEPTION 'No tiene permiso para confirmar controles diarios.';
  END IF;
  SELECT * INTO v_control FROM public.daily_controls
  WHERE id = p_control_id AND branch_id = public.get_my_branch_id() FOR UPDATE;
  IF NOT FOUND OR v_control.status <> 'draft' THEN RAISE EXCEPTION 'El control no existe o ya fue confirmado.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.daily_control_items WHERE control_id = p_control_id) THEN
    RAISE EXCEPTION 'El control no contiene productos.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.daily_control_items WHERE control_id = p_control_id AND applied_unit_price IS NULL) THEN
    RAISE EXCEPTION 'Asigne un PRECIO UNITARIO APLICADO a todos los productos antes de confirmar.';
  END IF;
  UPDATE public.daily_controls SET status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now() WHERE id = p_control_id;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_controls TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_control_items TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_daily_control(UUID) TO authenticated;
