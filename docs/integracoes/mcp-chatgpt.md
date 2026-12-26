# MCP + ChatGPT supervisor (F3.5)

Status: **somente leitura, no ar e validado** em 15/12/2026.

## Endpoint

Substitua `https://mcp.exemplo.com` pela URL pública configurada em `MCP_PUBLIC_URL` no deploy (ex.: `https://mcp.212.47.78.236.nip.io`):

- MCP: `https://mcp.exemplo.com/mcp`
- Metadados OAuth:
  - `/.well-known/oauth-protected-resource`
  - `/.well-known/oauth-authorization-server`
- Health: `https://mcp.exemplo.com/health`

HTTPS via Caddy (container `uana-caddy`), projeto `uana-mcp` em `/root/uana/mcp`.
O servidor compartilha a rede `uana_default` com n8n.

## Autenticação

- OAuth 2.1 com PKCE S256 + DCR (`/register`, `/authorize`, `/token`).
- Login por senha de administrador (não é a senha do CRM).
- Token JWT HS256, 2h, escopo `mcp:read`.
- Segredo e senha em `/root/uana/secrets/mcp.env` (chmod 600).
- Senha de acesso em `/root/uana/secrets/mcp-admin.env`.

## Ferramentas disponíveis

**Leitura (sem confirmação):**

- `listar_conversas` — filtros status/canal/limite
- `consultar_conversa` — mensagens da conversa
- `consultar_lead` — por id ou telefone
- `consultar_indicadores` — total, em aberto, ganhos, conversão, perdas por motivo
- `consultar_prompts` — agentes e versões de prompt
- `comparar_prompts` — diff de duas versões

**Escrita (confirmação obrigatória):**

- `criar_versao_prompt` — cria rascunho; não ativa
- `ativar_versao_prompt` — exige `ATIVAR v{n} {nome do agente}`
- `pausar_agente` — exige `PAUSAR {nome}`
- `retomar_agente` — exige `RETOMAR {nome}`
- `atualizar_base_conhecimento` — adiciona; remover exige `REMOVER {item_id}`
- `criar_followup` — cria tarefa no CRM
- `atualizar_status_lead` — exige `STATUS {lead_id} {status}`

Todas registram em `audit_log` (`acao = mcp_consulta` ou `mcp_*`),
incluindo a confirmação usada nas ações de escrita.


## Conectar no ChatGPT

1. ChatGPT **web** → **Plugins** → **Add custom MCP server**.
2. Nome: `Fluana`.
3. URL: `https://mcp.exemplo.com/mcp` (use o domínio do seu deploy)
4. Autenticação: **OAuth**. O ChatGPT descobre os metadados automaticamente.
5. Na tela de autorização, informe a senha de administrador do MCP.
6. **Create as a plugin** → instalar → em uma conversa digitar `@Fluana`.

> Requisito de conta: Business/Enterprise/Edu têm suporte completo. Pro pode
> conectar MCP somente leitura — validar no workspace antes.

## Exemplos de pedidos

- “Liste as conversas em aberto e resuma as objeções.”
- “Analise o desempenho da Sofia nos últimos 7 dias.”
- “Compare os indicadores da semana com a anterior.”
- “Quais perguntas a base de conhecimento não respondeu?”

## Limitações atuais

- Leitura é livre; toda escrita (prompt, base de conhecimento, pausar/ativar agente,
  follow-up e status de lead) exige a frase de confirmação listada acima e registra
  auditoria.
- Sem busca FULL TEXT; filtros são por status/canal/período.
- Sem acesso a gravações de voz (F5 ainda não implementada).
