# Integração Evolution → n8n → Supabase (F3)

Status: **pipeline validado** em 14/12/2026. O webhook da Evolution aponta para o n8n,
que grava conversa e mensagem no Supabase.

## Componentes na VPS

- `uana-n8n` (n8n + Postgres próprio) em `/root/uana/n8n`, porta `127.0.0.1:5678`
- Rede `evolution_default` compartilhada com a Evolution
- Webhook interno: `http://n8n:5678/webhook/evolution`
- Segredos: `/root/uana/secrets/supabase.env` (chmod 600) — **nunca no repositório**

## Workflow

Nome: `Uana - Evolution inbound + IA` (IDs antigos desativados; ativo: `apeWW3GMt202uOIl`)

1. Webhook `POST /webhook/evolution`
2. Normaliza payload (`event`, `instance`, `data.key`, `data.message`); ignora grupos
3. Upsert em `conversations` (workspace principal, canal `whatsapp`, responsável `ai`)
4. Insert em `conversation_messages` (entrada, dedupe por `message_id`)
5. Só segue se `responsavel = ai`, mensagem de entrada e não for opt-out
6. Busca agente ativo (`ai_agents`, tipo `sdr_whatsapp`)
7. Busca base de conhecimento e últimas 20 mensagens
8. Chama **OpenRouter** (`google/gemini-3.7-flash`) com prompt + histórico
9. Envia resposta pela Evolution (`/message/sendText/{instancia}`)
10. Grava saída e `usage_records` (tokens/custo)

O trigger `ao_inserir_mensagem_conversa` atualiza `conversations.updated_at`.

## Transferência e opt-out (automáticos)

O trigger `detectar_handoff_optout` roda em toda mensagem de entrada:

- **Handoff:** se o texto contém “falar com humano/atendente/pessoa/vendedor/consultor/suporte”,
  a conversa vira `pendente`, registra em `conversation_assignments` e a IA deixa de responder
  nas próximas mensagens (a resposta desta mensagem ainda sai, com a despedida da Sofia).
- **Opt-out:** se o texto contém “sair/parar/descadastrar/remover/não quero receber”,
  grava em `opt_outs` e encerra a conversa.
- A checagem também existe no n8n para não responder opt-out.


## Segredos na VPS

- `/root/uana/secrets/supabase.env` — service_role
- `/root/uana/secrets/openrouter.env` — OpenRouter
- `/root/uana/secrets/evolution.env` — API key da Evolution
- `/root/uana/secrets/gemini.env` — Gemini (reservado para voz/F5)
- `/root/uana/secrets/n8n-owner.env` — acesso ao painel n8n

Todos com `chmod 600`. **Nunca no repositório.**


## Configurar um número real

Para cada instância da Evolution que deve atender pela Uana:

```
POST /webhook/set/{instancia}
{
  "webhook": {
    "enabled": true,
    "url": "http://n8n:5678/webhook/evolution",
    "events": ["MESSAGES_UPSERT", "MESSAGES_UPDATE", "CONNECTION_UPDATE"]
  }
}
```

> Não configurar as instâncias de clientes existentes sem autorização. Criar uma
> instância dedicada (`uana`) e conectar o número por QR.

## Pendências

- Rotacionar as chaves expostas em ferramentas de auditoria (service_role, Evolution e Gemini)
- Restringir a porta 8080 e colocar HTTPS na Evolution/n8n
- Migrar para WhatsApp Cloud API oficial antes de produção
- Mapear contatos `@lid` para o telefone real (hoje viram conversa separada)
