-- Solo administradores pueden eliminar controles que sigan en borrador.
DROP POLICY IF EXISTS "Authorized users delete daily drafts" ON public.daily_controls;
CREATE POLICY "Admins delete daily drafts" ON public.daily_controls FOR DELETE TO authenticated
  USING (public.get_my_role_code() = 'admin' AND branch_id = public.get_my_branch_id() AND status = 'draft');
