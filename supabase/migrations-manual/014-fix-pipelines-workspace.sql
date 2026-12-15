-- Corrige pipelines legados sem workspace e evita que novos leads caiam em
-- pipelines duplicados/pessoais que o funil do workspace não exibe.

-- 1) Pipelines antigos criados sem workspace: vincula ao workspace do usuário.
update public.pipelines p
set workspace_id = wm.workspace_id
from public.workspace_members wm
where p.workspace_id is null
  and wm.user_id = p.user_id
  and wm.active = true
  and not exists (
    select 1
    from public.pipelines p2
    where p2.workspace_id = wm.workspace_id
      and p2.nome = p.nome
  );

-- 2) Move leads de pipelines duplicados para o pipeline canônico do workspace.
with duplicados as (
  select
    id,
    workspace_id,
    nome,
    first_value(id) over (
      partition by workspace_id, nome
      order by created_at, id
    ) as canonico_id,
    row_number() over (
      partition by workspace_id, nome
      order by created_at, id
    ) as ordem_dup
  from public.pipelines
  where workspace_id is not null
)
update public.leads l
set pipeline_id = d.canonico_id
from duplicados d
where l.pipeline_id = d.id
  and d.ordem_dup > 1;

-- 3) Remove pipelines duplicados (mesmo workspace e mesmo nome).
with duplicados as (
  select
    id,
    row_number() over (
      partition by workspace_id, nome
      order by created_at, id
    ) as ordem_dup
  from public.pipelines
  where workspace_id is not null
)
delete from public.pipelines p
using duplicados d
where p.id = d.id
  and d.ordem_dup > 1;

-- 4) Pipeline padrão do lead passa a ser o pipeline do workspace (não o
-- pipeline pessoal do usuário), criando um se ainda não existir.
create or replace function public.definir_pipeline_padrao()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ws uuid;
  pid uuid;
begin
  if new.pipeline_id is null then
    ws := coalesce(new.workspace_id, public.workspace_do_usuario());
    if ws is not null then
      select id into pid
      from public.pipelines
      where workspace_id = ws
      order by ordem, created_at, id
      limit 1;

      if pid is null then
        insert into public.pipelines (workspace_id, user_id, nome, ordem)
        values (ws, new.user_id, 'Pipeline principal', 0)
        returning id into pid;
      end if;

      new.pipeline_id := pid;
    end if;
  end if;
  return new;
end;
$function$;
