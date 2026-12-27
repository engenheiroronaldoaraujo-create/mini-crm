# Deploy — GitHub, Vercel e VPS

## 1. Repositório e Vercel

1. Conecte o repositório à Vercel (Framework Preset: Next.js, Root Directory: `./`, Build: `npm run build`).
2. Configure as variáveis de ambiente do bloco **App web** de `env.example`:

**Obrigatórias para o app abrir:**
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

**Necessárias para as integrações (webhook, IA nativa, voz):**
- `SUPABASE_SERVICE_KEY` (server-only)
- `WHATSAPP_WEBHOOK_SECRET`, `EVOLUTION_URL`, `EVOLUTION_API_KEY`, `FLUANA_EVOLUTION_INSTANCE`
- `OPENROUTER_API_KEY` (fallback da IA nativa; também pode ser salva criptografada em `/plataforma`)
- `SETTINGS_ENCRYPTION_KEY` (32+ caracteres aleatórios)
- `VOICE_API_URL`, `VOICE_API_TOKEN`
- `NEXT_PUBLIC_APP_URL` (metadados e links)
- Opcionais: `ASAAS_API_KEY`, `ASAAS_ENV` (`sandbox`), `ASAAS_BASE_URL`, `ASAAS_WEBHOOK_TOKEN` (fallback da config salva em `/plataforma` → Integrações), `CRON_SECRET`, `NEXT_PUBLIC_SIP_WS_URL`, `NEXT_PUBLIC_SIP_DOMAIN`

3. Execute `supabase/migrations-manual/00-TODAS.sql` no SQL Editor do Supabase (ver `SUPABASE_SETUP.md`).
4. Faça deploy, acesse `/setup-plataforma` para configurar o primeiro administrador da plataforma pelo painel e valide em **Configurações → Implantação e saúde**.

## 2. Serviços na VPS

- `servico-voz/`: use o bloco `servico-voz/` de `env.example` (Asterisk + Gemini Live). Defina também `FLUANA_APP_URL` (ex.: `https://fluana.com.br`) para o pós-ligação notificar `POST /api/agent/events`; sem essa variável o serviço usa apenas o fallback dual-write direto no Supabase.
- `servico-mcp/`: use o bloco `servico-mcp/` de `env.example` (MCP + OAuth para ChatGPT).
- Documentações de integração em `docs/integracoes/`.

## 3. Troubleshooting

| Sintoma | Verificação |
|---|---|
| "Invalid supabaseUrl" / chave ausente | Variáveis na Vercel sem espaços ou aspas; usar chave `anon/public` |
| "Configuração Necessária" | Variáveis ausentes no ambiente do deploy |
| Webhook sem criar conversa | `WHATSAPP_WEBHOOK_SECRET` igual ao da Evolution + instância vinculada em `/configuracoes` |
| IA "Pendente" | Chave em `/plataforma` → Integrações ou `OPENROUTER_API_KEY` no ambiente |
| "Asaas não configurado" | Chave/ambiente em `/plataforma` → Integrações (ou `ASAAS_API_KEY` no ambiente) e token do webhook no painel do Asaas |
| "Segredo do webhook não configurado" | Gere o segredo em `/plataforma` → Integrações → Webhook WhatsApp (ou defina `WHATSAPP_WEBHOOK_SECRET`) e use "Registrar webhook" em Configurações → Canais |
| Serviço de voz indisponível | `VOICE_API_URL`/`VOICE_API_TOKEN` iguais no app e na VPS |
| Pós-ligação não gera `agent_audit_logs` | `FLUANA_APP_URL` na VPS apontando para o app público e mesmo `VOICE_API_TOKEN`; rota `/api/agent/events` é liberada no middleware e autenticada por token |

> `.env.local` está no `.gitignore` e nunca é versionado. Após cada push em `main`, a Vercel publica automaticamente.
