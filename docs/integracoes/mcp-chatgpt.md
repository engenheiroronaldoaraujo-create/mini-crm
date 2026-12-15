# MCP + ChatGPT supervisor (F3.5)

Status: **somente leitura, no ar e validado** em 15/12/2026.

## Endpoint

- MCP: `https://mcp.212.47.78.236.nip.io/mcp`
- Metadados OAuth:
  - `/.well-known/oauth-protected-resource`
  - `/.well-known/oauth-authorization-server`
- Health: `https://mcp.212.47.78.236.nip.io/health`

HTTPS via Caddy (container `uana-caddy`), projeto `uana-mcp` em `/root/uana/mcp`.
O servidor compartilha a rede `uana_default` com n8n.

## Autenticação

- OAuth 2.1 com PKCE S256 + DCR (`/register`, `/authorize`, `/token`).
- Login por senha de administrador (não é a senha do CRM).
- Token JWT HS256, 2h, escopo `mcp:read`.
- Segredo e senha em `/root/uana/secrets/mcp.env` (chmod 600).
- Senha de acesso em `/root/uana/secrets/mcp-admin.env`.

## Ferramentas disponíveis

- `listar_conversas` — filtros status/canal/limite
- `consultar_conversa` — mensagens da conversa
- `consultar_lead` — por id ou telefone
- `consultar_indicadores` — total, em aberto, ganhos, conversão, perdas por motivo
- `consultar_prompts` — agentes e versões de prompt

Todas registram em `audit_log` (`acao = mcp_consulta`).

## Conectar no ChatGPT

1. ChatGPT **web** → **Plugins** → **Add custom MCP server**.
2. Nome: `Uana`.
3. URL: `https://mcp.212.47.78.236.nip.io/mcp`
4. Autenticação: **OAuth**. O ChatGPT descobre os metadados automaticamente.
5. Na tela de autorização, informe a senha de administrador do MCP.
6. **Create as a plugin** → instalar → em uma conversa digitar `@Uana`.

> Requisito de conta: Business/Enterprise/Edu têm suporte completo. Pro pode
> conectar MCP somente leitura — validar no workspace antes.

## Exemplos de pedidos

- “Liste as conversas em aberto e resuma as objeções.”
- “Analise o desempenho da Sofia nos últimos 7 dias.”
- “Compare os indicadores da semana com a anterior.”
- “Quais perguntas a base de conhecimento não respondeu?”

## Limitações atuais

- Somente leitura. Ferramentas de escrita (prompt, base, pausar agente) entram
  depois, sempre com aprovação explícita.
- Sem busca FULL TEXT; filtros são por status/canal/período.
- Sem acesso a gravações de voz (F5 ainda não implementada).
