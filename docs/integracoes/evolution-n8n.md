# Integração Evolution → n8n → Supabase (F3)

Status: **pipeline validado** em 14/12/2026. O webhook da Evolution aponta para o n8n,
que grava conversa e mensagem no Supabase.

## Componentes na VPS

- `uana-n8n` (n8n + Postgres próprio) em `/root/uana/n8n`, porta `127.0.0.1:5678`
- Rede `evolution_default` compartilhada com a Evolution
- Webhook interno: `http://n8n:5678/webhook/evolution`
- Segredos: `/root/uana/secrets/supabase.env` (chmod 600) — **nunca no repositório**

## Workflow

Nome: `Fluana - Evolution inbound + IA` (IDs antigos desativados; ativo: `apeWW3GMt202uOIl`)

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

## Webhook direto no CRM (alternativa versionada ao n8n)

O endpoint `POST /api/whatsapp/webhook` do CRM faz o mesmo pipeline sem o n8n:
normaliza o `MESSAGES_UPSERT`, ignora grupos e mensagens próprias, resolve o
workspace (conversa existente → lead pelo telefone → `UANA_WORKSPACE_ID`),
cria o lead quando é contato novo, grava a conversa/mensagem (dedupe por
`message_id`) e responde com IA quando a conversa está com o agente
(`ai_agents` tipo `sdr_whatsapp` ativo, via OpenRouter, com base de
conhecimento e últimas 20 mensagens). Handoff vira `pendente` pelo trigger e
a IA para de responder; opt-out encerra a conversa.

**Origem de anúncios:** quando a mensagem traz `externalAdReply` (clique em
anúncio de feed/stories), o lead é criado/atualizado com `source = "Meta Ads"`
e a observação registra título, descrição e id do anúncio; a Central de
Conversas exibe o selo "Anúncio".

Autenticação: defina `WHATSAPP_WEBHOOK_SECRET` e configure o header
`x-webhook-secret` no webhook da instância (o header `apikey` da Evolution
também é aceito). Variáveis: `SUPABASE_SERVICE_KEY` (server-only),
`UANA_WORKSPACE_ID`, `OPENROUTER_API_KEY` — ver `env.example`.

> Aponte o webhook da instância para **um único destino** (CRM **ou** n8n):
> os dois respondendo ao mesmo evento geraria duas respostas da IA.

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


## Conexão por QR Code no app (padrão atual)

Em **Configurações → Canais → Conexão do WhatsApp**, o proprietário/admin do
workspace clica em **"Conectar por QR Code"**. O endpoint autenticado
`POST/GET/PUT/DELETE /api/whatsapp/connect` executa:

1. `POST /instance/create` na Evolution com `instanceName = fluana-<workspace>-<aleatório>`,
   `qrcode: true`, `integration: "WHATSAPP-BAILEYS"` e `syncFullHistory: false`
   (nome único, sem exigir que o cliente o informe; o histórico é puxado pelo
   CRM via `/api/whatsapp/sync`, não pelo sync nativo da Evolution).
2. `POST /webhook/set/{instancia}` com o schema da Evolution v2:
   `{ "webhook": { "enabled": true, "url": "<origem>/api/whatsapp/webhook?secret=...", "headers": { "x-webhook-secret": "..." }, "byEvents": false, "base64": true, "events": ["MESSAGES_UPSERT", "MESSAGES_UPDATE", "CONNECTION_UPDATE"] } }`,
   usando `NEXT_PUBLIC_APP_URL`, `VERCEL_URL` ou a origem da requisição.
   Depois confirma com `GET /webhook/find/{instancia}` que `enabled` e `url`
   foram realmente persistidos antes de marcar `webhook_configured = true`.
   Ao conectar o QR (ou vincular manualmente), o status do webhook é revalidado
   e registrado novamente se estiver ausente.
3. `GET /instance/connect/{instancia}` (v2; fallback `/instance/qrcode/{instancia}` na v1)
   exibe o QR para pareamento; o front consulta
   `GET /instance/connectionState/{instancia}` a cada 4s e renova o QR ao expirar.
4. Ao connection state `open`, salva `connection_status = 'connected'`,
   `phone_number` e `webhook_configured = true` em `whatsapp_instances`.
5. **Sincronização de histórico:** ao conectar pelo QR (ou ao vincular uma
   instância já conectada), o front chama `POST /api/whatsapp/sync` e o
   backend lista os chats da instância (`/chat/findChats`, com fallback para
   `/chat/findContacts`), complementa com chats derivados das mensagens
   recentes (`/chat/findMessages` sem filtro) e busca as mensagens de cada
   conversa (`/chat/findMessages`, paginado). Também há o botão
   **"Sincronizar histórico"** em cada número conectado.
   - Importa mensagens de entrada e de saída (`fromMe`), preservando o
     `created_at` original e fazendo dedupe por `workspace_id + message_id`.
   - Ignora grupos, status/broadcast, newsletters e mensagens sem conteúdo
     (protocolo, reação etc.); mídias entram como tipo (`imagem`, `audio`,
     `arquivo`) sem download nem transcrição.
   - A normalização prioriza qualquer JID `@s.whatsapp.net`/`@c.us` entre
     `remoteJidAlt`, `remoteJid`, `participantAlt`, `participant` e campos
     `senderPn`/`participantPn`; LIDs só são usados quando não há telefone.
     Contatos `@lid` (identificador interno do WhatsApp, que não é telefone)
     são resolvidos para o número real quando possível (campo alternativo da
     mensagem, lead existente com `whatsapp_lid` ou `/chat/whatsappNumbers`)
     e a busca de mensagens usa `remoteJid` + `remoteJidAlt`, cobrindo tanto
     registros antigos gravados só com LID quanto os novos com telefone.
     Quando o telefone não é visível, o histórico é importado mesmo assim,
     agrupado num lead "Contato WhatsApp" com `whatsapp_lid`; a interface
     exibe "Número não visível (WhatsApp)" em vez do identificador interno.
     Conversas @lid importadas antes sem lead são reaproveitadas/removidas
     para não duplicar.
   - Tudo é gravado com `conversation_messages.importada = true`, então os
     triggers de handoff/opt-out e de eventos de lead (`first_response`,
     `lead_replied`) não disparam, e o webhook não responde com IA nem agenda
     follow-up. Conversas sem lead vinculado são criadas e vinculadas
     automaticamente quando há um lead único com o mesmo telefone/LID; apenas
     contatos `@lid` sem telefone visível recebem um lead provisório "Contato
     WhatsApp" (com `whatsapp_lid`) para ficarem sinalizados para revisão.
   - Limites padrão por chamada: 50 chats (`paginaChats` avança os lotes) e
     2.000 mensagens por chat (ajustáveis em `limiteChats` /
     `limiteMensagensPorChat` até 500 e 10.000). O front percorre todas as
     páginas de chats automaticamente; a resposta informa `temMaisChats` e
     `truncado: true` se alguma conversa passou do limite de mensagens.
     Rodar novamente continua de forma idempotente.
   - Requer a migration `20270202000000_whatsapp_history_sync.sql`
     (`importada` em `conversation_messages` e `history_synced_at` em
     `whatsapp_instances`).
6. **"Desconectar"** chama `DELETE /instance/delete/{instancia}` e remove o vínculo.

Requisitos no servidor: `EVOLUTION_URL`, `EVOLUTION_API_KEY`,
`WHATSAPP_WEBHOOK_SECRET`, `SUPABASE_SERVICE_KEY` e `NEXT_PUBLIC_APP_URL` (ou
`VERCEL_URL`) para montar a URL pública do webhook.

## Configurar um número real (legado / manual)

Para instâncias pré-existentes que não passaram pelo QR do app:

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
- Importar mídia/transcrever áudios antigos na sincronização de histórico (hoje
  o histórico guarda apenas tipo e texto/caption)
