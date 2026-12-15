-- Permite que vendedores apaguem leads que já podem editar (próprios ou sem
-- responsável), mantendo o escopo por workspace e o bloqueio do visualizador.

drop policy if exists "workspace apaga leads" on public.leads;
create policy "workspace apaga leads" on public.leads
  for delete using (
    workspace_id = public.workspace_do_usuario()
    and public.pode_escrever_no_workspace()
    and (
      public.meu_papel() in ('owner', 'admin')
      or assigned_to = auth.uid()
      or assigned_to is null
    )
  );
