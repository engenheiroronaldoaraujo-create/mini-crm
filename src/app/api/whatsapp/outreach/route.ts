import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import type { Database } from "@/lib/supabase/database.types"

const EVOLUTION_URL = process.env.EVOLUTION_URL
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY
const EVOLUTION_INSTANCE = process.env.EVOLUTION_INSTANCE || "uana"

function numeroWhatsApp(telefone: string | null | undefined): string {
  let digitos = (telefone ?? "").replace(/\D/g, "")
  if (digitos.length > 0 && digitos.length <= 11) digitos = `55${digitos}`
  return digitos
}

function primeiroNome(nome: string): string {
  return (nome || "").trim().split(/\s+/)[0] || "tudo bem"
}

export async function POST(request: Request) {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) {
    return NextResponse.json(
      { erro: "Integração WhatsApp não configurada no servidor." },
      { status: 503 }
    )
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }

  let corpo: { leadIds?: string[]; mensagem?: string }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const leadIds = Array.isArray(corpo.leadIds) ? corpo.leadIds.filter(Boolean) : []
  if (!leadIds.length) {
    return NextResponse.json({ erro: "Selecione ao menos um lead." }, { status: 400 })
  }

  const { data: vinculos } = await supabase
    .from("workspace_members")
    .select("*")
    .eq("user_id", user.id)
    .eq("active", true)
  const vinculo = (vinculos ?? [])
    .sort((a: any, b: any) => {
      const aPessoal = a.role === "owner" ? 1 : 0
      const bPessoal = b.role === "owner" ? 1 : 0
      if (aPessoal !== bPessoal) return aPessoal - bPessoal
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })[0]
  if (!vinculo) {
    return NextResponse.json({ erro: "Usuário sem workspace ativo." }, { status: 403 })
  }
  if (vinculo.role === "visualizador") {
    return NextResponse.json({ erro: "Seu papel não permite disparar mensagens." }, { status: 403 })
  }
  const workspaceId = vinculo.workspace_id as string

  const resultados: Array<{ leadId: string; ok: boolean; erro?: string }> = []

  for (const leadId of leadIds) {
    try {
      const { data: lead, error: erroLead } = await supabase
        .from("leads")
        .select("id, name, phone, status, workspace_id, ai_contacted_at")
        .eq("id", leadId)
        .eq("workspace_id", workspaceId)
        .single()
      if (erroLead || !lead) throw new Error("Lead não encontrado")
      const contato = numeroWhatsApp(lead.phone)
      if (!contato) throw new Error("Lead sem telefone")

      let { data: conversa } = await supabase
        .from("conversations")
        .select("id")
        .eq("workspace_id", workspaceId)
        .eq("canal", "whatsapp")
        .eq("contato", contato)
        .eq("instancia", EVOLUTION_INSTANCE)
        .maybeSingle()

      if (!conversa) {
        const { data: criada, error: erroConv } = await supabase
          .from("conversations")
          .insert({
            workspace_id: workspaceId,
            lead_id: lead.id,
            canal: "whatsapp",
            contato,
            instancia: EVOLUTION_INSTANCE,
            status: "aberta",
            responsavel: "ai",
          })
          .select("id")
          .single()
        if (erroConv) throw erroConv
        conversa = criada
      } else {
        await supabase
          .from("conversations")
          .update({ status: "aberta", responsavel: "ai", lead_id: lead.id })
          .eq("id", conversa.id)
      }

      const texto =
        (corpo.mensagem || "").trim() ||
        `Olá, ${primeiroNome(lead.name)}! Aqui é a Sofia, da AtendaTop. Vi que você pode ter interesse em organizar melhor a gestão da sua empresa. Posso te fazer duas perguntas rápidas para entender o seu cenário?`

      const respostaEvolution = await fetch(
        `${EVOLUTION_URL.replace(/\/$/, "")}/message/sendText/${encodeURIComponent(EVOLUTION_INSTANCE)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: EVOLUTION_API_KEY,
          },
          body: JSON.stringify({ number: contato, text: texto }),
          signal: AbortSignal.timeout(20000),
        }
      )
      const retorno = await respostaEvolution.json().catch(() => null)
      if (!respostaEvolution.ok) {
        throw new Error(
          retorno?.response?.message || retorno?.message || "Falha ao enviar pelo WhatsApp"
        )
      }

      const messageId = retorno?.key?.id || crypto.randomUUID()
      await supabase.from("conversation_messages").insert({
        workspace_id: workspaceId,
        conversation_id: conversa.id,
        message_id: messageId,
        direcao: "saida",
        tipo: "texto",
        conteudo: texto,
      })

      const agora = new Date().toISOString()
      const patch: Database["public"]["Tables"]["leads"]["Update"] = { ai_contacted_at: agora }
      if (lead.status === "new") patch.status = "contacted"
      await supabase.from("leads").update(patch).eq("id", lead.id)

      if (lead.status === "new") {
        await supabase.from("stage_history").insert({
          workspace_id: workspaceId,
          user_id: user.id,
          lead_id: lead.id,
          de: "new",
          para: "contacted",
        })
      }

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
  return NextResponse.json({
    ok: enviados > 0,
    enviados,
    falhas: resultados.length - enviados,
    resultados,
  })
}
