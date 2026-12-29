import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  baixarMidiaEvolution,
  enviarAudioWhatsApp,
} from "@/lib/whatsapp/evolution"
import {
  gerarAudioIA,
  gerarRespostaIA,
  resumirConversaIA,
  transcreverAudioIA,
} from "@/lib/whatsapp/ia"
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
import { obterPromptAuxiliar } from "@/lib/server/ai-prompts"
import {
  registrarConversaIA,
  verificarFranquiaConversasIA,
} from "@/lib/server/plans"
import type { Database, Json } from "@/lib/supabase/database.types"
import { salvarAudioWhatsApp } from "@/lib/server/audio-storage"
import { obterSegredoWebhookWhatsapp } from "@/lib/server/whatsapp"
import { agendarFollowUpPorResposta, obterConfigFollowUp } from "@/lib/server/followup"
import { orquestrarAgente } from "@/services/agent/orchestrator"
import { enviarTextoWhatsappRegistrado } from "@/services/agent/channels/whatsapp"

const INSTANCIA_PADRAO =
  process.env.FLUANA_EVOLUTION_INSTANCE || process.env.EVOLUTION_INSTANCE || "uana"
const INSTANCIA_LEGADA =
  process.env.FLUANA_EVOLUTION_INSTANCE || process.env.EVOLUTION_INSTANCE || ""
const WORKSPACE_LEGADO =
  process.env.FLUANA_WORKSPACE_ID || process.env.UANA_WORKSPACE_ID || ""

async function segredoValido(
  request: Request,
  segredo: string | null
): Promise<boolean> {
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
  const { segredo: segredoEsperado } = await obterSegredoWebhookWhatsapp()
  if (!segredoEsperado) {
    return NextResponse.json(
      { erro: "Webhook não configurado. Defina o segredo em /plataforma → Integrações." },
      { status: 503 }
    )
  }
  if (!(await segredoValido(request, segredoEsperado))) {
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
  // Para remetentes @lid usamos o telefone alternativo (PN) quando presente.
  const telefoneBusca = msg.ehLid
    ? msg.telefoneAlternativo
    : msg.contato
  if (!leadPorTelefone && !leadId && telefoneBusca) {
    const ultimosDigitos = telefoneBusca.replace(/\D/g, "").slice(-10)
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

  // @lid sem telefone alternativo: procura lead já criado para este LID.
  if (!leadPorTelefone && !leadId && msg.ehLid) {
    const { data: porLid } = await supabase
      .from("leads")
      .select("id, workspace_id, observacao")
      .eq("workspace_id", workspaceId)
      .eq("whatsapp_lid", msg.contato)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle()
    leadPorTelefone = porLid ?? null
    if (leadPorTelefone) leadId = leadPorTelefone.id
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

  // 3) Lead: cria mínimo quando é contato novo (inclusive @lid).
  if (!leadId) {
    const { data: workspace } = await supabase
      .from("workspaces")
      .select("owner_id")
      .eq("id", workspaceId)
      .maybeSingle()

    if (workspace) {
      const notaLid = msg.ehLid
        ? msg.telefoneAlternativo
          ? `Contato WhatsApp @lid (${msg.contato}) com telefone alternativo ${msg.telefoneAlternativo}.`
          : `Contato WhatsApp @lid sem telefone confirmado (LID: ${msg.contato}).`
        : ""
      const observacaoBase = msg.anuncio
        ? notaAnuncio(msg)
        : "Origem: primeira mensagem pelo WhatsApp."
      const observacao = [observacaoBase, notaLid].filter(Boolean).join("\n")

      const { data: criado, error: erroLead } = await supabase
        .from("leads")
        .insert({
          user_id: workspace.owner_id,
          workspace_id: workspaceId,
          name:
            msg.pushName?.trim() ||
            (msg.ehLid
              ? "Contato WhatsApp"
              : `WhatsApp ${formatPhone(msg.contato)}`),
          email: `${msg.contato}@whatsapp.local`,
          phone: msg.ehLid
            ? msg.telefoneAlternativo
              ? formatPhone(msg.telefoneAlternativo)
              : ""
            : formatPhone(msg.contato),
          whatsapp_lid: msg.ehLid ? msg.contato : null,
          contact_confirmed: false,
          company: "",
          role: "",
          source: msg.anuncio ? "Meta Ads" : "WhatsApp",
          status: "new",
          observacao,
          ...atribuicaoAnuncio(msg),
        })
        .select("id")
        .single()
      if (!erroLead && criado) {
        leadId = criado.id
        leadPorTelefone = {
          id: criado.id,
          workspace_id: workspaceId,
          observacao,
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

  const { data: mensagemInserida, error: erroMensagem } = await supabase
    .from("conversation_messages")
    .insert({
      workspace_id: workspaceId,
      conversation_id: conversaId,
      message_id: msg.messageId,
      direcao: "entrada",
      tipo: msg.tipo,
      conteudo: msg.texto,
      delivery_status: "delivered",
      audio_duration_s: msg.durationSeconds,
      transcription_status:
        msg.tipo === "audio" ? "transcrevendo" : "nao_aplicavel",
    })
    .select("id")
    .single()
  if (erroMensagem) {
    console.error("[whatsapp-webhook] falha na mensagem:", erroMensagem.message)
    return NextResponse.json({ erro: "Falha ao registrar a mensagem." }, { status: 500 })
  }

  // Resposta do contato reinicia o follow-up automático (ou agenda o próximo).
  const configFollowUp = await obterConfigFollowUp(supabase, workspaceId)
  await agendarFollowUpPorResposta(supabase, {
    workspaceId,
    conversaId,
    config: configFollowUp,
  })

  // 6) Áudio recebido: baixa, salva privado e transcreve antes da IA.
  let textoParaIA: string | null = msg.tipo === "texto" ? msg.texto : null
  let confiancaTranscricao: number | null = null
  if (msg.tipo === "audio") {
    const resultadoAudio = await processarAudioRecebido({
      workspaceId,
      conversaId,
      mensagemDbId: mensagemInserida?.id ?? null,
      instancia,
      contato: msg.contato,
      messageKey: msg.messageKey,
      messageId: msg.messageId,
      mimeType: msg.mimeType || "audio/ogg",
      duracaoSegundos: msg.durationSeconds,
    })
    if (!resultadoAudio) {
      return NextResponse.json({
        ok: true,
        conversaId,
        leadId,
        anuncio: Boolean(msg.anuncio),
        iaRespondida: false,
        audioFalhou: true,
      })
    }
    textoParaIA = resultadoAudio.texto
    confiancaTranscricao = resultadoAudio.confianca
    if (resultadoAudio.bloqueado) {
      return NextResponse.json({
        ok: true,
        conversaId,
        leadId,
        anuncio: Boolean(msg.anuncio),
        iaRespondida: false,
      })
    }
  }

  // 7) Resposta da IA (triggers de handoff/opt-out já rodaram na inserção).
  let iaRespondida = false
  if (textoParaIA?.trim()) {
    try {
      iaRespondida = await responderComIA({
        workspaceId,
        conversaId,
        contato: msg.contato,
        instancia,
        leadId,
        nomeContato: msg.pushName,
        messageId: msg.messageId,
        entradaAudio: msg.tipo === "audio",
        baixaConfianca:
          confiancaTranscricao !== null && confiancaTranscricao < 0.5,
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


async function processarAudioRecebido(params: {
  workspaceId: string
  conversaId: string
  mensagemDbId: string | null
  instancia: string
  contato: string
  messageKey: { remoteJid: string; id: string; fromMe: boolean } | null
  messageId: string
  mimeType: string
  duracaoSegundos: number | null
}): Promise<{ texto: string; confianca: number | null; bloqueado?: boolean } | null> {
  const supabase = createAdminClient()
  if (!supabase) return null
  const configIA = await obterConfiguracaoPlataformaIA(supabase)

  const falharParaHumano = async (motivo: string) => {
    if (params.mensagemDbId) {
      await supabase
        .from("conversation_messages")
        .update({ transcription_status: "falhou" })
        .eq("id", params.mensagemDbId)
        .eq("workspace_id", params.workspaceId)
    }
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
      motivo,
    })
    await supabase.from("audit_log").insert({
      workspace_id: params.workspaceId,
      acao: "audio_transcricao_falhou",
      entidade: "conversation_message",
      entidade_id: params.mensagemDbId,
      detalhe: { message_id: params.messageId },
    })
  }

  try {
    let midia: Awaited<ReturnType<typeof baixarMidiaEvolution>> | null = null
    let erroDownload: unknown = null
    for (let tentativa = 0; tentativa < 2 && !midia; tentativa++) {
      try {
        midia = await baixarMidiaEvolution(
          params.instancia,
          params.messageKey,
          params.messageId
        )
      } catch (erro) {
        erroDownload = erro
      }
    }
    if (!midia) throw erroDownload || new Error("download do audio falhou")

    const buffer = Buffer.from(midia.base64, "base64")
    const mimeEfetivo = midia.mimeType || params.mimeType
    let caminhoAudio: string | null = null
    try {
      caminhoAudio = await salvarAudioWhatsApp(supabase, {
        workspaceId: params.workspaceId,
        conversationId: params.conversaId,
        messageId: params.messageId,
        buffer,
        mimeType: mimeEfetivo,
      })
    } catch (erro) {
      console.error("[whatsapp-webhook] falha ao salvar audio:", erro)
    }

    let transcricao: Awaited<ReturnType<typeof transcreverAudioIA>> | null = null
    let erroTranscricao: unknown = null
    for (let tentativa = 0; tentativa < 2 && !transcricao; tentativa++) {
      try {
        transcricao = await transcreverAudioIA({
          audioBase64: midia.base64,
          mimeType: mimeEfetivo,
          duracaoSegundos: params.duracaoSegundos,
          provider: configIA.transcricaoProvider,
          modelo: configIA.transcricaoModelo,
          apiKey: configIA.apiKey,
          baseUrl: configIA.baseUrl,
          geminiApiKey: process.env.GEMINI_API_KEY,
          custoPorMinutoUsd: configIA.transcricaoCustoMinUsd,
        })
      } catch (erro) {
        erroTranscricao = erro
      }
    }
    if (!transcricao) throw erroTranscricao || new Error("transcricao falhou")

    await supabase.from("usage_records").insert({
      workspace_id: params.workspaceId,
      provedor: configIA.transcricaoProvider,
      recurso: "transcricao_audio",
      quantidade: transcricao.minutos,
      unidade: "minutos",
      custo_usd: transcricao.custoUsd,
      referencia_id: params.conversaId,
    })

    if (params.mensagemDbId) {
      await supabase
        .from("conversation_messages")
        .update({
          conteudo: transcricao.texto,
          transcricao: transcricao.texto,
          midia_url: caminhoAudio,
          audio_duration_s: params.duracaoSegundos,
          transcription_status: "pronta",
          transcription_confidence: transcricao.confianca,
        })
        .eq("id", params.mensagemDbId)
        .eq("workspace_id", params.workspaceId)
    }

    const textoLower = transcricao.texto.toLowerCase()
    if (/(^|[^a-z])(parar|sair|descadastrar|não quero receber|nao quero receber|não me ligue|nao me ligue)/.test(textoLower)) {
      await supabase.from("opt_outs").insert({
        workspace_id: params.workspaceId,
        canal: "whatsapp",
        contato: params.contato,
        motivo: "pedido em audio no WhatsApp",
      })
      await supabase
        .from("conversations")
        .update({ status: "encerrada" })
        .eq("id", params.conversaId)
        .eq("workspace_id", params.workspaceId)
      return { texto: transcricao.texto, confianca: transcricao.confianca, bloqueado: true }
    }
    if (/(falar com|atendente|humano|pessoa|vendedor|consultor|suporte)/.test(textoLower)) {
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
        motivo: "pedido de atendimento humano (audio)",
      })
      return { texto: transcricao.texto, confianca: transcricao.confianca, bloqueado: true }
    }

    return { texto: transcricao.texto, confianca: transcricao.confianca }
  } catch (erro) {
    console.error("[whatsapp-webhook] audio:", erro)
    await falharParaHumano("falha na transcricao do audio").catch(() => undefined)
    return null
  }
}

async function responderComIA(params: {
  workspaceId: string
  conversaId: string
  contato: string
  instancia: string
  leadId: string | null
  nomeContato: string | null
  messageId: string
  entradaAudio?: boolean
  baixaConfianca?: boolean
}): Promise<boolean> {
  const pularFluxo = (
    motivo: string,
    detalhes: Record<string, unknown> = {}
  ): boolean => {
    console.info(
      "[webhook_ai_skip]",
      JSON.stringify({
        motivo,
        workspace_id: params.workspaceId,
        conversation_id: params.conversaId,
        lead_id: params.leadId,
        message_id: params.messageId,
        ...detalhes,
      })
    )
    return false
  }
  const supabase = createAdminClient()
  if (!supabase) return pularFluxo("sem_credenciais_servico")
  const configIA = await obterConfiguracaoPlataformaIA(supabase)
  if (!configIA.apiKey) return pularFluxo("ia_plataforma_nao_configurada")

  if (
    await contatoEstaSuprimido(
      supabase,
      params.workspaceId,
      "whatsapp",
      params.contato
    )
  ) {
    return pularFluxo("opt_out")
  }

  const { data: conversa } = await supabase
    .from("conversations")
    .select("status, responsavel, lead_id")
    .eq("id", params.conversaId)
    .eq("workspace_id", params.workspaceId)
    .maybeSingle()
  if (!conversa || conversa.responsavel !== "ai" || conversa.status !== "aberta") {
    return pularFluxo("conversa_nao_esta_com_ia", {
      status: conversa?.status ?? null,
      responsavel: conversa?.responsavel ?? null,
    })
  }

  // Controle por lead: leads já existentes com IA pausada (ex.: modo
  // "IA somente novos contatos") não recebem resposta automática até serem
  // reativados individualmente em Conversas.
  const leadIdEfetivo = params.leadId ?? conversa.lead_id
  if (leadIdEfetivo) {
    const { data: leadIA } = await supabase
      .from("leads")
      .select("ai_mode")
      .eq("id", leadIdEfetivo)
      .eq("workspace_id", params.workspaceId)
      .maybeSingle()
    if (leadIA && leadIA.ai_mode !== "active") {
      return pularFluxo("ia_pausada_no_lead", { ai_mode: leadIA.ai_mode })
    }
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
  if (!agente || !agente.canais.includes("whatsapp")) {
    return pularFluxo("agente_whatsapp_indisponivel")
  }

  const config = await obterConfiguracaoWorkspace(supabase, params.workspaceId)
  if (
    !dentroDoHorario(
      agente.horario_inicio,
      agente.horario_fim,
      config.timezone
    )
  ) {
    return pularFluxo("fora_do_horario")
  }

  const limiteGlobal = await verificarLimiteGlobalIA(
    supabase,
    configIA.limiteGlobalUsd
  )
  let responderSoTexto = false
  if (!limiteGlobal.permitido) {
    responderSoTexto = true
    console.warn("[whatsapp-webhook] teto global de IA: respondendo só em texto")
    const chaveTeto = `teto-global-texto-${params.workspaceId}-${new Date().toISOString().slice(0, 7)}`
    const { data: jaAlertou } = await supabase
      .from("automation_executions")
      .select("id")
      .eq("workspace_id", params.workspaceId)
      .eq("chave_idempotencia", chaveTeto)
      .maybeSingle()
    if (!jaAlertou) {
      await supabase.from("automation_executions").insert({
        workspace_id: params.workspaceId,
        workflow: "teto_global_ia",
        chave_idempotencia: chaveTeto,
        status: "ok",
      })
      await supabase.from("platform_audit_log").insert({
        acao: "teto_global_ia_texto",
        detalhe: { workspace_id: params.workspaceId, motivo: limiteGlobal.motivo },
      })
    }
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
    return pularFluxo("limite_ia_ou_mensagens", {
      motivo_ia: limiteIA.motivo ?? null,
      motivo_mensagens: limiteMensagens.motivo ?? null,
    })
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
    return pularFluxo("franquia_ia_atingida", {
      usado: franquia.usado,
      limite: franquia.limite,
    })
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

  const { data: historicoDesc } = await supabase
    .from("conversation_messages")
    .select("direcao, conteudo")
    .eq("workspace_id", params.workspaceId)
    .eq("conversation_id", params.conversaId)
    .order("created_at", { ascending: false })
    .limit(20)
  const historico = [...(historicoDesc ?? [])].reverse()
  const ultimaEntrada = [...historico]
    .reverse()
    .find((turno) => turno.direcao === "entrada")?.conteudo?.trim() || null

  let resposta: { texto: string; tokensTotal: number; custoUsd: number }
  if (params.baixaConfianca) {
    const textoBaixaConfianca = await obterPromptAuxiliar(
      supabase,
      params.workspaceId,
      "audio_baixa_confianca"
    )
    if (!textoBaixaConfianca) {
      return pularFluxo("sem_resposta_baixa_confianca")
    }
    console.info(
      "[webhook_ai_fixed_reply]",
      JSON.stringify({
        motivo: "baixa_confianca_transcricao",
        workspace_id: params.workspaceId,
        conversation_id: params.conversaId,
        message_id: params.messageId,
      })
    )
    resposta = {
      texto: textoBaixaConfianca,
      tokensTotal: 0,
      custoUsd: 0,
    }
  } else {
    console.info(
      "[webhook_ai_orchestrator_call]",
      JSON.stringify({
        workspace_id: params.workspaceId,
        lead_id: params.leadId,
        conversation_id: params.conversaId,
        message_id: params.messageId,
        event_key: `whatsapp:${params.messageId}`,
      })
    )
    const orquestracao = await orquestrarAgente({
      tenantId: params.workspaceId,
      leadId: params.leadId,
      channel: "whatsapp",
      eventType: "message_received",
      conversationId: params.conversaId,
      contact: params.contato,
      contactName: params.nomeContato,
      messageContent: ultimaEntrada,
      audioTranscript: params.entradaAudio ? ultimaEntrada : null,
      incomingAudio: Boolean(params.entradaAudio),
      eventKey: `whatsapp:${params.messageId}`,
      llm: {
        model: configIA.modeloPadrao,
        temperature: agente.temperatura,
        apiKey: configIA.apiKey,
        baseUrl: configIA.baseUrl,
      },
    })
    if (orquestracao.skipped) {
      console.info(
        "[webhook_ai_orchestrator_skipped]",
        JSON.stringify({
          skip_reason: orquestracao.skipReason ?? null,
          duplicate: orquestracao.duplicate ?? false,
          workspace_id: params.workspaceId,
          lead_id: params.leadId,
          message_id: params.messageId,
        })
      )
      return false
    }
    if (!orquestracao.replyText) {
      console.info(
        "[webhook_ai_no_reply]",
        JSON.stringify({
          tools_executed: orquestracao.toolsExecuted,
          workspace_id: params.workspaceId,
          lead_id: params.leadId,
          message_id: params.messageId,
        })
      )
      // Ferramentas podem ter sido executadas sem texto final: registra o
      // consumo mesmo sem enviar resposta ao contato.
      if (orquestracao.tokensTotal > 0 || orquestracao.costUsd > 0) {
        await supabase.from("usage_records").insert({
          workspace_id: params.workspaceId,
          provedor: "openrouter",
          recurso: "whatsapp_resposta_ia",
          quantidade: orquestracao.tokensTotal,
          unidade: "tokens",
          custo_usd: orquestracao.costUsd,
          referencia_id: params.conversaId,
        })
      }
      return false
    }
    resposta = {
      texto: orquestracao.replyText,
      tokensTotal: orquestracao.tokensTotal,
      custoUsd: orquestracao.costUsd,
    }
  }

  const modoVozAgente = (agente.voice_reply_mode as string) || "espelhar"
  const vozAtiva = agente.voice_enabled !== false
  const querAudio =
    !responderSoTexto &&
    vozAtiva &&
    (modoVozAgente === "audio" ||
      (modoVozAgente === "espelhar" && Boolean(params.entradaAudio)))

  const enviarTextoERegistrar = async (textoEnvio: string) => {
    await enviarTextoWhatsappRegistrado({
      supabase,
      workspaceId: params.workspaceId,
      conversationId: params.conversaId,
      instancia: params.instancia,
      contato: params.contato,
      texto: textoEnvio,
    })
  }

  let enviouAudio = false
  if (querAudio) {
    try {
      let textoFalado = resposta.texto
      const primeiraResposta =
        !historico.some((turno) => turno.direcao === "saida") &&
        config.disclosure_text?.trim()
      if (primeiraResposta) {
        textoFalado = `${config.disclosure_text.trim()} ${textoFalado}`
      }
      const longo = textoFalado.length > 700
      if (longo) {
        const promptResumoAudio = await obterPromptAuxiliar(
          supabase,
          params.workspaceId,
          "resumo_audio"
        )
        if (promptResumoAudio) {
          try {
            const resumoAudio = await gerarRespostaIA({
              modelo: configIA.modeloRapido,
              temperatura: 0.2,
              systemPrompt: promptResumoAudio,
              conhecimento: null,
              historico: [{ direcao: "saida", conteudo: resposta.texto }],
              nomeContato: params.nomeContato,
              apiKey: configIA.apiKey,
              baseUrl: configIA.baseUrl,
            })
            if (resumoAudio.texto.trim()) textoFalado = resumoAudio.texto.trim()
          } catch {
            textoFalado = textoFalado.slice(0, 450)
          }
        } else {
          textoFalado = textoFalado.slice(0, 450)
        }
      }

      const vozCatalogo =
        configIA.vozes.find((voz) => voz.id === agente.voice_name) ||
        configIA.vozes[0]
      const audio = await gerarAudioIA({
        texto: textoFalado,
        vozProvedor: vozCatalogo?.provider_voice || "nova",
        velocidade: Number(agente.voice_speed || 1),
        provider: configIA.ttsProvider,
        modelo: configIA.ttsModelo,
        apiKey: configIA.apiKey,
        baseUrl: configIA.baseUrl,
        geminiApiKey: process.env.GEMINI_API_KEY,
        custoPorMinutoUsd: configIA.ttsCustoMinUsd,
      })
      const audioMessageId = await enviarAudioWhatsApp(
        params.instancia,
        params.contato,
        audio.buffer.toString("base64")
      )
      let caminhoAudio: string | null = null
      try {
        caminhoAudio = await salvarAudioWhatsApp(supabase, {
          workspaceId: params.workspaceId,
          conversationId: params.conversaId,
          messageId: audioMessageId,
          buffer: audio.buffer,
          mimeType: audio.mimeType,
        })
      } catch (erro) {
        console.error("[whatsapp-webhook] falha ao salvar audio de saida:", erro)
      }
      await supabase.from("conversation_messages").insert({
        workspace_id: params.workspaceId,
        conversation_id: params.conversaId,
        message_id: audioMessageId,
        direcao: "saida",
        tipo: "audio",
        conteudo: textoFalado,
        transcricao: textoFalado,
        midia_url: caminhoAudio,
        audio_duration_s: Math.round(audio.minutos * 60),
        transcription_status: "pronta",
        delivery_status: "sent",
      })
      await supabase.from("usage_records").insert({
        workspace_id: params.workspaceId,
        provedor: configIA.ttsProvider,
        recurso: "sintese_audio",
        quantidade: audio.minutos,
        unidade: "minutos",
        custo_usd: audio.custoUsd,
        referencia_id: params.conversaId,
      })
      enviouAudio = true

      const precisaTexto =
        longo || /(https?:\/\/|R\$)/.test(resposta.texto)
      if (precisaTexto) {
        await enviarTextoERegistrar(resposta.texto)
      }
    } catch (erro) {
      console.error("[whatsapp-webhook] audio falhou, caindo para texto:", erro)
      enviouAudio = false
    }
  }

  if (!enviouAudio) {
    await enviarTextoERegistrar(resposta.texto)
  }

  await registrarConversaIA(supabase, {
    workspaceId: params.workspaceId,
    conversationId: params.conversaId,
    contato: params.contato,
  })

  if (resposta.tokensTotal > 0) {
    await supabase.from("usage_records").insert({
      workspace_id: params.workspaceId,
      provedor: "openrouter",
      recurso: "whatsapp_resposta_ia",
      quantidade: resposta.tokensTotal,
      unidade: "tokens",
      custo_usd: resposta.custoUsd,
      referencia_id: params.conversaId,
    })
  }

  if (params.leadId) {
    await supabase
      .from("leads")
      .update({ ai_contacted_at: new Date().toISOString() })
      .eq("id", params.leadId)
      .eq("workspace_id", params.workspaceId)
      .is("ai_contacted_at", null)

    await supabase
      .from("leads")
      .update({
        last_contact_channel: enviouAudio ? "whatsapp_audio" : "whatsapp_text",
      })
      .eq("id", params.leadId)
      .eq("workspace_id", params.workspaceId)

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

    const promptResumo = await obterPromptAuxiliar(
      supabase,
      params.workspaceId,
      "resumo_conversa"
    )
    if (!promptResumo) return

    const resumo = await resumirConversaIA({
      modelo: params.modelo,
      historico: linhas,
      nomeContato: params.nomeContato,
      systemPrompt: promptResumo,
      apiKey: params.apiKey,
      baseUrl: params.baseUrl,
    })

    const { data: lead } = await supabase
      .from("leads")
      .select("ai_data, qualification_data")
      .eq("id", params.leadId)
      .eq("workspace_id", params.workspaceId)
      .maybeSingle()
    const dadosAnteriores =
      lead?.ai_data && typeof lead.ai_data === "object" && !Array.isArray(lead.ai_data)
        ? (lead.ai_data as Record<string, unknown>)
        : {}
    const qualificacaoAnterior =
      lead?.qualification_data &&
      typeof lead.qualification_data === "object" &&
      !Array.isArray(lead.qualification_data)
        ? (lead.qualification_data as Record<string, unknown>)
        : {}
    const dadosMesclados = { ...dadosAnteriores, ...resumo.dados } as Json

    await supabase
      .from("leads")
      .update({
        ai_summary: resumo.resumo,
        last_ai_summary: resumo.resumo,
        ai_next_action: resumo.proximaAcao,
        ai_data: dadosMesclados,
        qualification_data: {
          ...qualificacaoAnterior,
          ...resumo.dados,
        } as Json,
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
