-- F14/F15 — corrige membro convidado que também tem workspace pessoal.
-- O helper passa a preferir o workspace de convite (não-owner) sobre o pessoal.

create or replace function public.workspace_do_usuario()
returns uuid language sql stable security definer set search_path = public as $$
  select workspace_id
  from public.workspace_members
  where user_id = auth.uid() and active
  order by (role = 'owner') asc, created_at desc
  limit 1
$$;

-- Vincula comercial@atenda.top ao workspace do owner e marca o convite como aceito.
insert into public.workspace_members (workspace_id, user_id, role, email)
select '950c910e-73a6-417d-a023-816a64b32cac', u.id, 'vendedor', u.email
from auth.users u
where lower(u.email) = 'comercial@atenda.top'
on conflict (workspace_id, user_id)
do update set role = 'vendedor', active = true;

update public.workspace_invites
set accepted_at = now()
where workspace_id = '950c910e-73a6-417d-a023-816a64b32cac'
  and lower(email) = 'comercial@atenda.top'
  and accepted_at is null;
