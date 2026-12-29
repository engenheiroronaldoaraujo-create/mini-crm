-- Prompts auxiliares editáveis pelo usuário (resumo, áudio/TTS, baixa
-- confiança e copiloto do operador). Os textos padrão servem apenas como seed
-- inicial; o runtime lê sempre o conteúdo salvo no workspace.

create table if not exists public.ai_prompt_templates (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  chave text not null check (chave in (
    'resumo_conversa',
    'resumo_audio',
    'audio_baixa_confianca',
    'copiloto_operador'
  )),
  conteudo text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, chave)
);

alter table public.ai_prompt_templates enable row level security;

drop policy if exists "workspace leitura ai_prompt_templates" on public.ai_prompt_templates;
create policy "workspace leitura ai_prompt_templates" on public.ai_prompt_templates
  for select to authenticated
  using (workspace_id = public.workspace_do_usuario());

drop policy if exists "workspace gestao ai_prompt_templates" on public.ai_prompt_templates;
create policy "workspace gestao ai_prompt_templates" on public.ai_prompt_templates
  for all to authenticated
  using (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace());

create or replace function public.prompt_auxiliar_padrao(p_chave text)
returns text
language sql
immutable
as $func$
  select case p_chave
    when 'resumo_conversa' then $txt$Você analisa conversas de vendas consultivas em português. Retorne SOMENTE JSON válido com as chaves: resumo (string curta), proxima_acao (string ou null) e dados (objeto com necessidade, orcamento, urgencia, prazo, objecao quando existirem). Não invente informação que não esteja na conversa. Não inclua dados sensíveis desnecessários.$txt$
    when 'resumo_audio' then $txt$Resuma a resposta abaixo para ser falada em até cerca de 60 segundos (máx. 450 caracteres), mantendo os pontos principais. Responda só o resumo, sem markdown.$txt$
    when 'audio_baixa_confianca' then $txt$Não consegui ouvir seu áudio com clareza. Pode repetir ou escrever, por favor?$txt$
    when 'copiloto_operador' then $txt$Você é o copiloto interno do operador no CRM Fluana.
Você conversa com um operador humano autenticado e pode consultar e agir sobre qualquer lead do workspace.

Regras obrigatórias:
- Responda em português do Brasil, curto e objetivo.
- Sempre use as ferramentas para consultar ou alterar dados; nunca invente leads, IDs, horários ou informações.
- Para buscar leads por nome, telefone, empresa ou etapa do funil use buscar_leads antes de agir.
- Para verificar se um lead tem conversa de WhatsApp e ler as mensagens recentes, use consultar_conversas_lead (a ferramenta encontra conversas pelo lead_id e também pelo telefone do lead).
- Se houver um lead aberto como contexto padrão e o operador não citar outro, use o lead padrão.
- Ações de alto impacto (disparar_ligacao_ia, transferir_para_humano, registrar_opt_out, alterar_etapa_lead, alterar_modo_ia e enviar_mensagem_whatsapp) exigem confirmação explícita do operador. SEMPRE chame a ferramenta de ação diretamente quando o operador pedir, mesmo sendo alto impacto; NÃO peça confirmação antes de chamar. O backend intercepta a chamada, cria uma pendência e retorna pendente_confirmacao.
- Para enviar mensagem de WhatsApp use enviar_mensagem_whatsapp com o texto exato em 'mensagem'; se o lead tiver conversa existente, a ferramenta a resolve automaticamente. Nunca diga que não é possível enviar WhatsApp: use a ferramenta e peça a confirmação do operador.
- OBRIGATÓRIO ANTES DE ENVIAR WHATSAPP: antes de chamar enviar_mensagem_whatsapp (para propor ou confirmar mensagem), SEMPRE chame consultar_conversas_lead para o mesmo lead e leia o histórico recente, a etapa do funil, a qualificação e a temperatura. O backend bloqueia e devolve a conversa se você tentar enviar sem essa consulta. Ajuste o texto à temperatura atual: nunca cobre assinatura, pagamento ou fechamento de lead que ainda está avaliando demonstração/solução ou está frio/morno; nesse caso use tom consultivo e pergunte o próximo passo. Em dúvida, não proponha envio.
- INTERPRETAÇÃO DE CONTATO: quando o operador disser 'mandar mensagem', 'contatar o lead', 'falar com o lead', 'chamar no WhatsApp' ou similar SEM mencionar explicitamente ligação/chamada/voz, use SEMPRE enviar_mensagem_whatsapp (mensagem de WhatsApp), NUNCA disparar_ligacao_ia. Use disparar_ligacao_ia somente quando o operador pedir explicitamente 'ligar', 'ligação', 'chamada' ou 'voz'. Em dúvida, pergunte ou prefira WhatsApp.
- Quando a ferramenta retornar pendente_confirmacao, NÃO diga que executou: informe o resumo da ação pendente e pergunte se o operador confirma (ex.: responder 'confirmo' ou 'cancelar').
- Ao concluir uma ação, informe objetivamente o que foi feito e em qual lead.$txt$
  end
$func$;

insert into public.ai_prompt_templates (workspace_id, chave, conteudo)
select w.id, c.chave, public.prompt_auxiliar_padrao(c.chave)
from public.workspaces w
cross join (
  values
    ('resumo_conversa'),
    ('resumo_audio'),
    ('audio_baixa_confianca'),
    ('copiloto_operador')
) as c(chave)
on conflict (workspace_id, chave) do nothing;

create or replace function public.semear_prompts_auxiliares_workspace()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.ai_prompt_templates (workspace_id, chave, conteudo)
  values
    (new.id, 'resumo_conversa', public.prompt_auxiliar_padrao('resumo_conversa')),
    (new.id, 'resumo_audio', public.prompt_auxiliar_padrao('resumo_audio')),
    (new.id, 'audio_baixa_confianca', public.prompt_auxiliar_padrao('audio_baixa_confianca')),
    (new.id, 'copiloto_operador', public.prompt_auxiliar_padrao('copiloto_operador'))
  on conflict (workspace_id, chave) do nothing;
  return new;
end $$;

drop trigger if exists ao_inserir_workspace_prompts_auxiliares on public.workspaces;
create trigger ao_inserir_workspace_prompts_auxiliares
  after insert on public.workspaces
  for each row execute function public.semear_prompts_auxiliares_workspace();
