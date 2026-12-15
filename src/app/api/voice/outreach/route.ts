import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

const VOICE_API_URL = (process.env.VOICE_API_URL || "").replace(/\/$/, "")
const VOICE_API_TOKEN = process.env.VOICE_API_TOKEN || ""

export async function POST(request: Request) {
  if (!VOICE_API_URL || !VOICE_API_TOKEN) {
    return NextResponse.json(
      { erro: "Integração de voz não configurada no servidor." },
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

  let corpo: { leadIds?: string[] }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const leadIds = Array.isArray(corpo.leadIds) ? corpo.leadIds.filter(Boolean) : []
  if (!leadIds.length) {
    return NextResponse.json({ erro: "Selecione ao menos um lead." }, { status: 400 })
  }

  const { data: vinculos } = await (supabase as any)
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
    return NextResponse.json(
      { erro: "Seu papel não permite disparar ligações." },
      { status: 403 }
    )
  }
  const workspaceId = vinculo.workspace_id as string

  const resultados: Array<{ leadId: string; ok: boolean; erro?: string; callId?: string }> = []

  for (const leadId of leadIds) {
    try {
      const { data: lead, error: erroLead } = await (supabase as any)
        .from("leads")
        .select("id, name, phone, company, workspace_id")
        .eq("id", leadId)
        .eq("workspace_id", workspaceId)
        .single()
      if (erroLead || !lead) throw new Error("Lead não encontrado")
      if (!lead.phone || !String(lead.phone).replace(/\D/g, "")) {
        throw new Error("Lead sem telefone")
      }

      const resposta = await fetch(`${VOICE_API_URL}/call`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${VOICE_API_TOKEN}`,
        },
        body: JSON.stringify({
          telefone: lead.phone,
          lead_id: lead.id,
          workspace_id: workspaceId,
          nome: lead.name,
          empresa: lead.company || "",
        }),
        signal: AbortSignal.timeout(20000),
      })
      const retorno = await resposta.json().catch(() => null)
      if (!resposta.ok) {
        throw new Error(retorno?.erro || "Falha ao enfileirar ligação")
      }
      resultados.push({ leadId, ok: true, callId: retorno?.callId })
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
