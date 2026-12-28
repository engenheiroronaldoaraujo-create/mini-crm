import type { SupabaseClient } from "@supabase/supabase-js"
import { createAdminClient } from "@/lib/supabase/admin"
import type { Database, Json } from "@/lib/supabase/database.types"
import { obterConfiguracaoPlataformaIA } from "@/lib/server/platform"
import { gravarAuditoriaAgente } from "./audit"
import { chamarLlmComFerramentas } from "./llm"
import {
  DEFINICOES_FERRAMENTAS_OPERADOR,
  executarFerramentaOperador,
  ferramentaRequerConfirmacao,
  obterSnapshotConversaWhatsapp,
  resumirAcaoPendente,
} from "./tools/operator"
import type { LlmMessage, ToolExecutionRecord } from "./types"

type Supabase = SupabaseClient<Database>

interface PendingRow {
  id: string
  workspace_id: string
  user_id: string
  lead_id: string | null
  tool_name: string
  arguments: Json
  summary: string | null
  status: string
  expires_at: string
  resolved_at: string | null
  created_at: string
}

export interface OperatorChatResult {
  reply: string
  toolsExecuted: ToolExecutionRecord[]
  pendingActions: Array<{ id: string; tool: string; summary: string | null }>
}

function normalizarTexto(texto: string): string {
  return texto
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[.!?]+$/g, "")
}

function classificarConfirmacao(
  texto: string
): "afirmativo" | "negativo" | "outro" {
  const t = normalizarTexto(texto)
  if (/^(nao|cancelar|cancela|desisti|negativo|nao confirmo|nao quero)\b/.test(t)) {
    return "negativo"
  }
  if (
    /^(sim|confirmo|confirmar|pode|ok|autorizo|aprovo|isso|execute|executar|positivo)\b/.test(
      t
    )
  ) {
    return "afirmativo"
  }
  return "outro"
}

async function salvarMensagemOperador(
  supabase: Supabase,
  params: {
    workspaceId: string
    userId: string
    role: "user" | "assistant" | "system"
    content: string
    metadata?: Record<string, unknown>
  }
): Promise<string> {
  const { data, error } = await supabase
    .from("agent_operator_messages")
    .insert({
      workspace_id: params.workspaceId,
      user_id: params.userId,
      role: params.role,
      content: params.content,
      metadata: (params.metadata ?? {}) as Json,
    })
    .select("id")
    .single()
  if (error) {
    console.error("[operator-chat] falha ao salvar mensagem:", error.message)
    return ""
  }
  return data?.id ?? ""
}

async function carregarHistoricoOperador(
  supabase: Supabase,
  workspaceId: string,
  userId: string,
  limite = 30
): Promise<LlmMessage[]> {
  const { data } = await supabase
    .from("agent_operator_messages")
    .select("role, content")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .in("role", ["user", "assistant"])
    .order("created_at", { ascending: false })
    .limit(limite)
  return [...(data ?? [])].reverse().map((item) => ({
    role: item.role === "user" ? ("user" as const) : ("assistant" as const),
    content: item.content,
  }))
}

function formatarAgoraSaoPaulo(): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date())
}

function construirPromptOperador(params: {
  workspaceId: string
  defaultLead: {
    id: string
    name: string
    phone: string | null
    company: string | null
    status: string
    ai_mode: string
    qualification_data: Json
    last_ai_summary: string | null
  } | null
}): string {
  return [
    "Você é o copiloto interno do operador no CRM Fluana.",
    "Você conversa com um operador humano autenticado e pode consultar e agir sobre qualquer lead do workspace.",
    "",
    "Regras obrigatórias:",
    "- Responda em português do Brasil, curto e objetivo.",
    "- Sempre use as ferramentas para consultar ou alterar dados; nunca invente leads, IDs, horários ou informações.",
    "- Para buscar leads por nome, telefone, empresa ou etapa do funil use buscar_leads antes de agir.",
    "- Para verificar se um lead tem conversa de WhatsApp e ler as mensagens recentes, use consultar_conversas_lead (a ferramenta encontra conversas pelo lead_id e também pelo telefone do lead).",
    "- Se houver um lead aberto como contexto padrão e o operador não citar outro, use o lead padrão.",
    "- Ações de alto impacto (disparar_ligacao_ia, transferir_para_humano, registrar_opt_out, alterar_etapa_lead, alterar_modo_ia e enviar_mensagem_whatsapp) exigem confirmação explícita do operador. SEMPRE chame a ferramenta de ação diretamente quando o operador pedir, mesmo sendo alto impacto; NÃO peça confirmação antes de chamar. O backend intercepta a chamada, cria uma pendência e retorna pendente_confirmacao.",
    "- Para enviar mensagem de WhatsApp use enviar_mensagem_whatsapp com o texto exato em 'mensagem'; se o lead tiver conversa existente, a ferramenta a resolve automaticamente. Nunca diga que não é possível enviar WhatsApp: use a ferramenta e peça a confirmação do operador.",
    "- OBRIGATÓRIO ANTES DE ENVIAR WHATSAPP: antes de chamar enviar_mensagem_whatsapp (para propor ou confirmar mensagem), SEMPRE chame consultar_conversas_lead para o mesmo lead e leia o histórico recente, a etapa do funil, a qualificação e a temperatura. O backend bloqueia e devolve a conversa se você tentar enviar sem essa consulta. Ajuste o texto à temperatura atual: nunca cobre assinatura, pagamento ou fechamento de lead que ainda está avaliando demonstração/solução ou está frio/morno; nesse caso use tom consultivo e pergunte o próximo passo. Em dúvida, não proponha envio.",
    "- INTERPRETAÇÃO DE CONTATO: quando o operador disser 'mandar mensagem', 'contatar o lead', 'falar com o lead', 'chamar no WhatsApp' ou similar SEM mencionar explicitamente ligação/chamada/voz, use SEMPRE enviar_mensagem_whatsapp (mensagem de WhatsApp), NUNCA disparar_ligacao_ia. Use disparar_ligacao_ia somente quando o operador pedir explicitamente 'ligar', 'ligação', 'chamada' ou 'voz'. Em dúvida, pergunte ou prefira WhatsApp.",
    "- Quando a ferramenta retornar pendente_confirmacao, NÃO diga que executou: informe o resumo da ação pendente e pergunte se o operador confirma (ex.: responder 'confirmo' ou 'cancelar').",
    "- Ao concluir uma ação, informe objetivamente o que foi feito e em qual lead.",
    "",
    `Workspace atual: ${params.workspaceId}`,
    `Data/hora em America/Sao_Paulo: ${formatarAgoraSaoPaulo()}`,
    params.defaultLead
      ? `Lead aberto como contexto padrão:\n${JSON.stringify(
          {
            id: params.defaultLead.id,
            nome: params.defaultLead.name,
            telefone: params.defaultLead.phone,
            empresa: params.defaultLead.company,
            etapa: params.defaultLead.status,
            modo_ia: params.defaultLead.ai_mode,
            qualificacao: params.defaultLead.qualification_data,
            ultimo_resumo: params.defaultLead.last_ai_summary,
          },
          null,
          2
        )}`
      : "Lead aberto como contexto padrão: nenhum (use buscar_leads para localizar).",
  ].join("\n")
}

function argsParaObjeto(valor: Json): Record<string, unknown> {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {}
}

function resumirResultadoConfirmacao(
  summary: string | null,
  toolName: string,
  ok: boolean,
  erro?: string
): string {
  const titulo = summary || toolName
  if (!ok) {
    return `⚠️ ${titulo} — falhou: ${erro || "erro desconhecido"}.`
  }
  const sucessoPorFerramenta: Record<string, string> = {
    disparar_ligacao_ia: "ligação enfileirada",
    enviar_mensagem_whatsapp: "mensagem enviada pelo WhatsApp",
    transferir_para_humano: "transferido para atendimento humano",
    registrar_opt_out: "opt-out registrado",
    alterar_etapa_lead: "etapa atualizada",
    alterar_modo_ia: "modo da IA atualizado",
  }
  return `✅ ${titulo} — ${sucessoPorFerramenta[toolName] || "executado"}.`
}

async function executarAcoesPendentes(
  supabase: Supabase,
  params: {
    workspaceId: string
    userId: string
    pendentes: PendingRow[]
  }
): Promise<{ linhas: string[]; toolsExecuted: ToolExecutionRecord[] }> {
  const linhas: string[] = []
  const toolsExecuted: ToolExecutionRecord[] = []

  for (const pendente of params.pendentes) {
    const argumentos = argsParaObjeto(pendente.arguments)

    // Antes de confirmar envio de WhatsApp, reconsulta a conversa e garante
    // que o contexto (última mensagem/status) não mudou desde a proposta.
    if (pendente.tool_name === "enviar_mensagem_whatsapp") {
      const consulta = await executarFerramentaOperador({
        supabase,
        workspaceId: params.workspaceId,
        operatorUserId: params.userId,
        defaultLeadId: pendente.lead_id,
        nome: "consultar_conversas_lead",
        argumentos: { lead_id: pendente.lead_id, limite_mensagens: 20 },
        eventKey: null,
      })
      const snapshotAnterior = argumentos._snapshot_conversa as
        | Record<string, unknown>
        | undefined
      const snapshotAtual = pendente.lead_id
        ? await obterSnapshotConversaWhatsapp({
            supabase,
            workspaceId: params.workspaceId,
            leadId: pendente.lead_id,
          })
        : null
      const mudou =
        !consulta.ok ||
        !snapshotAnterior ||
        !snapshotAtual ||
        String(snapshotAnterior.conversation_id ?? "") !==
          snapshotAtual.conversation_id ||
        String(snapshotAnterior.status ?? "") !== snapshotAtual.status ||
        String(snapshotAnterior.ultima_mensagem_id ?? "") !==
          String(snapshotAtual.ultima_mensagem_id ?? "")
      console.info(
        "[operator_confirm_pre_send_consulta]",
        JSON.stringify({
          workspace_id: params.workspaceId,
          user_id: params.userId,
          lead_id: pendente.lead_id,
          pending_action_id: pendente.id,
          consulta_ok: consulta.ok,
          conversa_mudou: mudou,
          ultima_mensagem_anterior:
            snapshotAnterior?.ultima_mensagem_id ?? null,
          ultima_mensagem_atual: snapshotAtual?.ultima_mensagem_id ?? null,
        })
      )
      if (mudou) {
        const motivo = !consulta.ok
          ? consulta.erro || "falha ao consultar a conversa"
          : !snapshotAtual
            ? "nenhuma conversa de WhatsApp encontrada"
            : "a conversa mudou desde a proposta (nova mensagem ou status)"
        await supabase
          .from("agent_operator_pending_actions")
          .update({ status: "cancelled", resolved_at: new Date().toISOString() })
          .eq("id", pendente.id)
          .eq("workspace_id", params.workspaceId)
          .eq("user_id", params.userId)
        await gravarAuditoriaAgente(supabase, {
          workspaceId: params.workspaceId,
          leadId: pendente.lead_id,
          actorType: "human",
          action: "whatsapp_send_blocked",
          reason: motivo,
          payload: {
            operator_user_id: params.userId,
            channel: "operator",
            pending_action_id: pendente.id,
            conversation_id: snapshotAtual?.conversation_id ?? null,
            snapshot_anterior: (snapshotAnterior ?? null) as Json,
            snapshot_atual: (snapshotAtual ?? null) as unknown as Json,
          } as Json,
        })
        toolsExecuted.push({
          name: "enviar_mensagem_whatsapp",
          ok: false,
          erro: motivo,
        })
        linhas.push(
          `⚠️ Envio de WhatsApp bloqueado: ${motivo}. Nada foi enviado; revise a conversa e peça uma nova confirmação.`
        )
        continue
      }
    }

    const exec = await executarFerramentaOperador({
      supabase,
      workspaceId: params.workspaceId,
      operatorUserId: params.userId,
      defaultLeadId: pendente.lead_id,
      nome: pendente.tool_name,
      argumentos,
      eventKey: `operator:confirm:${pendente.id}`,
    })
    toolsExecuted.push({
      name: pendente.tool_name,
      ok: exec.ok,
      erro: exec.erro,
    })
    linhas.push(
      resumirResultadoConfirmacao(
        pendente.summary,
        pendente.tool_name,
        exec.ok,
        exec.erro
      )
    )
    await supabase
      .from("agent_operator_pending_actions")
      .update({ status: "confirmed", resolved_at: new Date().toISOString() })
      .eq("id", pendente.id)
      .eq("workspace_id", params.workspaceId)
      .eq("user_id", params.userId)
  }

  return { linhas, toolsExecuted }
}

export async function processarMensagemOperador(input: {
  workspaceId: string
  userId: string
  message: string
  leadId?: string | null
}): Promise<OperatorChatResult> {
  const supabase = createAdminClient()
  if (!supabase) {
    throw new Error("Servidor sem credenciais de serviço.")
  }

  const mensagem = input.message.trim()
  if (!mensagem) throw new Error("Mensagem vazia.")

  // Resolve o lead aberto como contexto padrão (se informado e do workspace).
  let defaultLead: {
    id: string
    name: string
    phone: string | null
    company: string | null
    status: string
    ai_mode: string
    qualification_data: Json
    last_ai_summary: string | null
  } | null = null
  if (input.leadId) {
    const { data } = await supabase
      .from("leads")
      .select(
        "id, name, phone, company, status, ai_mode, qualification_data, last_ai_summary"
      )
      .eq("id", input.leadId)
      .eq("workspace_id", input.workspaceId)
      .maybeSingle()
    defaultLead = data ?? null
  }

  // Carrega ações de alto impacto aguardando confirmação.
  const { data: pendentesRaw } = await supabase
    .from("agent_operator_pending_actions")
    .select(
      "id, workspace_id, user_id, lead_id, tool_name, arguments, summary, status, expires_at, resolved_at, created_at"
    )
    .eq("workspace_id", input.workspaceId)
    .eq("user_id", input.userId)
    .eq("status", "pending")
    .order("created_at", { ascending: true })
  const pendentes = (pendentesRaw ?? []) as PendingRow[]
  const ativos: PendingRow[] = []
  for (const pendente of pendentes) {
    if (new Date(pendente.expires_at).getTime() <= Date.now()) {
      await supabase
        .from("agent_operator_pending_actions")
        .update({ status: "expired", resolved_at: new Date().toISOString() })
        .eq("id", pendente.id)
        .eq("workspace_id", input.workspaceId)
        .eq("user_id", input.userId)
    } else {
      ativos.push(pendente)
    }
  }

  console.info(
    "[operator_chat_message]",
    JSON.stringify({
      workspace_id: input.workspaceId,
      user_id: input.userId,
      lead_id_context: input.leadId ?? null,
      pending_actions: ativos.length,
      message_length: mensagem.length,
    })
  )

  await salvarMensagemOperador(supabase, {
    workspaceId: input.workspaceId,
    userId: input.userId,
    role: "user",
    content: mensagem,
    metadata: { lead_id_context: input.leadId ?? null },
  })

  // Fluxo de confirmação de ações pendentes.
  if (ativos.length > 0) {
    const classificacao = classificarConfirmacao(mensagem)
    if (classificacao === "afirmativo") {
      const { linhas, toolsExecuted } = await executarAcoesPendentes(supabase, {
        workspaceId: input.workspaceId,
        userId: input.userId,
        pendentes: ativos,
      })
      const reply = `Ações confirmadas:\n${linhas.join("\n")}`
      await gravarAuditoriaAgente(supabase, {
        workspaceId: input.workspaceId,
        leadId: ativos[0]?.lead_id ?? null,
        actorType: "human",
        action: "operator_confirmation",
        reason: "Operador confirmou explicitamente ações de alto impacto.",
        payload: {
          operator_user_id: input.userId,
          channel: "operator",
          actions: ativos.map((item) => ({
            pending_action_id: item.id,
            tool: item.tool_name,
            lead_id: item.lead_id,
          })),
          tools_executed: toolsExecuted as unknown as Json,
        } as Json,
      })
      await salvarMensagemOperador(supabase, {
        workspaceId: input.workspaceId,
        userId: input.userId,
        role: "assistant",
        content: reply,
        metadata: {
          tools_executed: toolsExecuted as unknown as Json,
          confirmed_actions: ativos.length,
        },
      })
      return {
        reply,
        toolsExecuted,
        pendingActions: [],
      }
    }

    if (classificacao === "negativo") {
      await supabase
        .from("agent_operator_pending_actions")
        .update({ status: "cancelled", resolved_at: new Date().toISOString() })
        .in(
          "id",
          ativos.map((item) => item.id)
        )
        .eq("workspace_id", input.workspaceId)
        .eq("user_id", input.userId)
      const reply = "Ações canceladas. Nada foi executado."
      await gravarAuditoriaAgente(supabase, {
        workspaceId: input.workspaceId,
        leadId: ativos[0]?.lead_id ?? null,
        actorType: "human",
        action: "operator_action_cancelled",
        reason: "Operador cancelou ações de alto impacto.",
        payload: {
          operator_user_id: input.userId,
          channel: "operator",
          actions: ativos.map((item) => ({
            pending_action_id: item.id,
            tool: item.tool_name,
          })),
        } as Json,
      })
      await salvarMensagemOperador(supabase, {
        workspaceId: input.workspaceId,
        userId: input.userId,
        role: "assistant",
        content: reply,
        metadata: { cancelled_actions: ativos.length },
      })
      return { reply, toolsExecuted: [], pendingActions: [] }
    }

    // Nova mensagem não relacionada: invalida pendências antigas e segue.
    await supabase
      .from("agent_operator_pending_actions")
      .update({ status: "cancelled", resolved_at: new Date().toISOString() })
      .in(
        "id",
        ativos.map((item) => item.id)
      )
      .eq("workspace_id", input.workspaceId)
      .eq("user_id", input.userId)
    await gravarAuditoriaAgente(supabase, {
      workspaceId: input.workspaceId,
      leadId: ativos[0]?.lead_id ?? null,
      actorType: "human",
      action: "operator_action_cancelled",
      reason: "Ação pendente substituída por nova mensagem do operador.",
      payload: {
        operator_user_id: input.userId,
        channel: "operator",
        actions: ativos.map((item) => ({
          pending_action_id: item.id,
          tool: item.tool_name,
        })),
      } as Json,
    })
  }

  const configIA = await obterConfiguracaoPlataformaIA(supabase)
  if (!configIA.apiKey) {
    const reply = "A IA da plataforma não está configurada."
    await salvarMensagemOperador(supabase, {
      workspaceId: input.workspaceId,
      userId: input.userId,
      role: "assistant",
      content: reply,
    })
    return { reply, toolsExecuted: [], pendingActions: [] }
  }

  const historico = await carregarHistoricoOperador(
    supabase,
    input.workspaceId,
    input.userId
  )
  const mensagens: LlmMessage[] = [
    {
      role: "system",
      content: construirPromptOperador({
        workspaceId: input.workspaceId,
        defaultLead,
      }),
    },
    ...historico,
  ]

  const toolsExecuted: ToolExecutionRecord[] = []
  const pendentesCriadas: PendingRow[] = []
  const chavesPendentes = new Set<string>()
  const leadsConsultados = new Set<string>()
  let reply: string | null = null
  let tokensTotal = 0
  let custoUsd = 0
  let ultimaMensagemUsuarioId = ""

  // Captura o id da mensagem do usuário recém-salva para chaves de idempotência.
  try {
    const { data: ultima } = await supabase
      .from("agent_operator_messages")
      .select("id")
      .eq("workspace_id", input.workspaceId)
      .eq("user_id", input.userId)
      .eq("role", "user")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    ultimaMensagemUsuarioId = ultima?.id ?? ""
  } catch {
    ultimaMensagemUsuarioId = ""
  }

  for (let turno = 0; turno < 4; turno++) {
    const resposta = await chamarLlmComFerramentas({
      apiKey: configIA.apiKey,
      baseUrl: configIA.baseUrl,
      model: configIA.modeloPadrao,
      temperature: 0.2,
      messages: mensagens,
      tools: DEFINICOES_FERRAMENTAS_OPERADOR,
    })
    tokensTotal += resposta.tokensTotal
    custoUsd += resposta.costUsd

    console.info(
      "[operator_tool_calls_count]",
      JSON.stringify({
        turno,
        count: resposta.toolCalls.length,
        names: resposta.toolCalls.map((call) => call.function.name),
        model: configIA.modeloPadrao,
        workspace_id: input.workspaceId,
        user_id: input.userId,
      })
    )

    if (resposta.toolCalls.length === 0) {
      reply = resposta.text
      break
    }

    mensagens.push({
      role: "assistant",
      content: resposta.text,
      tool_calls: resposta.toolCalls,
    })

    for (const call of resposta.toolCalls) {
      let args: Record<string, unknown> = {}
      try {
        const bruto = JSON.parse(call.function.arguments || "{}")
        if (bruto && typeof bruto === "object" && !Array.isArray(bruto)) {
          args = bruto as Record<string, unknown>
        }
      } catch {
        args = {}
      }
      const leadIdArg =
        typeof args.lead_id === "string" && args.lead_id.trim()
          ? args.lead_id.trim()
          : null
      const leadIdResolvido = leadIdArg || defaultLead?.id || null
      const argsComLead = leadIdResolvido
        ? { ...args, lead_id: leadIdResolvido }
        : args

      // Envio de WhatsApp exige consultar_conversas_lead antes de propor.
      if (
        call.function.name === "enviar_mensagem_whatsapp" &&
        leadIdResolvido &&
        !leadsConsultados.has(leadIdResolvido)
      ) {
        const consulta = await executarFerramentaOperador({
          supabase,
          workspaceId: input.workspaceId,
          operatorUserId: input.userId,
          defaultLeadId: defaultLead?.id ?? null,
          nome: "consultar_conversas_lead",
          argumentos: { lead_id: leadIdResolvido, limite_mensagens: 20 },
          eventKey: null,
        })
        if (consulta.ok) leadsConsultados.add(leadIdResolvido)
        toolsExecuted.push({
          name: "consultar_conversas_lead",
          ok: consulta.ok,
          erro: consulta.erro,
        })
        console.info(
          "[operator_pre_send_consulta]",
          JSON.stringify({
            workspace_id: input.workspaceId,
            user_id: input.userId,
            lead_id: leadIdResolvido,
            ok: consulta.ok,
            motivo: "consulta_obrigatoria_antes_de_propor_whatsapp",
          })
        )
        mensagens.push({
          role: "tool",
          tool_call_id: call.id,
          name: call.function.name,
          content: JSON.stringify({
            ok: false,
            consulta_obrigatoria: true,
            consulta_realizada: true,
            conversa: consulta.resultado ?? null,
            erro: consulta.erro ?? null,
            instrucao:
              "Você DEVE analisar o histórico, a etapa, a qualificação e a temperatura do lead antes de propor a mensagem. Se o texto fizer sentido para a temperatura atual, chame enviar_mensagem_whatsapp novamente com o texto ajustado; se não fizer sentido (ex.: lead ainda avaliando demonstração, não cobrar assinatura), não proponha o envio. Nada foi enviado nem criado como pendência.",
          }).slice(0, 12000),
        })
        continue
      }

      if (ferramentaRequerConfirmacao(call.function.name)) {
        if (!leadIdResolvido) {
          const erro =
            "Informe o lead (lead_id) ou abra um lead como contexto; use buscar_leads para localizar."
          mensagens.push({
            role: "tool",
            tool_call_id: call.id,
            name: call.function.name,
            content: JSON.stringify({ ok: false, erro }),
          })
          continue
        }
        const { data: lead } = await supabase
          .from("leads")
          .select("id, name")
          .eq("id", leadIdResolvido)
          .eq("workspace_id", input.workspaceId)
          .maybeSingle()
        if (!lead) {
          const erro =
            "Lead não encontrado no workspace. Use buscar_leads e tente novamente."
          mensagens.push({
            role: "tool",
            tool_call_id: call.id,
            name: call.function.name,
            content: JSON.stringify({ ok: false, erro }),
          })
          continue
        }

        let argsParaArmazenar: Record<string, unknown> = argsComLead
        if (call.function.name === "enviar_mensagem_whatsapp") {
          const snapshot = await obterSnapshotConversaWhatsapp({
            supabase,
            workspaceId: input.workspaceId,
            leadId: leadIdResolvido,
          })
          if (!snapshot) {
            mensagens.push({
              role: "tool",
              tool_call_id: call.id,
              name: call.function.name,
              content: JSON.stringify({
                ok: false,
                erro:
                  "Nenhuma conversa de WhatsApp encontrada para este lead; não é possível propor envio.",
              }),
            })
            continue
          }
          argsParaArmazenar = {
            ...argsComLead,
            _snapshot_conversa: snapshot,
          }
        }

        const resumo = resumirAcaoPendente(
          call.function.name,
          argsComLead,
          lead.name
        )
        let pendingId: string | null = null
        const chave = `${call.function.name}:${JSON.stringify(argsComLead)}`
        if (!chavesPendentes.has(chave)) {
          chavesPendentes.add(chave)
          const { data: criada, error: erroPendente } = await supabase
            .from("agent_operator_pending_actions")
            .insert({
              workspace_id: input.workspaceId,
              user_id: input.userId,
              lead_id: leadIdResolvido,
              tool_name: call.function.name,
              arguments: argsParaArmazenar as Json,
              summary: resumo,
            })
            .select(
              "id, workspace_id, user_id, lead_id, tool_name, arguments, summary, status, expires_at, resolved_at, created_at"
            )
            .single()
          if (erroPendente) {
            console.error(
              "[operator-chat] falha ao criar pendência:",
              erroPendente.message
            )
          } else if (criada) {
            pendentesCriadas.push(criada as PendingRow)
            pendingId = criada.id
          }
          await gravarAuditoriaAgente(supabase, {
            workspaceId: input.workspaceId,
            leadId: leadIdResolvido,
            actorType: "human",
            action: "operator_confirmation_requested",
            reason: resumo,
            payload: {
              operator_user_id: input.userId,
              channel: "operator",
              tool: call.function.name,
              arguments: argsParaArmazenar,
              pending_action_id: pendingId,
            } as Json,
          })
        }
        mensagens.push({
          role: "tool",
          tool_call_id: call.id,
          name: call.function.name,
          content: JSON.stringify({
            ok: false,
            pendente_confirmacao: true,
            resumo,
            instrucao:
              "Nada foi executado ainda. Peça ao operador confirmação explícita (ex.: responder 'confirmo') ou cancelar.",
          }).slice(0, 2000),
        })
        continue
      }

      const exec = await executarFerramentaOperador({
        supabase,
        workspaceId: input.workspaceId,
        operatorUserId: input.userId,
        defaultLeadId: defaultLead?.id ?? null,
        nome: call.function.name,
        argumentos: args,
        eventKey: `operator:${ultimaMensagemUsuarioId || Date.now()}:${call.id}`,
      })
      console.info(
        "[operator_tool]",
        JSON.stringify({
          tool: call.function.name,
          ok: exec.ok,
          erro: exec.erro ?? null,
          workspace_id: input.workspaceId,
          user_id: input.userId,
        })
      )
      if (
        call.function.name === "consultar_conversas_lead" &&
        exec.ok &&
        leadIdResolvido
      ) {
        leadsConsultados.add(leadIdResolvido)
      }
      toolsExecuted.push({
        name: call.function.name,
        ok: exec.ok,
        erro: exec.erro,
      })
      mensagens.push({
        role: "tool",
        tool_call_id: call.id,
        name: call.function.name,
        content: JSON.stringify({
          ok: exec.ok,
          resultado: exec.resultado ?? null,
          erro: exec.erro ?? null,
        }).slice(0, 6000),
      })
    }
  }

  if (!reply) {
    if (pendentesCriadas.length > 0) {
      reply = `Preciso da sua confirmação antes de executar:\n${pendentesCriadas
        .map((item) => `• ${item.summary || item.tool_name}`)
        .join("\n")}\n\nResponda "confirmo" para executar ou "cancelar".`
    } else {
      try {
        const final = await chamarLlmComFerramentas({
          apiKey: configIA.apiKey,
          baseUrl: configIA.baseUrl,
          model: configIA.modeloPadrao,
          temperature: 0.2,
          messages: mensagens,
          tools: [],
        })
        tokensTotal += final.tokensTotal
        custoUsd += final.costUsd
        reply = final.text
      } catch (erro) {
        console.error("[operator-chat] síntese final:", erro)
      }
      if (!reply) reply = "Não consegui concluir essa solicitação."
    }
  }

  if (tokensTotal > 0 || custoUsd > 0) {
    await supabase.from("usage_records").insert({
      workspace_id: input.workspaceId,
      provedor: configIA.provider,
      recurso: "operador_chat_ia",
      quantidade: tokensTotal,
      unidade: "tokens",
      custo_usd: custoUsd,
      referencia_id: null,
    })
  }

  const pendingActions = pendentesCriadas.map((item) => ({
    id: item.id,
    tool: item.tool_name,
    summary: item.summary,
  }))
  await salvarMensagemOperador(supabase, {
    workspaceId: input.workspaceId,
    userId: input.userId,
    role: "assistant",
    content: reply,
    metadata: {
      tools_executed: toolsExecuted,
      pending_actions: pendingActions,
      model: configIA.modeloPadrao,
      tokens_total: tokensTotal,
    },
  })

  return {
    reply,
    toolsExecuted,
    pendingActions,
  }
}
