import express from "express";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { SignJWT, jwtVerify } from "jose";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const PORT = Number(process.env.PORT || 3100);
const PUBLIC_URL = (process.env.MCP_PUBLIC_URL || "").replace(/\/$/, "");
const AUTH_PASSWORD = process.env.MCP_AUTH_PASSWORD || "";
const JWT_SECRET = process.env.MCP_JWT_SECRET || "";
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || "";
const WORKSPACE_ID = process.env.FLUANA_WORKSPACE_ID || process.env.UANA_WORKSPACE_ID || "";
const DATA_DIR = process.env.DATA_DIR || "/data";

if (!PUBLIC_URL || !AUTH_PASSWORD || !JWT_SECRET || !SUPABASE_URL || !SERVICE_KEY || !WORKSPACE_ID) {
  console.error("MCP: variáveis obrigatórias ausentes");
  process.exit(1);
}

const secret = new TextEncoder().encode(JWT_SECRET);
const clientsFile = path.join(DATA_DIR, "clients.json");
const clients = new Map<string, { redirect_uris: string[]; client_name?: string }>();
const codes = new Map<string, { client_id: string; redirect_uri: string; challenge: string; expires: number }>();

fs.mkdirSync(DATA_DIR, { recursive: true });
if (fs.existsSync(clientsFile)) {
  try {
    const bruto = JSON.parse(fs.readFileSync(clientsFile, "utf8")) as Record<string, { redirect_uris: string[]; client_name?: string }>;
    Object.entries(bruto).forEach(([id, valor]) => clients.set(id, valor));
  } catch {
    console.error("MCP: clients.json inválido");
  }
}

function salvarClients() {
  fs.writeFileSync(clientsFile, JSON.stringify(Object.fromEntries(clients), null, 2));
}

async function sbGet(caminho: string) {
  const resposta = await fetch(`${SUPABASE_URL}/rest/v1/${caminho}`, {
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
    },
  });
  if (!resposta.ok) throw new Error(await resposta.text());
  return resposta.json();
}

async function sbWrite(
  caminho: string,
  metodo: "POST" | "PATCH" | "DELETE",
  corpo?: unknown,
  prefer = "return=representation"
) {
  const resposta = await fetch(`${SUPABASE_URL}/rest/v1/${caminho}`, {
    method: metodo,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      Prefer: prefer,
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  if (!resposta.ok) throw new Error(await resposta.text());
  const textoResposta = await resposta.text();
  return textoResposta ? JSON.parse(textoResposta) : null;
}

async function auditar(
  ferramenta: string,
  args: unknown,
  acao = "mcp_consulta",
  aprovacao?: string
) {
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/audit_log`, {
      method: "POST",
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        workspace_id: WORKSPACE_ID,
        acao,
        entidade: "mcp",
        entidade_id: ferramenta,
        detalhe: { ferramenta, argumentos: args, aprovacao: aprovacao ?? null },
      }),
    });
  } catch {
    // auditoria não bloqueia a consulta
  }
}

function texto(dados: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(dados, null, 2) }] };
}

function criarServidor() {
  const server = new McpServer({ name: "fluana", version: "0.2.0" });

  const read = (
    name: string,
    description: string,
    schema: Record<string, z.ZodTypeAny>,
    handler: (args: any) => Promise<{ content: Array<{ type: "text"; text: string }> }>
  ) =>
    server.registerTool(
      name,
      {
        description,
        inputSchema: schema,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      handler
    );

  const write = (
    name: string,
    description: string,
    schema: Record<string, z.ZodTypeAny>,
    handler: (args: any) => Promise<{ content: Array<{ type: "text"; text: string }> }>,
    destructive = false
  ) =>
    server.registerTool(
      name,
      {
        description,
        inputSchema: schema,
        annotations: {
          readOnlyHint: false,
          destructiveHint: destructive,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      handler
    );

  async function buscarAgente(agentId: string) {
    const linhas = (await sbGet(
      `ai_agents?select=*&workspace_id=eq.${WORKSPACE_ID}&id=eq.${agentId}&limit=1`
    )) as Array<Record<string, any>>;
    if (!linhas.length) throw new Error("Agente não encontrado");
    return linhas[0];
  }

  async function buscarVersao(agentId: string, versao: number) {
    const linhas = (await sbGet(
      `ai_agent_versions?select=*&agent_id=eq.${agentId}&versao=eq.${versao}&limit=1`
    )) as Array<Record<string, any>>;
    if (!linhas.length) throw new Error(`Versão v${versao} não encontrada`);
    return linhas[0];
  }

  async function donoDoWorkspace() {
    const linhas = (await sbGet(
      `workspaces?select=owner_id&id=eq.${WORKSPACE_ID}&limit=1`
    )) as Array<{ owner_id: string }>;
    return linhas[0]?.owner_id;
  }

  read(
    "listar_conversas",
    "Lista conversas do workspace com filtros opcionais.",
    {
      status: z.enum(["aberta", "pendente", "encerrada"]).optional(),
      canal: z.enum(["whatsapp", "telefone", "manual"]).optional(),
      limite: z.number().int().min(1).max(100).optional(),
    },
    async (args) => {
      const filtros = [
        `workspace_id=eq.${WORKSPACE_ID}`,
        "order=updated_at.desc",
        `limit=${args.limite ?? 20}`,
      ];
      if (args.status) filtros.push(`status=eq.${args.status}`);
      if (args.canal) filtros.push(`canal=eq.${args.canal}`);
      const dados = await sbGet(
        `conversations?select=id,contato,canal,status,responsavel,updated_at,leads(name,company,phone)&${filtros.join("&")}`
      );
      await auditar("listar_conversas", args);
      return texto(dados);
    }
  );

  read(
    "consultar_conversa",
    "Retorna as mensagens de uma conversa.",
    {
      conversation_id: z.string().uuid(),
      limite: z.number().int().min(1).max(200).optional(),
    },
    async (args) => {
      const dados = await sbGet(
        `conversation_messages?select=direcao,tipo,conteudo,transcricao,created_at&conversation_id=eq.${args.conversation_id}&order=created_at.desc&limit=${args.limite ?? 50}`
      );
      await auditar("consultar_conversa", args);
      return texto((dados as unknown[]).slice().reverse());
    }
  );

  read(
    "consultar_lead",
    "Consulta um lead por id ou telefone.",
    {
      lead_id: z.string().uuid().optional(),
      telefone: z.string().min(8).optional(),
    },
    async (args) => {
      if (!args.lead_id && !args.telefone) {
        throw new Error("Informe lead_id ou telefone");
      }
      const filtro = args.lead_id ? `id=eq.${args.lead_id}` : `phone=eq.${args.telefone}`;
      const dados = await sbGet(
        `leads?select=*&workspace_id=eq.${WORKSPACE_ID}&${filtro}&limit=1`
      );
      await auditar("consultar_lead", args);
      return texto(dados);
    }
  );

  read(
    "consultar_indicadores",
    "Resumo comercial: total, em aberto, ganhos, conversão e perdas.",
    {
      de: z.string().optional(),
      ate: z.string().optional(),
    },
    async (args) => {
      const filtros = [`workspace_id=eq.${WORKSPACE_ID}`];
      if (args.de) filtros.push(`created_at=gte.${args.de}`);
      if (args.ate) filtros.push(`created_at=lte.${args.ate}`);
      const leads = (await sbGet(
        `leads?select=status,value,lost_reason,source,segmento&${filtros.join("&")}`
      )) as Array<{ status: string; value: number | string; lost_reason: string | null }>;
      const total = leads.length;
      const emAberto = leads
        .filter((l) => !["closed", "lost"].includes(l.status))
        .reduce((s, l) => s + Number(l.value || 0), 0);
      const ganho = leads
        .filter((l) => l.status === "closed")
        .reduce((s, l) => s + Number(l.value || 0), 0);
      const ganhos = leads.filter((l) => l.status === "closed").length;
      const perdas = leads.filter((l) => l.status === "lost").length;
      const finalizados = ganhos + perdas;
      const perdasPorMotivo = leads
        .filter((l) => l.status === "lost")
        .reduce<Record<string, number>>((mapa, lead) => {
          const motivo = lead.lost_reason || "nao_informado";
          mapa[motivo] = (mapa[motivo] ?? 0) + 1;
          return mapa;
        }, {});
      await auditar("consultar_indicadores", args);
      return texto({
        total,
        em_aberto_usd: emAberto,
        ganho_usd: ganho,
        ganhos,
        perdas,
        conversao_percentual: finalizados ? Math.round((ganhos / finalizados) * 100) : 0,
        perdas_por_motivo: perdasPorMotivo,
      });
    }
  );

  read(
    "consultar_prompts",
    "Lista agentes e versões de prompt configuradas.",
    {
      agent_id: z.string().uuid().optional(),
    },
    async (args) => {
      const filtro = args.agent_id
        ? `id=eq.${args.agent_id}`
        : `workspace_id=eq.${WORKSPACE_ID}`;
      const agentes = await sbGet(
        `ai_agents?select=id,nome,tipo,modelo,ativo,versao_ativa,system_prompt&${filtro}`
      );
      const versoes = await sbGet(
        `ai_agent_versions?select=agent_id,versao,system_prompt,motivo,created_at&workspace_id=eq.${WORKSPACE_ID}&order=versao.desc`
      );
      await auditar("consultar_prompts", args);
      return texto({ agentes, versoes });
    }
  );

  read(
    "comparar_prompts",
    "Compara duas versões de prompt de um agente.",
    {
      agent_id: z.string().uuid(),
      versao_a: z.number().int().min(1),
      versao_b: z.number().int().min(1),
    },
    async (args) => {
      const a = await buscarVersao(args.agent_id, args.versao_a);
      const b = await buscarVersao(args.agent_id, args.versao_b);
      await auditar("comparar_prompts", args);
      return texto({
        versao_a: { versao: a.versao, prompt: a.system_prompt, motivo: a.motivo },
        versao_b: { versao: b.versao, prompt: b.system_prompt, motivo: b.motivo },
      });
    }
  );

  write(
    "criar_versao_prompt",
    "Cria uma versão RASCUNHO do prompt (não ativa).",
    {
      agent_id: z.string().uuid(),
      system_prompt: z.string().min(20),
      motivo: z.string().min(3),
    },
    async (args) => {
      const agente = await buscarAgente(args.agent_id);
      const ultimas = (await sbGet(
        `ai_agent_versions?select=versao&agent_id=eq.${args.agent_id}&order=versao.desc&limit=1`
      )) as Array<{ versao: number }>;
      const proxima = Math.max(Number(agente.versao_ativa) || 1, ultimas[0]?.versao ?? 0) + 1;
      const criada = await sbWrite("ai_agent_versions", "POST", {
        workspace_id: WORKSPACE_ID,
        agent_id: args.agent_id,
        versao: proxima,
        system_prompt: args.system_prompt,
        parametros: { modelo: agente.modelo, temperatura: agente.temperatura },
        motivo: args.motivo,
      });
      await auditar("criar_versao_prompt", args, "mcp_criar_versao");
      return texto({ ok: true, versao: proxima, registro: criada });
    }
  );

  write(
    "ativar_versao_prompt",
    "Ativa uma versão existente. Exige confirmação textual exata do operador.",
    {
      agent_id: z.string().uuid(),
      versao: z.number().int().min(1),
      confirmacao: z.string().min(5),
    },
    async (args) => {
      const agente = await buscarAgente(args.agent_id);
      const versao = await buscarVersao(args.agent_id, args.versao);
      const esperado = `ATIVAR v${args.versao} ${agente.nome}`;
      if (args.confirmacao.trim() !== esperado) {
        throw new Error(
          `Confirmação inválida. Para aplicar, peça ao operador digitar exatamente: ${esperado}`
        );
      }
      await sbWrite(`ai_agents?id=eq.${args.agent_id}`, "PATCH", {
        system_prompt: versao.system_prompt,
        versao_ativa: args.versao,
      });
      await auditar("ativar_versao_prompt", args, "mcp_ativar_versao", args.confirmacao);
      return texto({ ok: true, agente: agente.nome, versao_ativa: args.versao });
    },
    true
  );

  write(
    "pausar_agente",
    "Pausa um agente. Exige confirmação textual exata.",
    {
      agent_id: z.string().uuid(),
      confirmacao: z.string().min(5),
    },
    async (args) => {
      const agente = await buscarAgente(args.agent_id);
      const esperado = `PAUSAR ${agente.nome}`;
      if (args.confirmacao.trim() !== esperado) {
        throw new Error(`Confirmação inválida. Digite exatamente: ${esperado}`);
      }
      await sbWrite(`ai_agents?id=eq.${args.agent_id}`, "PATCH", { ativo: false });
      await auditar("pausar_agente", args, "mcp_pausar_agente", args.confirmacao);
      return texto({ ok: true, agente: agente.nome, ativo: false });
    },
    true
  );

  write(
    "retomar_agente",
    "Retoma um agente pausado. Exige confirmação textual exata.",
    {
      agent_id: z.string().uuid(),
      confirmacao: z.string().min(5),
    },
    async (args) => {
      const agente = await buscarAgente(args.agent_id);
      const esperado = `RETOMAR ${agente.nome}`;
      if (args.confirmacao.trim() !== esperado) {
        throw new Error(`Confirmação inválida. Digite exatamente: ${esperado}`);
      }
      await sbWrite(`ai_agents?id=eq.${args.agent_id}`, "PATCH", { ativo: true });
      await auditar("retomar_agente", args, "mcp_retomar_agente", args.confirmacao);
      return texto({ ok: true, agente: agente.nome, ativo: true });
    }
  );

  write(
    "atualizar_base_conhecimento",
    "Adiciona ou remove um item da base de conhecimento do agente.",
    {
      agent_id: z.string().uuid(),
      operacao: z.enum(["add", "remove"]),
      titulo: z.string().optional(),
      conteudo: z.string().optional(),
      item_id: z.string().uuid().optional(),
      confirmacao: z.string().optional(),
    },
    async (args) => {
      if (args.operacao === "add") {
        if (!args.titulo || !args.conteudo) {
          throw new Error("Para adicionar, informe título e conteúdo");
        }
        const item = await sbWrite("ai_agent_knowledge", "POST", {
          workspace_id: WORKSPACE_ID,
          agent_id: args.agent_id,
          titulo: args.titulo,
          conteudo: args.conteudo,
          origem: "mcp",
        });
        await auditar("atualizar_base_conhecimento", args, "mcp_add_conhecimento");
        return texto({ ok: true, item });
      }

      if (!args.item_id) throw new Error("Para remover, informe item_id");
      const esperado = `REMOVER ${args.item_id}`;
      if ((args.confirmacao || "").trim() !== esperado) {
        throw new Error(`Confirmação inválida. Digite exatamente: ${esperado}`);
      }
      await sbWrite(`ai_agent_knowledge?id=eq.${args.item_id}`, "DELETE", undefined, "return=minimal");
      await auditar("atualizar_base_conhecimento", args, "mcp_remove_conhecimento", args.confirmacao);
      return texto({ ok: true, removido: args.item_id });
    },
    true
  );

  write(
    "criar_followup",
    "Cria um follow-up para um lead.",
    {
      lead_id: z.string().uuid(),
      descricao: z.string().min(3),
      due_date: z.string().min(10),
    },
    async (args) => {
      const dono = await donoDoWorkspace();
      if (!dono) throw new Error("Workspace sem owner");
      const criado = await sbWrite("follow_ups", "POST", {
        workspace_id: WORKSPACE_ID,
        user_id: dono,
        lead_id: args.lead_id,
        descricao: args.descricao,
        due_date: args.due_date,
      });
      await auditar("criar_followup", args, "mcp_criar_followup");
      return texto({ ok: true, followup: criado });
    }
  );

  write(
    "atualizar_status_lead",
    "Move um lead de estágio. Exige confirmação textual exata.",
    {
      lead_id: z.string().uuid(),
      status: z.enum(["new", "contacted", "negotiation", "closed", "lost"]),
      motivo: z.string().optional(),
      confirmacao: z.string().min(5),
    },
    async (args) => {
      const leads = (await sbGet(
        `leads?select=id,name,status&workspace_id=eq.${WORKSPACE_ID}&id=eq.${args.lead_id}&limit=1`
      )) as Array<{ id: string; name: string; status: string }>;
      if (!leads.length) throw new Error("Lead não encontrado");
      const lead = leads[0];
      const esperado = `STATUS ${args.lead_id} ${args.status}`;
      if (args.confirmacao.trim() !== esperado) {
        throw new Error(`Confirmação inválida. Digite exatamente: ${esperado}`);
      }
      const dono = await donoDoWorkspace();
      const patch: Record<string, unknown> = { status: args.status };
      if (args.status === "lost" && args.motivo) patch.lost_reason = args.motivo;
      await sbWrite(`leads?id=eq.${args.lead_id}`, "PATCH", patch);
      await sbWrite("stage_history", "POST", {
        workspace_id: WORKSPACE_ID,
        user_id: dono,
        lead_id: args.lead_id,
        de: lead.status,
        para: args.status,
      });
      await auditar("atualizar_status_lead", args, "mcp_status_lead", args.confirmacao);
      return texto({ ok: true, lead: lead.name, de: lead.status, para: args.status });
    },
    true
  );

  return server;
}

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: false }));

function paginaLogin(params: Record<string, string>, erro = "") {
  const hidden = Object.entries(params)
    .map(([k, v]) => `<input type="hidden" name="${k}" value="${v.replace(/"/g, "&quot;")}" />`)
    .join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Fluana MCP</title>
  <style>
    body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f172a;font-family:system-ui,sans-serif;color:#e2e8f0}
    .card{width:min(420px,92vw);background:#111827;border:1px solid #1f2937;border-radius:16px;padding:28px}
    h1{font-size:20px;margin:0 0 6px}p{color:#94a3b8;font-size:13px;margin:0 0 18px}
    label{display:block;font-size:12px;color:#cbd5e1;margin:12px 0 6px}
    input[type=password]{width:100%;padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0b1220;color:#e2e8f0}
    button{margin-top:18px;width:100%;padding:11px;border:0;border-radius:10px;background:#0f766e;color:#fff;font-weight:700;cursor:pointer}
    .erro{color:#fca5a5;font-size:12px;margin-top:10px}
  </style></head><body><form class="card" method="post" action="/authorize">
    <h1>Fluana · autorização</h1>
    <p>O ChatGPT está pedindo acesso somente leitura ao seu CRM.</p>
    ${hidden}
    <label for="senha">Senha de administrador</label>
    <input id="senha" name="senha" type="password" required autofocus />
    ${erro ? `<div class="erro">${erro}</div>` : ""}
    <button type="submit">Autorizar acesso</button>
  </form></body></html>`;
}

app.get("/health", (_req, res) => res.json({ ok: true }));

app.get("/.well-known/oauth-protected-resource", (_req, res) => {
  res.json({
    resource: PUBLIC_URL,
    authorization_servers: [PUBLIC_URL],
    scopes_supported: ["mcp:read"],
    resource_documentation: `${PUBLIC_URL}/`,
  });
});

app.get("/.well-known/oauth-authorization-server", (_req, res) => {
  res.json({
    issuer: PUBLIC_URL,
    authorization_endpoint: `${PUBLIC_URL}/authorize`,
    token_endpoint: `${PUBLIC_URL}/token`,
    registration_endpoint: `${PUBLIC_URL}/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["mcp:read"],
  });
});

app.post("/register", (req, res) => {
  const redirectUris = Array.isArray(req.body?.redirect_uris) ? req.body.redirect_uris : [];
  if (!redirectUris.length) {
    return res.status(400).json({ error: "invalid_redirect_uri" });
  }
  const clientId = randomUUID();
  clients.set(clientId, { redirect_uris: redirectUris, client_name: req.body?.client_name });
  salvarClients();
  return res.status(201).json({
    client_id: clientId,
    redirect_uris: redirectUris,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code"],
    response_types: ["code"],
  });
});

app.get("/authorize", (req, res) => {
  const q = req.query as Record<string, string>;
  const cliente = clients.get(q.client_id);
  if (!cliente || !cliente.redirect_uris.includes(q.redirect_uri)) {
    return res.status(400).send("Cliente ou redirect_uri inválido");
  }
  if (q.response_type !== "code" || q.code_challenge_method !== "S256" || !q.code_challenge) {
    return res.status(400).send("Parâmetros OAuth inválidos (PKCE obrigatório)");
  }
  return res.send(paginaLogin(q));
});

app.post("/authorize", (req, res) => {
  const b = req.body as Record<string, string>;
  if (b.senha !== AUTH_PASSWORD) {
    return res.status(401).send(paginaLogin(b, "Senha incorreta."));
  }
  const code = randomUUID();
  codes.set(code, {
    client_id: b.client_id,
    redirect_uri: b.redirect_uri,
    challenge: b.code_challenge,
    expires: Date.now() + 5 * 60 * 1000,
  });
  const destino = new URL(b.redirect_uri);
  destino.searchParams.set("code", code);
  if (b.state) destino.searchParams.set("state", b.state);
  return res.redirect(destino.toString());
});

app.post("/token", async (req, res) => {
  const b = req.body as Record<string, string>;
  if (b.grant_type !== "authorization_code") {
    return res.status(400).json({ error: "unsupported_grant_type" });
  }
  const registro = codes.get(b.code);
  if (!registro || registro.expires < Date.now()) {
    return res.status(400).json({ error: "invalid_grant" });
  }
  if (registro.client_id !== b.client_id || registro.redirect_uri !== b.redirect_uri) {
    return res.status(400).json({ error: "invalid_grant" });
  }
  if (!b.code_verifier) {
    return res.status(400).json({ error: "invalid_request" });
  }
  const calculado = createHash("sha256").update(b.code_verifier).digest("base64url");
  if (calculado !== registro.challenge) {
    return res.status(400).json({ error: "invalid_grant" });
  }
  codes.delete(b.code);

  const token = await new SignJWT({ scope: "mcp:read" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("ronaldo")
    .setIssuer(PUBLIC_URL)
    .setAudience(PUBLIC_URL)
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(secret);

  return res.json({
    access_token: token,
    token_type: "Bearer",
    expires_in: 7200,
    scope: "mcp:read",
  });
});

async function autenticar(req: express.Request, res: express.Response, next: express.NextFunction) {
  const cabecalho = req.headers.authorization || "";
  const token = cabecalho.startsWith("Bearer ") ? cabecalho.slice(7) : "";
  if (!token) {
    res.setHeader(
      "WWW-Authenticate",
      `Bearer resource_metadata="${PUBLIC_URL}/.well-known/oauth-protected-resource"`
    );
    return res.status(401).json({ error: "unauthorized" });
  }
  try {
    await jwtVerify(token, secret, { issuer: PUBLIC_URL, audience: PUBLIC_URL });
    return next();
  } catch {
    res.setHeader(
      "WWW-Authenticate",
      `Bearer resource_metadata="${PUBLIC_URL}/.well-known/oauth-protected-resource"`
    );
    return res.status(401).json({ error: "invalid_token" });
  }
}

app.post("/mcp", autenticar, async (req, res) => {
  const server = criarServidor();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

app.get("/mcp", autenticar, (_req, res) => {
  res.status(405).json({ error: "use POST" });
});

app.get("/", (_req, res) => {
  res.json({
    name: "Fluana MCP",
    description: "Servidor MCP somente leitura para supervisão do CRM.",
    mcp: `${PUBLIC_URL}/mcp`,
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Fluana MCP em ${PUBLIC_URL} (porta ${PORT})`);
});
