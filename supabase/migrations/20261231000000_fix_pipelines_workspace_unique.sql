-- Corrige pipelines órfãos (workspace_id null), troca o índice único global
-- por usuário pelo índice por workspace e torna o trigger de pipeline padrão
-- resiliente a esses casos (evita pipelines_user_nome_idx ao criar lead).

-- 1) Adota pipelines órfãos no primeiro workspace ativo do usuário que ainda
-- não tenha um pipeline com o mesmo nome.
update public.pipelines p
set workspace_id = sub.workspace_id
from (
  select distinct on (p2.id) p2.id as pipeline_id, wm.workspace_id
  from public.pipelines p2
  join public.workspace_members wm
    on wm.user_id = p2.user_id
   and wm.active = true
  where p2.workspace_id is null
    and not exists (
      select 1
      from public.pipelines p3
      where p3.workspace_id = wm.workspace_id
        and lower(p3.nome) = lower(p2.nome)
    )
  order by p2.id, wm.created_at asc
) sub
where p.id = sub.pipeline_id;

-- 2) Um mesmo usuário pode ter workspaces diferentes com "Pipeline principal".
-- A unicidade passa a ser por workspace.
drop index if exists public.pipelines_user_nome_idx;
create unique index if not exists pipelines_workspace_nome_idx
  on public.pipelines (workspace_id, lower(nome))
  where workspace_id is not null;

-- 3) Trigger de pipeline padrão: busca no workspace, adota pipeline órfão do
-- usuário se existir e só então cria, tratando conflito de unicidade.
create or replace function public.definir_pipeline_padrao()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ws uuid;
  pid uuid;
  uid uuid;
begin
  if new.pipeline_id is null then
    ws := coalesce(new.workspace_id, public.workspace_do_usuario());
    if ws is null then
      return new;
    end if;

    select id into pid
    from public.pipelines
    where workspace_id = ws
    order by ordem, created_at, id
    limit 1;

    if pid is null then
      uid := coalesce(
        new.user_id,
        (select owner_id from public.workspaces where id = ws)
      );
      select p.id into pid
      from public.pipelines p
      where p.workspace_id is null
        and p.user_id = uid
        and not exists (
          select 1
          from public.pipelines p2
          where p2.workspace_id = ws
            and lower(p2.nome) = lower(p.nome)
        )
      order by p.created_at asc
      limit 1;
      if pid is not null then
        update public.pipelines
        set workspace_id = ws
        where id = pid;
      end if;
    end if;

    if pid is null then
      begin
        insert into public.pipelines (workspace_id, user_id, nome, ordem)
        values (
          ws,
          coalesce(new.user_id, (select owner_id from public.workspaces where id = ws)),
          'Pipeline principal',
          0
        )
        returning id into pid;
      exception when unique_violation then
        select id into pid
        from public.pipelines
        where workspace_id = ws
          and lower(nome) = lower('Pipeline principal')
        limit 1;
      end;
    end if;

    new.pipeline_id := pid;
  end if;
  return new;
end;
$function$;
