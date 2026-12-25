-- Nome padrão da empresa de quem se cadastra: nunca "Meu workspace".
-- Usa o nome da empresa informado no cadastro (metadata) ou o prefixo do e-mail.

create or replace function public.criar_workspace_inicial()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_workspace uuid;
  v_nome text;
begin
  v_nome := coalesce(
    nullif(new.raw_user_meta_data ->> 'empresa', ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Minha empresa'
  );
  insert into public.workspaces (owner_id, nome) values (new.id, v_nome) returning id into v_workspace;
  insert into public.workspace_members (workspace_id, user_id, role, email)
  values (v_workspace, new.id, 'owner', new.email) on conflict do nothing;
  insert into public.workspace_settings (workspace_id) values (v_workspace) on conflict do nothing;
  return new;
end;
$$;

-- Renomear empresas que ficaram com o nome padrão antigo.
update public.workspaces w
set nome = coalesce(
  nullif((select split_part(email, '@', 1) from auth.users u where u.id = w.owner_id), ''),
  'Minha empresa'
)
where w.nome = 'Meu workspace';
