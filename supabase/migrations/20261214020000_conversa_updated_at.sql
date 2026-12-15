-- F3 — ao inserir mensagem, atualiza a conversa (ordenação da lista).
create or replace function public.tocar_conversa_na_mensagem()
returns trigger language plpgsql as $$
begin
  update public.conversations
  set updated_at = now()
  where id = new.conversation_id;
  return new;
end $$;

drop trigger if exists ao_inserir_mensagem_conversa on public.conversation_messages;
create trigger ao_inserir_mensagem_conversa
  after insert on public.conversation_messages
  for each row execute function public.tocar_conversa_na_mensagem();
