import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { enviarTextoWhatsApp, evolutionConfigurada } from "@/lib/whatsapp/evolution"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { contatoEstaSuprimido } from "@/lib/server/optout"
import { verificarLimiteMensagens } from "@/lib/server/quota"
import type { Database } from "@/lib/supabase/database.types"

const INSTANCIA_LEGADA =
  process.env.FLUANA_EVOLUTION_INSTANCE || process.env.EVOLUTION_INSTANCE || ""
const WORKSPACE_LEGADO =
  process.env.FLUANA_WORKSPACE_ID || process.env.UANA_WORKSPACE_ID || ""

function numeroWhatsApp(telefone: string | null | undefined): string {
  let digitos = (telefone ?? "").replace(/\D/g, "")
  if (digitos.length > 0 && digitos.length <= 11) digitos = `55${digitos}`
  return digitos
}

function primeiroNome(nome: string): string {
  return (nome || "").trim().split(/\s+/)[0] || "tudo bem"
}

export async function POST(request: Request) {
  if (!evolutionConfigurada()) {
    return NextResponse.json(
      { erro: "Integração WhatsApp não configurada no servidor." },
      { status: 503 }
    )
  }

  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeEditar) {
    return NextResponse.json(
      { erro: "Seu papel não permite disparar mensagens." },
      { status: 403 }
    )
  }
  const workspaceId = contexto.workspaceId

  let corpo: { leadIds?: string[]; mensagem?: string }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const leadIds = Array.isArray(corpo.leadIds)
    ? corpo.leadIds.filter((id): id is string => typeof id === "string" && id.length > 0)
    : []
  if (!leadIds.length) {
    return NextResponse.json({ erro: "Selecione ao menos um lead." }, { status: 400 })
  }
  if (leadIds.length > 100) {
    return NextResponse.json(
      { erro: "Selecione no máximo 100 leads por lote." },
      { status: 400 }
    )
  }

  const { data: conexao } = await supabase
    .from("whatsapp_instances")
    .select("instancia")
    .eq("workspace_id", workspaceId)
    .eq("ativo", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle()

  const instancia =
    conexao?.instancia ||
    (WORKSPACE_LEGADO === workspaceId
      ? INSTANCIA_LEGADA || null
      : null)
  if (!instancia) {
    return NextResponse.json(
      { erro: "Workspace sem instância de WhatsApp ativa." },
      { status: 409 }
    )
  }

  const resultados: Array<{ leadId: string; ok: boolean; erro?: string }> = []

  for (const leadId of leadIds) {
    try {
      const limite = await verificarLimiteMensagens(supabase, workspaceId)
      if (!limite.permitido) throw new Error(limite.motivo || "Limite de mensagens atingido.")

      const { data: lead, error: erroLead } = await supabase
        .from("leads")
        .select("id, name, phone, status, workspace_id")
        .eq("id", leadId)
        .eq("workspace_id", workspaceId)
        .single()
      if (erroLead || !lead) throw new Error("Lead não encontrado")
      const contato = numeroWhatsApp(lead.phone)
      if (!contato) throw new Error("Lead sem telefone")

      if (await contatoEstaSuprimido(supabase, workspaceId, "whatsapp", contato)) {
        throw new Error("Contato com opt-out")
      }

      let { data: conversa } = await supabase
        .from("conversations")
        .select("id, status, responsavel")
        .eq("workspace_id", workspaceId)
        .eq("canal", "whatsapp")
        .eq("contato", contato)
        .eq("instancia", instancia)
        .maybeSingle()

      if (!conversa && contato.length >= 10) {
        const { data: porSufixo } = await supabase
          .from("conversations")
          .select("id, status, responsavel")
          .eq("workspace_id", workspaceId)
          .eq("canal", "whatsapp")
          .eq("instancia", instancia)
          .ilike("contato", `%${contato.slice(-10)}`)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle()
        conversa = porSufixo ?? null
      }

      if (conversa?.status === "encerrada") {
        throw new Error("Conversa encerrada; revise antes de reiniciar o contato")
      }
      if (conversa?.status === "pendente" || (conversa && conversa.responsavel !== "ai")) {
        throw new Error("Conversa já está com atendimento humano")
      }

      if (!conversa) {
        const { data: criada, error: erroConv } = await supabase
          .from("conversations")
          .insert({
            workspace_id: workspaceId,
            lead_id: lead.id,
            canal: "whatsapp",
            contato,
            instancia,
            status: "aberta",
            responsavel: "ai",
          })
          .select("id, status, responsavel")
          .single()
        if (erroConv) throw erroConv
        conversa = criada
      } else if (conversa.status !== "aberta") {
        await supabase
          .from("conversations")
          .update({ status: "aberta", lead_id: lead.id })
          .eq("id", conversa.id)
          .eq("workspace_id", workspaceId)
      }

      const texto =
        (corpo.mensagem || "").trim().slice(0, 4000) ||
        `Olá, ${primeiroNome(lead.name)}! Aqui é a Sofia, da Fluana. Vi que você pode ter interesse em organizar melhor a gestão da sua empresa. Posso te fazer duas perguntas rápidas para entender o seu cenário?`

      const idLocal = crypto.randomUUID()
      const { data: registro, error: erroRegistro } = await supabase
        .from("conversation_messages")
        .insert({
          workspace_id: workspaceId,
          conversation_id: conversa.id,
          message_id: idLocal,
          direcao: "saida",
          tipo: "texto",
          conteudo: texto,
          delivery_status: "pending",
        })
        .select("id")
        .single()
      if (erroRegistro || !registro) {
        throw new Error("Não foi possível registrar a mensagem antes do envio")
      }

      let messageId: string
      try {
        messageId = await enviarTextoWhatsApp(instancia, contato, texto)
      } catch (erro) {
        await supabase
          .from("conversation_messages")
          .update({
            delivery_status: "failed",
            delivery_error: erro instanceof Error ? erro.message.slice(0, 500) : "Falha no envio",
            updated_at: new Date().toISOString(),
          })
          .eq("id", registro.id)
          .eq("workspace_id", workspaceId)
        throw erro
      }

      await supabase
        .from("conversation_messages")
        .update({
          message_id: messageId,
          delivery_status: "sent",
          delivery_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", registro.id)
        .eq("workspace_id", workspaceId)

      const agora = new Date().toISOString()
      const patch: Database["public"]["Tables"]["leads"]["Update"] = {
        ai_contacted_at: agora,
      }
      if (lead.status === "new") patch.status = "contacted"
      await supabase
        .from("leads")
        .update(patch)
        .eq("id", lead.id)
        .eq("workspace_id", workspaceId)

      await supabase.from("interactions").insert({
        lead_id: lead.id,
        type: "note",
        content: "Contato com IA iniciado via WhatsApp.",
      })

      resultados.push({ leadId, ok: true })
    } catch (erro) {
      resultados.push({
        leadId,
        ok: false,
        erro: erro instanceof Error ? erro.message : "Falha desconhecida",
      })
    }
  }

  const enviados = resultados.filter((item) => item.ok).length
  const falhas = resultados.length - enviados
  return NextResponse.json(
    {
      ok: enviados > 0,
      enviados,
      falhas,
      erro: enviados === 0 ? resultados[0]?.erro || "Nenhuma mensagem enviada." : undefined,
      resultados,
    },
    { status: enviados > 0 ? 200 : 422 }
  )
}
