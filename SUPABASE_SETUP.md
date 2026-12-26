# Configuração do Supabase — Fluana

## 1.Credenciais do app web

| Variável | Onde encontrar | Uso |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Settings → API → Project URL | Cliente web e servidor |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Settings → API → anon/public key | Cliente web e servidor (respeita RLS) |
| `SUPABASE_SERVICE_KEY` | Settings → API → service_role | **Somente no servidor**: webhook da Evolution, créditos/assinaturas, IA nativa e serviços na VPS |

> A `service_role` ignora RLS e **nunca** pode usar prefixo `NEXT_PUBLIC_`. Ela é obrigatória para as integrações de webhook/voz/MCP, mas não é necessária para um CRM local mínimo sem essas integrações.

## 2. Banco de dados

1. Faça backup do projeto se houver dados.
2. No **SQL Editor**, execute `supabase/migrations-manual/00-TODAS.sql` (gerado a partir de `supabase/migrations/`). Ele cria as tabelas, políticas RLS, triggers, storage e catálogo de planos.
3. Para habilitar envio/recebimento real, configure as variáveis do bloco "App web" em `env.example` na Vercel e na VPS (`servico-voz/`, `servico-mcp/`).

## 3. Verificação

Após configurar `.env.local` e reiniciar `npm run dev`:

- Acesse `/auth/register`, crie uma conta e siga o wizard de primeiros passos.
- Em **Configurações → Implantação e saúde**, confira "Saúde operacional" e "Ambiente": todos os itens devem aparecer como configurados para o módulo que você pretende usar.
- Se aparecer "Configuração Necessária", confira espaços extras, aspas e se a chave usada é a **anon/public** (não a service_role).

## 4. Erros comuns

- **"Invalid supabaseUrl"**: URL incompleta ou com espaços/aspas.
- **"Missing NEXT_PUBLIC_SUPABASE_ANON_KEY"**: chave anon ausente ou copiada da service_role.
- **"Não autenticado" no webhook**: confira `WHATSAPP_WEBHOOK_SECRET` e o vínculo da instância em `/configuracoes`.
- **"IA: Pendente"** mesmo após configurar `/plataforma`: salve a chave do provedor no painel do proprietário ou defina `OPENROUTER_API_KEY` no ambiente.
