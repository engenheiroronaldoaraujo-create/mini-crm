# Integração Evolution → n8n → Supabase (F3)

Status: **pipeline validado** em 14/12/2026. O webhook da Evolution aponta para o n8n,
que grava conversa e mensagem no Supabase.

## Componentes na VPS

- `uana-n8n` (n8n + Postgres próprio) em `/root/uana/n8n`, porta `127.0.0.1:5678`
- Rede `evolution_default` compartilhada com a Evolution
- Webhook interno: `http://n8n:5678/webhook/evolution`
- Segredos: `/root/uana/secrets/supabase.env` (chmod 600) — **nunca no repositório**

## Workflow

Nome: `Uana - Evolution inbound` (ID atual: `ihQ0nzO9rTwdUfMZ`)

1. Webhook `POST /webhook/evolution`
2. Normaliza payload (`event`, `instance`, `data.key`, `data.message`)
3. Filtra `messages.upsert`
4. Upsert em `conversations` (workspace principal, canal `whatsapp`, responsável `ai`)
5. Insert em `conversation_messages` com dedupe por `message_id`

O trigger `ao_inserir_mensagem_conversa` atualiza `conversations.updated_at`.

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

- Criar/conectar a instância definitiva e escanear o QR
- Rotacionar a `service_role` usada no workflow (foi exposta em ferramenta de auditoria)
- Migrar para WhatsApp Cloud API oficial antes de produção
- Envio de respostas (hoje o pipeline é somente entrada)
