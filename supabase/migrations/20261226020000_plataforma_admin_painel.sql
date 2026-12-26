-- Administradores da plataforma passam a ser configurados somente pelo painel.
-- Neutraliza os vínculos inseridos por código nas migrations 00001 e 019.

alter table public.platform_admins
  add column if not exists origem text not null default 'painel'
    check (origem in ('painel', 'bootstrap_legado'));

-- Marca como legado o dono do workspace fixo inserido por 20261225000000_plataforma_ia.sql.
-- A autorização passa a ignorar linhas bootstrap_legado até serem configuradas no painel.
update public.platform_admins a
set origem = 'bootstrap_legado'
where a.origem = 'painel'
  and exists (
    select 1 from public.workspace_members wm
    where wm.user_id = a.user_id
      and wm.workspace_id = '950c910e-73a6-417d-a023-816a64b32cac'
      and wm.role = 'owner'
      and wm.active = true
  );

-- Remove o vínculo de comercial@atenda.top inserido por 20261203000001_convite_aceite.sql.
delete from public.workspace_members
where workspace_id = '950c910e-73a6-417d-a023-816a64b32cac'
  and lower(coalesce(email, '')) = 'comercial@atenda.top'
  and role = 'vendedor';

update public.workspace_invites
set accepted_at = null
where workspace_id = '950c910e-73a6-417d-a023-816a64b32cac'
  and lower(email) = 'comercial@atenda.top'
  and accepted_at is not null;
