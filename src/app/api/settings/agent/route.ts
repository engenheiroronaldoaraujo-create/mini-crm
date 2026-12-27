import { NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { gravarAuditoriaAgente } from "@/services/agent/audit"
import type { Database, Json } from "@/lib/supabase/database.types"

type AgentSettingsInsert = Database["public"]["Tables"]["agent_settings"]["Insert"]

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const agentSettingsSchema = z.object({
  agent_name: z.string().trim().max(120).nullable().optional(),
  offer_description: z.string().trim().max(4000).nullable().optional(),
  price_rules: z.string().trim().max(4000).nullable().optional(),
  available_hours: z.record(z.unknown()).optional(),
  qualification_questions: z.array(z.unknown()).optional(),
  objection_handlers: z.array(z.unknown()).optional(),
  forbidden_promises: z.string().trim().max(4000).nullable().optional(),
})

const SELECT_COLS =
  "workspace_id, agent_name, offer_description, price_rules, available_hours, qualification_questions, objection_handlers, forbidden_promises, created_at, updated_at"

export async function GET() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  const { data, error } = await supabase
    .from("agent_settings")
    .select(SELECT_COLS)
    .eq("workspace_id", contexto.workspaceId)
    .maybeSingle()
  if (error) {
    console.error("[settings/agent] leitura:", error.message)
    return NextResponse.json(
      { erro: "Falha ao carregar configuração do agente." },
      { status: 500 }
    )
  }
  return NextResponse.json({ settings: data ?? null })
}

export async function PUT(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeGerenciar) {
    return NextResponse.json(
      { erro: "Somente proprietário ou administrador configura o agente." },
      { status: 403 }
    )
  }

  let corpo: unknown
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }
  const parsed = agentSettingsSchema.safeParse(corpo)
  if (!parsed.success) {
    return NextResponse.json(
      {
        erro:
          "Configuração inválida: " +
          parsed.error.issues
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; "),
      },
      { status: 400 }
    )
  }

  const dados = parsed.data
  const { data: existente } = await supabase
    .from("agent_settings")
    .select("workspace_id")
    .eq("workspace_id", contexto.workspaceId)
    .maybeSingle()

  const registro: AgentSettingsInsert = {
    workspace_id: contexto.workspaceId,
    ...(dados.agent_name !== undefined ? { agent_name: dados.agent_name } : {}),
    ...(dados.offer_description !== undefined
      ? { offer_description: dados.offer_description }
      : {}),
    ...(dados.price_rules !== undefined ? { price_rules: dados.price_rules } : {}),
    ...(dados.available_hours !== undefined
      ? { available_hours: dados.available_hours as Json }
      : {}),
    ...(dados.qualification_questions !== undefined
      ? { qualification_questions: dados.qualification_questions as Json }
      : {}),
    ...(dados.objection_handlers !== undefined
      ? { objection_handlers: dados.objection_handlers as Json }
      : {}),
    ...(dados.forbidden_promises !== undefined
      ? { forbidden_promises: dados.forbidden_promises }
      : {}),
    updated_at: new Date().toISOString(),
  }

  const operacao = existente
    ? supabase
        .from("agent_settings")
        .update(registro)
        .eq("workspace_id", contexto.workspaceId)
    : supabase.from("agent_settings").insert(registro)

  const { data, error } = await operacao.select(SELECT_COLS).single()
  if (error) {
    console.error("[settings/agent] gravação:", error.message)
    return NextResponse.json(
      { erro: "Não foi possível salvar a configuração do agente." },
      { status: 500 }
    )
  }

  await gravarAuditoriaAgente(supabase, {
    workspaceId: contexto.workspaceId,
    actorType: "human",
    action: "agent_settings_updated",
    reason: "Configuração do agente atualizada pelo painel.",
    payload: { campos: Object.keys(parsed.data) },
  })

  return NextResponse.json({ settings: data })
}
