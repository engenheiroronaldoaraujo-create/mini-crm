import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { enviarTextoWhatsApp } from "@/lib/whatsapp/evolution"
import { gerarRespostaIA } from "@/lib/whatsapp/ia"
import {
  extrairInstancia,
  extrairMensagem,
  type MensagemRecebida,
} from "@/lib/whatsapp/webhook"
import { formatPhone } from "@/lib/utils"

const INSTANCIA_PADRAO = process.env.EVOLUTION_INSTANCE || "uana"

function segredoValido(request: Request): boolean {
  const segredo = process.env.WHATSAPP_WEBHOOK_SECRET
  if (!segredo) return true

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
  return partes.join(" · ")
}

export async function GET() {
  return NextResponse.json({ ok: true, servico: "whatsapp-webhook" })
}

export async function POST(request: Request) {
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

  // 1) Workspace: conversa existente > lead pelo telefone > env (implantação única)
  let workspaceId: string | null = null
  let conversaId: string | null = null
  let leadId: string | null = null

  const { data: conversaExistente } = await supabase
    .from("conversations")
    .select("id, workspace_id, lead_id")
    .eq("canal", "whatsapp")
    .eq("contato", msg.contato)
    .eq("instancia", instancia)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (conversaExistente) {
    workspaceId = conversaExistente.workspace_id
    conversaId = conversaExistente.id
    leadId = conversaExistente.lead_id
  }

  let leadPorTelefone: {
    id: string
    workspace_id: string | null
    observacao: string | null
  } | null = null
  if (!msg.ehLid) {
    const ultimosDigitos = msg.contato.slice(-9)
    const { data: candidatos } = await supabase
      .from("leads")
      .select("id, workspace_id, observacao")
      .ilike("phone", `%${ultimosDigitos}%`)
      .limit(5)
    leadPorTelefone =
      (candidatos ?? []).find(
        (lead) => !workspaceId || lead.workspace_id === workspaceId
      ) ?? candidatos?.[0] ?? null
    if (leadPorTelefone) {
      leadId = leadPorTelefone.id
      workspaceId =
        workspaceId ??
        leadPorTelefone.workspace_id ??
        process.env.UANA_WORKSPACE_ID ??
        null
    }
  }

  workspaceId = workspaceId ?? process.env.UANA_WORKSPACE_ID ?? null
  if (!workspaceId) {
    console.error(
      "[whatsapp-webhook] workspace não resolvido para",
      msg.contato,
      instancia
    )
    return NextResponse.json(
      { erro: "Workspace não resolvido para a instância." },
      { status: 503 }
    )
  }

  // 2) Lead: cria mínimo quando é contato novo (ex.: clique em anúncio)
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
        })
        .select("id")
        .single()
      if (!erroLead && criado) {
        leadId = criado.id
        leadPorTelefone = { id: criado.id, workspace_id: workspaceId, observacao: null }
      } else if (erroLead) {
        console.error("[whatsapp-webhook] falha ao criar lead:", erroLead.message)
      }
    }
  } else if (leadId && msg.anuncio && leadPorTelefone) {
    const nota = notaAnuncio(msg)
    if (!leadPorTelefone.observacao?.includes(msg.anuncio.id ?? nota)) {
      await supabase
        .from("leads")
        .update({
          observacao: leadPorTelefone.observacao
            ? `${leadPorTelefone.observacao}\n${nota}`
            : nota,
          source: "Meta Ads",
        })
        .eq("id", leadId)
    }
  }

  // 3) Conversa: cria se não existir, vinculando o lead encontrado/criado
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
      // Corrida: outra requisição criou a conversa (unique por contato+instância)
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
  }

  // 4) Mensagem de entrada, com dedupe por message_id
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
    })
  if (erroMensagem) {
    console.error("[whatsapp-webhook] falha na mensagem:", erroMensagem.message)
    return NextResponse.json({ erro: "Falha ao registrar a mensagem." }, { status: 500 })
  }

  // 5) Resposta da IA (só quando a conversa está com o agente e aberta;
  //    os triggers de handoff/opt-out já rodaram na inserção acima)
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
  if (!supabase || !process.env.OPENROUTER_API_KEY) return false

  const { data: conversa } = await supabase
    .from("conversations")
    .select("status, responsavel")
    .eq("id", params.conversaId)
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

  const { data: conhecimento } = await supabase
    .from("ai_agent_knowledge")
    .select("titulo, conteudo")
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
    .eq("conversation_id", params.conversaId)
    .order("created_at", { ascending: false })
    .limit(20)
  const historico = [...(historicoDesc ?? [])].reverse()

  const resposta = await gerarRespostaIA({
    modelo: agente.modelo,
    temperatura: agente.temperatura,
    systemPrompt: agente.system_prompt,
    conhecimento: baseConhecimento || null,
    historico,
    nomeContato: params.nomeContato,
  })

  const messageId = await enviarTextoWhatsApp(
    params.instancia,
    params.contato,
    resposta.texto
  )

  await supabase.from("conversation_messages").insert({
    workspace_id: params.workspaceId,
    conversation_id: params.conversaId,
    message_id: messageId,
    direcao: "saida",
    tipo: "texto",
    conteudo: resposta.texto,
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
      .is("ai_contacted_at", null)
  }

  return true
}
