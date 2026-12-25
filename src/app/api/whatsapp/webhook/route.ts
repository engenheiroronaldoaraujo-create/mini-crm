import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { enviarTextoWhatsApp } from "@/lib/whatsapp/evolution"
import { gerarRespostaIA, resumirConversaIA } from "@/lib/whatsapp/ia"
import {
  extrairInstancia,
  extrairMensagem,
  extrairStatusMensagem,
  type MensagemRecebida,
} from "@/lib/whatsapp/webhook"
import { formatPhone } from "@/lib/utils"
import { contatoEstaSuprimido } from "@/lib/server/optout"
import {
  dentroDoHorario,
  obterConfiguracaoWorkspace,
  verificarLimiteIA,
  verificarLimiteMensagens,
} from "@/lib/server/quota"
import {
  obterConfiguracaoPlataformaIA,
  verificarLimiteGlobalIA,
} from "@/lib/server/platform"
import {
  registrarConversaIA,
  verificarFranquiaConversasIA,
} from "@/lib/server/plans"
import type { Database, Json } from "@/lib/supabase/database.types"

const INSTANCIA_PADRAO =
  process.env.FLUANA_EVOLUTION_INSTANCE || process.env.EVOLUTION_INSTANCE || "uana"
const INSTANCIA_LEGADA =
  process.env.FLUANA_EVOLUTION_INSTANCE || process.env.EVOLUTION_INSTANCE || ""
const WORKSPACE_LEGADO =
  process.env.FLUANA_WORKSPACE_ID || process.env.UANA_WORKSPACE_ID || ""

function segredoValido(request: Request): boolean {
  const segredo = process.env.WHATSAPP_WEBHOOK_SECRET
  if (!segredo) return false

  const cabecalho = request.headers.get("x-webhook-secret")
  const apikey = request.headers.get("apikey")
  const consulta =
    new URL(request.url).searchParams.get("secret") ||
    new URL(request.url).searchParams.get("token")

  return (
    cabecalho === segredo ||
    consulta === segredo ||
    (Boolean(process.env.EVOLUTION_API_KEY) &&
      apikey === process.env.EVOLUTION_API_KEY)
  )
}

function notaAnuncio(msg: MensagemRecebida): string {
  const partes: string[] = ["Origem: clique em anúncio"]
  if (msg.anuncio?.titulo) partes.push(`título: ${msg.anuncio.titulo}`)
  if (msg.anuncio?.descricao) partes.push(`descrição: ${msg.anuncio.descricao}`)
  if (msg.anuncio?.id) partes.push(`id: ${msg.anuncio.id}`)
  if (msg.anuncio?.url) partes.push(`url: ${msg.anuncio.url}`)
  return partes.join(" · ")
}

function atribuicaoAnuncio(
  msg: MensagemRecebida
): Database["public"]["Tables"]["leads"]["Insert"] extends infer T
  ? Partial<T>
  : never {
  if (!msg.anuncio) return {}
  return {
    source: "Meta Ads",
    ad_source: "meta_ads",
    ad_id: msg.anuncio.id,
    ad_title: msg.anuncio.titulo,
    ad_description: msg.anuncio.descricao,
    click_id: msg.anuncio.clickId,
    ad_name: msg.anuncio.titulo,
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, servico: "whatsapp-webhook" })
}

export async function POST(request: Request) {
  if (!process.env.WHATSAPP_WEBHOOK_SECRET) {
    return NextResponse.json(
      { erro: "Webhook não configurado com segredo de autenticação." },
      { status: 503 }
    )
  }
  if (!segredoValido(request)) {
    return NextResponse.json({ erro: "Segredo inválido." }, { status: 401 })
  }

  const supabase = createAdminClient()
  if (!supabase) {
    return NextResponse.json(
      { erro: "Servidor sem credenciais de serviço (SUPABASE_SERVICE_KEY)." },
      { status: 503 }
    )
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const statusUpdate = extrairStatusMensagem(payload)
  if (statusUpdate) {
    const instanciaStatus = extrairInstancia(payload) || INSTANCIA_PADRAO
    if (!instanciaStatus) {
      return NextResponse.json({ erro: "Instância obrigatória." }, { status: 400 })
    }
    const { data: conexaoStatus } = await supabase
      .from("whatsapp_instances")
      .select("workspace_id, ativo")
      .eq("instancia", instanciaStatus)
      .maybeSingle()
    let workspaceStatus: string | null =
      conexaoStatus?.ativo ? conexaoStatus.workspace_id : null
    if (
      !workspaceStatus &&
      !conexaoStatus &&
      INSTANCIA_LEGADA === instanciaStatus &&
      WORKSPACE_LEGADO
    ) {
      workspaceStatus = WORKSPACE_LEGADO
    }
    if (!workspaceStatus) {
      return NextResponse.json({ erro: "Instância não autorizada." }, { status: 403 })
    }
    const { data: mensagemAtual } = await supabase
      .from("conversation_messages")
      .select("delivery_status")
      .eq("workspace_id", workspaceStatus)
      .eq("message_id", statusUpdate.messageId)
      .maybeSingle()

    const ordem: Record<string, number> = {
      pending: 0,
      sent: 1,
      delivered: 2,
      read: 3,
    }
    const statusAtual = mensagemAtual?.delivery_status ?? "pending"
    let deveAtualizar = true
    if (statusAtual === "failed") {
      deveAtualizar = statusUpdate.status !== "pending"
    } else if (statusUpdate.status === "failed") {
      deveAtualizar = statusAtual === "pending" || statusAtual === "sent"
    } else {
      deveAtualizar =
        statusAtual === "pending" ||
        (ordem[statusUpdate.status] ?? -1) >= (ordem[statusAtual] ?? -1)
      if (statusAtual === "read") deveAtualizar = false
    }

    if (mensagemAtual && deveAtualizar) {
      const { error: erroStatus } = await supabase
        .from("conversation_messages")
        .update({
          delivery_status: statusUpdate.status,
          delivery_error: statusUpdate.erro,
          updated_at: new Date().toISOString(),
        })
        .eq("workspace_id", workspaceStatus)
        .eq("message_id", statusUpdate.messageId)
      if (erroStatus) {
        console.error("[whatsapp-webhook] status de entrega:", erroStatus.message)
        return NextResponse.json({ erro: "Falha ao atualizar entrega." }, { status: 500 })
      }
    }
    return NextResponse.json({ ok: true, status: statusUpdate.status })
  }

  const msg = extrairMensagem(payload)
  if (!msg) {
    return NextResponse.json({ ok: true, ignorada: true, motivo: "payload" })
  }
  if (msg.ehGrupo) {
    return NextResponse.json({ ok: true, ignorada: true, motivo: "grupo" })
  }
  if (msg.propria) {
    // Mensagens enviadas pelo CRM já são gravadas pelas rotas send/outreach.
    return NextResponse.json({ ok: true, ignorada: true, motivo: "propria" })
  }

  const instancia = extrairInstancia(payload) || INSTANCIA_PADRAO
  if (!instancia) {
    return NextResponse.json(
      { erro: "Instância obrigatória para resolver o workspace." },
      { status: 400 }
    )
  }

  // 1) Resolve o tenant exclusivamente pelo mapeamento da instância.
  const { data: conexao } = await supabase
    .from("whatsapp_instances")
    .select("workspace_id, ativo")
    .eq("instancia", instancia)
    .maybeSingle()

  let workspaceId: string | null =
    conexao?.ativo ? conexao.workspace_id : null

  // Compatibilidade com a instalação única existente. Não permite fallback
  // para mensagens de outra instância.
  if (
    !workspaceId &&
    !conexao &&
    INSTANCIA_LEGADA === instancia &&
    WORKSPACE_LEGADO
  ) {
    workspaceId = WORKSPACE_LEGADO
  }

  if (!workspaceId) {
    return NextResponse.json(
      { erro: "Instância não autorizada ou inativa para este workspace." },
      { status: 403 }
    )
  }

  let conversaId: string | null = null
  let leadId: string | null = null
  let conversaExistente:
    | { id: string; workspace_id: string; lead_id: string | null }
    | null = null

  const { data: encontradaExata } = await supabase
    .from("conversations")
    .select("id, workspace_id, lead_id")
    .eq("workspace_id", workspaceId)
    .eq("canal", "whatsapp")
    .eq("contato", msg.contato)
    .eq("instancia", instancia)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  let encontrada = encontradaExata
  if (!encontrada && msg.contato.length >= 10) {
    const { data: porSufixo } = await supabase
      .from("conversations")
      .select("id, workspace_id, lead_id")
      .eq("workspace_id", workspaceId)
      .eq("canal", "whatsapp")
      .eq("instancia", instancia)
      .ilike("contato", `%${msg.contato.slice(-10)}`)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    encontrada = porSufixo ?? null
  }

  if (encontrada) {
    conversaExistente = encontrada
    conversaId = encontrada.id
    leadId = encontrada.lead_id
  }

  // 2) O telefone só pode encontrar leads dentro do workspace resolvido.
  let leadPorTelefone: {
    id: string
    workspace_id: string | null
    observacao: string | null
  } | null = null
  // A conversa existente é autoritativa: o telefone só procura um lead novo
  // quando ainda não há vínculo, evitando trocar o lead de uma conversa ativa.
  if (!leadPorTelefone && !leadId && !msg.ehLid) {
    const ultimosDigitos = msg.contato.slice(-10)
    if (ultimosDigitos.length >= 10) {
      const { data: candidatos } = await supabase
        .from("leads")
        .select("id, workspace_id, observacao")
        .eq("workspace_id", workspaceId)
        .eq("phone_last10", ultimosDigitos)
        .order("created_at", { ascending: true })
        .limit(1)
      leadPorTelefone = candidatos?.[0] ?? null
      if (leadPorTelefone) leadId = leadPorTelefone.id
    }
  }

  if (leadId && msg.anuncio && !leadPorTelefone) {
    const { data: leadAtual } = await supabase
      .from("leads")
      .select("id, workspace_id, observacao")
      .eq("id", leadId)
      .eq("workspace_id", workspaceId)
      .maybeSingle()
    leadPorTelefone = leadAtual ?? null
  }

  // 3) Lead: cria mínimo quando é contato novo (ex.: clique em anúncio).
  if (!leadId && !msg.ehLid) {
    const { data: workspace } = await supabase
      .from("workspaces")
      .select("owner_id")
      .eq("id", workspaceId)
      .maybeSingle()

    if (workspace) {
      const { data: criado, error: erroLead } = await supabase
        .from("leads")
        .insert({
          user_id: workspace.owner_id,
          workspace_id: workspaceId,
          name: msg.pushName?.trim() || `WhatsApp ${formatPhone(msg.contato)}`,
          email: `${msg.contato}@whatsapp.local`,
          phone: formatPhone(msg.contato),
          company: "",
          role: "",
          source: msg.anuncio ? "Meta Ads" : "WhatsApp",
          status: "new",
          observacao: msg.anuncio
            ? notaAnuncio(msg)
            : "Origem: primeira mensagem pelo WhatsApp.",
          ...atribuicaoAnuncio(msg),
        })
        .select("id")
        .single()
      if (!erroLead && criado) {
        leadId = criado.id
        leadPorTelefone = {
          id: criado.id,
          workspace_id: workspaceId,
          observacao: null,
        }
      } else if (erroLead) {
        console.error("[whatsapp-webhook] falha ao criar lead:", erroLead.message)
      }
    }
  } else if (leadId && msg.anuncio) {
    const nota = notaAnuncio(msg)
    const jaRegistrado = leadPorTelefone?.observacao?.includes(
      msg.anuncio.id ?? nota
    )
    if (!jaRegistrado) {
      const { error: erroAtualizacao } = await supabase
        .from("leads")
        .update({
          observacao: leadPorTelefone?.observacao
            ? `${leadPorTelefone.observacao}\n${nota}`
            : nota,
          ...atribuicaoAnuncio(msg),
        })
        .eq("id", leadId)
        .eq("workspace_id", workspaceId)
      if (erroAtualizacao) {
        console.error(
          "[whatsapp-webhook] falha ao registrar anúncio no lead:",
          erroAtualizacao.message
        )
      }
    }
  }

  // 4) Conversa: cria se não existir, vinculando o lead encontrado/criado.
  if (!conversaId) {
    const { data: criada, error: erroConversa } = await supabase
      .from("conversations")
      .insert({
        workspace_id: workspaceId,
        lead_id: leadId,
        canal: "whatsapp",
        contato: msg.contato,
        instancia,
        status: "aberta",
        responsavel: "ai",
      })
      .select("id")
      .single()
    if (erroConversa) {
      const { data: existente } = await supabase
        .from("conversations")
        .select("id")
        .eq("workspace_id", workspaceId)
        .eq("canal", "whatsapp")
        .eq("contato", msg.contato)
        .eq("instancia", instancia)
        .maybeSingle()
      if (!existente) {
        console.error("[whatsapp-webhook] falha na conversa:", erroConversa.message)
        return NextResponse.json({ erro: "Falha ao registrar a conversa." }, { status: 500 })
      }
      conversaId = existente.id
    } else {
      conversaId = criada.id
    }
  } else if (leadId && !conversaExistente?.lead_id) {
    await supabase
      .from("conversations")
      .update({ lead_id: leadId })
      .eq("id", conversaId)
      .eq("workspace_id", workspaceId)
  }

  // 5) Mensagem de entrada, com dedupe por message_id.
  const { data: duplicada } = await supabase
    .from("conversation_messages")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("message_id", msg.messageId)
    .maybeSingle()
  if (duplicada) {
    return NextResponse.json({ ok: true, duplicada: true })
  }

  const { error: erroMensagem } = await supabase
    .from("conversation_messages")
    .insert({
      workspace_id: workspaceId,
      conversation_id: conversaId,
      message_id: msg.messageId,
      direcao: "entrada",
      tipo: msg.tipo,
      conteudo: msg.texto,
      delivery_status: "delivered",
    })
  if (erroMensagem) {
    console.error("[whatsapp-webhook] falha na mensagem:", erroMensagem.message)
    return NextResponse.json({ erro: "Falha ao registrar a mensagem." }, { status: 500 })
  }

  // 6) Resposta da IA (triggers de handoff/opt-out já rodaram na inserção).
  let iaRespondida = false
  if (msg.tipo === "texto" && msg.texto?.trim()) {
    try {
      iaRespondida = await responderComIA({
        workspaceId,
        conversaId,
        contato: msg.contato,
        instancia,
        leadId,
        nomeContato: msg.pushName,
      })
    } catch (erro) {
      console.error("[whatsapp-webhook] IA:", erro)
    }
  }

  return NextResponse.json({
    ok: true,
    conversaId,
    leadId,
    anuncio: Boolean(msg.anuncio),
    iaRespondida,
  })
}

async function responderComIA(params: {
  workspaceId: string
  conversaId: string
  contato: string
  instancia: string
  leadId: string | null
  nomeContato: string | null
}): Promise<boolean> {
  const supabase = createAdminClient()
  if (!supabase) return false
  const configIA = await obterConfiguracaoPlataformaIA(supabase)
  if (!configIA.apiKey) return false

  if (
    await contatoEstaSuprimido(
      supabase,
      params.workspaceId,
      "whatsapp",
      params.contato
    )
  ) {
    return false
  }

  const { data: conversa } = await supabase
    .from("conversations")
    .select("status, responsavel")
    .eq("id", params.conversaId)
    .eq("workspace_id", params.workspaceId)
    .maybeSingle()
  if (!conversa || conversa.responsavel !== "ai" || conversa.status !== "aberta") {
    return false
  }

  const { data: agentes } = await supabase
    .from("ai_agents")
    .select("*")
    .eq("workspace_id", params.workspaceId)
    .eq("tipo", "sdr_whatsapp")
    .eq("ativo", true)
    .order("created_at", { ascending: false })
    .limit(1)
  const agente = agentes?.[0]
  if (!agente || !agente.canais.includes("whatsapp")) return false

  const config = await obterConfiguracaoWorkspace(supabase, params.workspaceId)
  if (
    !dentroDoHorario(
      agente.horario_inicio,
      agente.horario_fim,
      config.timezone
    )
  ) {
    return false
  }

  const limiteGlobal = await verificarLimiteGlobalIA(
    supabase,
    configIA.limiteGlobalUsd
  )
  if (!limiteGlobal.permitido) {
    console.warn("[whatsapp-webhook] IA global pausada:", limiteGlobal.motivo)
    return false
  }

  const [limiteIA, limiteMensagens] = await Promise.all([
    verificarLimiteIA(supabase, params.workspaceId),
    verificarLimiteMensagens(supabase, params.workspaceId),
  ])
  if (!limiteIA.permitido || !limiteMensagens.permitido) {
    console.warn(
      "[whatsapp-webhook] atendimento automático pausado:",
      limiteIA.motivo || limiteMensagens.motivo
    )
    return false
  }

  const franquia = await verificarFranquiaConversasIA(
    supabase,
    params.workspaceId
  )
  if (!franquia.permitido) {
    await supabase
      .from("conversations")
      .update({ status: "pendente" })
      .eq("id", params.conversaId)
      .eq("workspace_id", params.workspaceId)
    await supabase.from("conversation_assignments").insert({
      workspace_id: params.workspaceId,
      conversation_id: params.conversaId,
      de: "ai",
      para: "humano",
      motivo: "aguardando humano — franquia de IA atingida",
    })
    await supabase.from("audit_log").insert({
      workspace_id: params.workspaceId,
      acao: "franquia_ia_atingida",
      entidade: "assinatura",
      entidade_id: params.workspaceId,
      detalhe: { usado: franquia.usado, limite: franquia.limite },
    })
    await supabase.from("platform_audit_log").insert({
      acao: "franquia_ia_atingida",
      detalhe: {
        workspace_id: params.workspaceId,
        usado: franquia.usado,
        limite: franquia.limite,
      },
    })
    return false
  }
  if (franquia.alerta80) {
    const chave = `franquia80-${params.workspaceId}`
    const { data: jaAlertou } = await supabase
      .from("automation_executions")
      .select("id")
      .eq("workspace_id", params.workspaceId)
      .eq("chave_idempotencia", chave)
      .maybeSingle()
    if (!jaAlertou) {
      await supabase.from("automation_executions").insert({
        workspace_id: params.workspaceId,
        workflow: "franquia_ia_alerta",
        chave_idempotencia: chave,
        status: "ok",
      })
      await supabase.from("platform_audit_log").insert({
        acao: "franquia_ia_alerta_80",
        detalhe: {
          workspace_id: params.workspaceId,
          usado: franquia.usado,
          limite: franquia.limite,
        },
      })
    }
  }

  const { data: conhecimento } = await supabase
    .from("ai_agent_knowledge")
    .select("titulo, conteudo")
    .eq("workspace_id", params.workspaceId)
    .eq("agent_id", agente.id)
    .order("created_at", { ascending: true })
    .limit(20)
  const baseConhecimento = (conhecimento ?? [])
    .map((item) => `${item.titulo}\n${item.conteudo}`)
    .join("\n\n")
    .slice(0, 6000)

  const { data: historicoDesc } = await supabase
    .from("conversation_messages")
    .select("direcao, conteudo")
    .eq("workspace_id", params.workspaceId)
    .eq("conversation_id", params.conversaId)
    .order("created_at", { ascending: false })
    .limit(20)
  const historico = [...(historicoDesc ?? [])].reverse()

  // Modelos de texto são definidos exclusivamente pelo proprietário da
  // plataforma. O agente do workspace controla apenas comportamento.
  const modeloAgente = configIA.modeloPadrao

  const resposta = await gerarRespostaIA({
    modelo: modeloAgente,
    temperatura: agente.temperatura,
    systemPrompt: agente.system_prompt,
    conhecimento: baseConhecimento || null,
    historico,
    nomeContato: params.nomeContato,
    apiKey: configIA.apiKey,
    baseUrl: configIA.baseUrl,
  })

  const messageId = await enviarTextoWhatsApp(
    params.instancia,
    params.contato,
    resposta.texto
  )

  const { error: erroMsg } = await supabase.from("conversation_messages").insert({
    workspace_id: params.workspaceId,
    conversation_id: params.conversaId,
    message_id: messageId,
    direcao: "saida",
    tipo: "texto",
    conteudo: resposta.texto,
    delivery_status: "sent",
  })
  if (erroMsg) {
    console.error(
      "[whatsapp-webhook] resposta enviada, mas não registrada:",
      erroMsg.message
    )
  }

  await registrarConversaIA(supabase, {
    workspaceId: params.workspaceId,
    conversationId: params.conversaId,
    contato: params.contato,
  })

  await supabase.from("usage_records").insert({
    workspace_id: params.workspaceId,
    provedor: "openrouter",
    recurso: "whatsapp_resposta_ia",
    quantidade: resposta.tokensTotal,
    unidade: "tokens",
    custo_usd: resposta.custoUsd,
    referencia_id: params.conversaId,
  })

  if (params.leadId) {
    await supabase
      .from("leads")
      .update({ ai_contacted_at: new Date().toISOString() })
      .eq("id", params.leadId)
      .eq("workspace_id", params.workspaceId)
      .is("ai_contacted_at", null)

    await atualizarResumoConversa({
      workspaceId: params.workspaceId,
      conversaId: params.conversaId,
      leadId: params.leadId,
      modelo: configIA.modeloRapido,
      nomeContato: params.nomeContato,
      apiKey: configIA.apiKey,
      baseUrl: configIA.baseUrl,
    })
  }

  return true
}

async function atualizarResumoConversa(params: {
  workspaceId: string
  conversaId: string
  leadId: string
  modelo: string
  nomeContato: string | null
  apiKey: string
  baseUrl: string
}) {
  const supabase = createAdminClient()
  if (!supabase) return

  const { count } = await supabase
    .from("conversation_messages")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", params.workspaceId)
    .eq("conversation_id", params.conversaId)
  const total = count ?? 0
  if (total < 4 || (total !== 4 && total % 6 !== 0)) return

  try {
    const { data: linhasDesc } = await supabase
      .from("conversation_messages")
      .select("direcao, conteudo")
      .eq("workspace_id", params.workspaceId)
      .eq("conversation_id", params.conversaId)
      .order("created_at", { ascending: false })
      .limit(40)
    const linhas = [...(linhasDesc ?? [])].reverse()

    const resumo = await resumirConversaIA({
      modelo: params.modelo,
      historico: linhas,
      nomeContato: params.nomeContato,
      apiKey: params.apiKey,
      baseUrl: params.baseUrl,
    })

    const { data: lead } = await supabase
      .from("leads")
      .select("ai_data")
      .eq("id", params.leadId)
      .eq("workspace_id", params.workspaceId)
      .maybeSingle()
    const dadosAnteriores =
      lead?.ai_data && typeof lead.ai_data === "object" && !Array.isArray(lead.ai_data)
        ? (lead.ai_data as Record<string, unknown>)
        : {}

    await supabase
      .from("leads")
      .update({
        ai_summary: resumo.resumo,
        ai_next_action: resumo.proximaAcao,
        ai_data: { ...dadosAnteriores, ...resumo.dados } as Json,
      })
      .eq("id", params.leadId)
      .eq("workspace_id", params.workspaceId)

    await supabase.from("usage_records").insert({
      workspace_id: params.workspaceId,
      provedor: "openrouter",
      recurso: "resumo_conversa_ia",
      quantidade: resumo.tokensTotal,
      unidade: "tokens",
      custo_usd: resumo.custoUsd,
      referencia_id: params.leadId,
    })
  } catch (erro) {
    console.error("[whatsapp-webhook] resumo da conversa:", erro)
  }
}
