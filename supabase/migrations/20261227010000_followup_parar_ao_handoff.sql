-- Para o follow-up automático quando a conversa sai da IA (handoff, opt-out, encerrada).

create or replace function public.parar_followup_ao_handoff()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'aberta' or new.responsavel <> 'ai' then
    new.followup_stopped := true;
    new.followup_next_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists antes_de_alterar_conversa_followup on public.conversations;
create trigger antes_de_alterar_conversa_followup
  before insert or update of status, responsavel on public.conversations
  for each row execute function public.parar_followup_ao_handoff();
