import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { obterConfiguracaoPlataformaIA } from "@/lib/server/platform"
import { gerarRespostaIA, type TurnoHistorico } from "@/lib/whatsapp/ia"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

interface TurnoSimulacao {
  mensagem: string
  resposta: string
  custoUsd: number
}

/**
 * Simula uma conversa com o prompt e a base de conhecimento do agente,
 * sem enviar mensagens reais e sem ativar o agente.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeEditar) {
    return NextResponse.json({ erro: "Sem permissão para simular agentes." }, { status: 403 })
  }

  let corpo: {
    agenteId?: string | null
    systemPrompt?: string
    modelo?: string | null
    temperatura?: number | null
    mensagens?: string[]
  }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const prompt = (corpo.systemPrompt ?? "").trim()
  const mensagens = (corpo.mensagens ?? []).map((m) => m.trim()).filter(Boolean).slice(0, 4)
  if (!prompt) {
    return NextResponse.json({ erro: "Informe o prompt do agente antes de simular." }, { status: 400 })
  }
  if (mensagens.length === 0) {
    return NextResponse.json({ erro: "Informe ao menos uma mensagem de teste." }, { status: 400 })
  }

  const [configIA, base] = await Promise.all([
    obterConfiguracaoPlataformaIA(),
    corpo.agenteId
      ? supabase
          .from("ai_agent_knowledge")
          .select("titulo, conteudo")
          .eq("workspace_id", contexto.workspaceId)
          .eq("agent_id", corpo.agenteId)
      : Promise.resolve({ data: [], error: null }),
  ])
  if (base.error) {
    return NextResponse.json({ erro: base.error.message }, { status: 500 })
  }
  if (!configIA.apiKey) {
    return NextResponse.json(
      { erro: "IA da plataforma não configurada. Peça ao proprietário para definir a chave." },
      { status: 503 }
    )
  }

  const conhecimento = (base.data ?? [])
    .map((item) => `${item.titulo}: ${item.conteudo}`)
    .join("\n\n")

  const historico: TurnoHistorico[] = []
  const turnos: TurnoSimulacao[] = []
  let custoTotal = 0

  try {
    for (const mensagem of mensagens) {
      historico.push({ direcao: "entrada", conteudo: mensagem })
      const resposta = await gerarRespostaIA({
        modelo:
          corpo.modelo && !["auto", "automático", "automatico"].includes(corpo.modelo.toLowerCase())
            ? corpo.modelo
            : configIA.modeloPadrao,
        temperatura: corpo.temperatura ?? 0.7,
        systemPrompt: prompt,
        conhecimento: conhecimento || null,
        historico,
        nomeContato: "Contato de teste",
        apiKey: configIA.apiKey,
        baseUrl: configIA.baseUrl,
      })
      historico.push({ direcao: "saida", conteudo: resposta.texto })
      turnos.push({ mensagem, resposta: resposta.texto, custoUsd: resposta.custoUsd })
      custoTotal += resposta.custoUsd
    }
  } catch (erro) {
    return NextResponse.json(
      { erro: erro instanceof Error ? erro.message : "Falha ao simular a conversa." },
      { status: 502 }
    )
  }

  const admin = createAdminClient()
  if (admin && custoTotal > 0) {
    await admin.from("usage_records").insert({
      workspace_id: contexto.workspaceId,
      provedor: configIA.provider,
      recurso: "simulacao_agente_ia",
      quantidade: turnos.length,
      unidade: "mensagens",
      custo_usd: custoTotal,
      referencia_id:
        corpo.agenteId && /^[0-9a-f-]{36}$/i.test(corpo.agenteId)
          ? corpo.agenteId
          : null,
    })
  }

  return NextResponse.json({
    turnos,
    baseUsada: (base.data ?? []).map((item) => item.titulo),
    custoUsd: custoTotal,
  })
}
