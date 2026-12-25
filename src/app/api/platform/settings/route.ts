import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { criptografarSegredo } from "@/lib/server/secrets"
import {
  ehDonoPlataforma,
  obterConfiguracaoPlataformaIA,
} from "@/lib/server/platform"
import type { Json } from "@/lib/supabase/database.types"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

async function autenticarDono() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { erro: NextResponse.json({ erro: "Não autenticado." }, { status: 401 }) }
  }
  if (!(await ehDonoPlataforma(user))) {
    return {
      erro: NextResponse.json(
        { erro: "Acesso restrito ao proprietário da plataforma." },
        { status: 403 }
      ),
    }
  }
  const admin = createAdminClient()
  if (!admin) {
    return {
      erro: NextResponse.json(
        { erro: "Servidor sem credenciais administrativas." },
        { status: 503 }
      ),
    }
  }
  return { user, admin }
}

export async function GET() {
  const auth = await autenticarDono()
  if (auth.erro) return auth.erro
  const { admin } = auth

  const agora = new Date()
  const inicioMes = new Date(
    Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1)
  ).toISOString()

  const ha48h = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()
  const [configIA, settings, usos, workspaces, configuracoesWs, auditoria, planos, assinaturas, onboarding, usoIA, membros] =
    await Promise.all([
      obterConfiguracaoPlataformaIA(admin),
      admin
        .from("platform_settings")
        .select(
          "ai_provider, ai_base_url, ai_model_default, ai_model_fast, ai_model_reasoning, ai_api_key_hint, ai_global_monthly_limit_usd, ai_automation_enabled, updated_at"
        )
        .eq("id", true)
        .maybeSingle(),
      admin
        .from("usage_records")
        .select("workspace_id, recurso, quantidade, unidade, custo_usd")
        .gte("created_at", inicioMes),
      admin.from("workspaces").select("id, nome, created_at").order("created_at"),
      admin
        .from("workspace_settings")
        .select(
          "workspace_id, monthly_ai_cost_usd, monthly_voice_minutes, monthly_messages, recording_retention_days, timezone, updated_at"
        ),
      admin
        .from("platform_audit_log")
        .select("id, ator, acao, detalhe, created_at")
        .order("created_at", { ascending: false })
        .limit(20),
      admin.from("plan_catalog").select("*").order("monthly_price_brl"),
      admin.from("workspace_subscriptions").select("*"),
      admin
        .from("onboarding_progress")
        .select("*")
        .eq("status", "em_andamento")
        .lt("started_at", ha48h)
        .order("started_at", { ascending: true }),
      admin
        .from("ai_conversation_usage")
        .select("workspace_id, counted_at")
        .order("counted_at", { ascending: false })
        .limit(5000),
      admin
        .from("workspace_members")
        .select("workspace_id, email, role, created_at")
        .eq("active", true)
        .order("created_at", { ascending: true }),
    ])

  const emailResponsavelPorWorkspace = new Map<string, string>()
  for (const membro of membros.data ?? []) {
    if (!membro.email) continue
    const atual = emailResponsavelPorWorkspace.get(membro.workspace_id)
    if (!atual || membro.role === "owner") {
      emailResponsavelPorWorkspace.set(membro.workspace_id, membro.email)
    }
  }

  if (settings.error || usos.error || workspaces.error || configuracoesWs.error) {
    console.error("[platform/settings] erro de leitura:", {
      settings: settings.error?.message,
      usos: usos.error?.message,
      workspaces: workspaces.error?.message,
      configuracoes: configuracoesWs.error?.message,
    })
    return NextResponse.json(
      { erro: "Não foi possível carregar as configurações da plataforma." },
      { status: 500 }
    )
  }

  const mapaSettings = new Map(
    (configuracoesWs.data ?? []).map((item) => [item.workspace_id, item])
  )
  const consumoPorWorkspace = new Map<
    string,
    {
      custoTextoUsd: number
      minutosVoz: number
      custoTotalUsd: number
      minutosTranscritos: number
      custoTranscricaoUsd: number
      minutosSintetizados: number
      custoSinteseUsd: number
    }
  >()
  let custoTextoGlobalUsd = 0
  const audioGlobal = {
    minutosTranscritos: 0,
    custoTranscricaoUsd: 0,
    minutosSintetizados: 0,
    custoSinteseUsd: 0,
  }

  for (const uso of usos.data ?? []) {
    const atual = consumoPorWorkspace.get(uso.workspace_id) ?? {
      custoTextoUsd: 0,
      minutosVoz: 0,
      custoTotalUsd: 0,
      minutosTranscritos: 0,
      custoTranscricaoUsd: 0,
      minutosSintetizados: 0,
      custoSinteseUsd: 0,
    }
    const custo = Number(uso.custo_usd || 0)
    const quantidade = Number(uso.quantidade || 0)
    const minutos =
      uso.unidade === "minutos" ? quantidade : quantidade / 60
    atual.custoTotalUsd += custo
    if (["whatsapp_resposta_ia", "resumo_conversa_ia"].includes(uso.recurso)) {
      atual.custoTextoUsd += custo
      custoTextoGlobalUsd += custo
    }
    if (uso.recurso === "transcricao_audio") {
      atual.minutosTranscritos += minutos
      atual.custoTranscricaoUsd += custo
      audioGlobal.minutosTranscritos += minutos
      audioGlobal.custoTranscricaoUsd += custo
    }
    if (uso.recurso === "sintese_audio") {
      atual.minutosSintetizados += minutos
      atual.custoSinteseUsd += custo
      audioGlobal.minutosSintetizados += minutos
      audioGlobal.custoSinteseUsd += custo
    }
    if (uso.recurso === "voz_live") {
      atual.minutosVoz += minutos
    }
    consumoPorWorkspace.set(uso.workspace_id, atual)
  }

  return NextResponse.json({
    settings: {
      provider: configIA.provider,
      baseUrl: configIA.baseUrl,
      modelDefault: configIA.modeloPadrao,
      modelFast: configIA.modeloRapido,
      modelReasoning: configIA.modeloRaciocinio,
      apiKeyConfigured: Boolean(configIA.apiKey),
      apiKeyHint: settings.data?.ai_api_key_hint ?? null,
      keySource: configIA.origemChave,
      globalMonthlyLimitUsd: configIA.limiteGlobalUsd,
      automationEnabled: configIA.automacaoAtiva,
      transcriptionProvider: configIA.transcricaoProvider,
      transcriptionModel: configIA.transcricaoModelo,
      transcriptionCostPerMinUsd: configIA.transcricaoCustoMinUsd,
      ttsProvider: configIA.ttsProvider,
      ttsModel: configIA.ttsModelo,
      ttsCostPerMinUsd: configIA.ttsCustoMinUsd,
      voiceCatalog: configIA.vozes,
      updatedAt: settings.data?.updated_at ?? null,
    },
    usage: {
      textCostMonthUsd: custoTextoGlobalUsd,
      audio: audioGlobal,
    },
    plans: planos.data ?? [],
    onboardingAlerts: (onboarding.data ?? []).map((item) => ({
      workspace_id: item.workspace_id,
      workspace:
        (workspaces.data ?? []).find((w) => w.id === item.workspace_id)?.nome ??
        item.workspace_id,
      started_at: item.started_at,
      company_segment: item.company_segment,
      steps: item.steps,
      assisted: item.assisted,
    })),
    workspaces: (workspaces.data ?? []).map((workspace) => {
      const config = mapaSettings.get(workspace.id)
      const consumo = consumoPorWorkspace.get(workspace.id) ?? {
        custoTextoUsd: 0,
        minutosVoz: 0,
        custoTotalUsd: 0,
        minutosTranscritos: 0,
        custoTranscricaoUsd: 0,
        minutosSintetizados: 0,
        custoSinteseUsd: 0,
      }
      return {
        id: workspace.id,
        nome: workspace.nome,
        ownerEmail: emailResponsavelPorWorkspace.get(workspace.id) ?? null,
        createdAt: workspace.created_at,
        monthlyAiCostUsd:
          config?.monthly_ai_cost_usd ?? 25,
        monthlyVoiceMinutes: config?.monthly_voice_minutes ?? 60,
        monthlyMessages: config?.monthly_messages ?? 500,
        recordingRetentionDays: config?.recording_retention_days ?? 30,
        timezone: config?.timezone ?? "America/Sao_Paulo",
        spentTextUsd: consumo.custoTextoUsd,
        spentVoiceMinutes: consumo.minutosVoz,
        spentTotalUsd: consumo.custoTotalUsd,
        transcribedMinutes: consumo.minutosTranscritos,
        transcriptionCostUsd: consumo.custoTranscricaoUsd,
        synthesizedMinutes: consumo.minutosSintetizados,
        synthesisCostUsd: consumo.custoSinteseUsd,
        subscription: (() => {
          const sub = (assinaturas.data ?? []).find(
            (item) => item.workspace_id === workspace.id
          )
          if (!sub) return null
          const desde = new Date(sub.current_period_start).getTime()
          return {
            ...sub,
            aiConversationsUsed: (usoIA.data ?? []).filter(
              (item) =>
                item.workspace_id === workspace.id &&
                new Date(item.counted_at).getTime() >= desde
            ).length,
          }
        })(),
      }
    }),
    audit: auditoria.data ?? [],
  })
}

export async function PUT(request: Request) {
  const auth = await autenticarDono()
  if (auth.erro) return auth.erro
  const { user, admin } = auth

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const provider = String(body.provider ?? "").trim().slice(0, 40)
  const baseUrlRaw = String(body.baseUrl ?? "").trim()
  const modelDefault = String(body.modelDefault ?? "").trim().slice(0, 200)
  const modelFast = String(body.modelFast ?? "").trim().slice(0, 200)
  const modelReasoning = String(body.modelReasoning ?? "").trim().slice(0, 200)
  const globalLimit = Number(body.globalMonthlyLimitUsd)
  const automationEnabled = Boolean(body.automationEnabled)
  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : ""
  const removeApiKey = Boolean(body.removeApiKey)

  if (!provider || !/^[a-z0-9_-]+$/i.test(provider)) {
    return NextResponse.json({ erro: "Provedor de IA inválido." }, { status: 400 })
  }
  let baseUrl = ""
  try {
    const parsed = new URL(baseUrlRaw)
    if (!["https:", "http:"].includes(parsed.protocol)) throw new Error("protocolo")
    if (parsed.username || parsed.password) throw new Error("credenciais na URL")
    baseUrl = baseUrlRaw.replace(/\/$/, "")
  } catch {
    return NextResponse.json(
      { erro: "Informe uma URL de API válida (https://...)." },
      { status: 400 }
    )
  }
  if (!modelDefault || !modelFast || !modelReasoning) {
    return NextResponse.json(
      { erro: "Informe os modelos padrão, rápido e de raciocínio." },
      { status: 400 }
    )
  }
  if (!Number.isFinite(globalLimit) || globalLimit < 0 || globalLimit > 1000000) {
    return NextResponse.json(
      { erro: "Teto mensal global inválido." },
      { status: 400 }
    )
  }
  if (apiKey.length > 1000) {
    return NextResponse.json({ erro: "Chave de API inválida." }, { status: 400 })
  }

  const textoValido = (valor: unknown, limite = 120) =>
    typeof valor === "string" ? valor.trim().slice(0, limite) : ""
  const transcriptionProvider = textoValido(body.transcriptionProvider, 40)
  const transcriptionModel = textoValido(body.transcriptionModel, 200)
  const ttsProvider = textoValido(body.ttsProvider, 40)
  const ttsModel = textoValido(body.ttsModel, 200)
  const custoValido = (valor: unknown) => {
    const numero = Number(valor)
    return Number.isFinite(numero) && numero >= 0 && numero <= 100 ? numero : null
  }
  const transcriptionCost =
    body.transcriptionCostPerMinUsd === undefined
      ? null
      : custoValido(body.transcriptionCostPerMinUsd)
  const ttsCost =
    body.ttsCostPerMinUsd === undefined ? null : custoValido(body.ttsCostPerMinUsd)
  if (
    (body.transcriptionProvider !== undefined && !transcriptionProvider) ||
    (body.transcriptionModel !== undefined && !transcriptionModel) ||
    (body.ttsProvider !== undefined && !ttsProvider) ||
    (body.ttsModel !== undefined && !ttsModel) ||
    (body.transcriptionCostPerMinUsd !== undefined && transcriptionCost === null) ||
    (body.ttsCostPerMinUsd !== undefined && ttsCost === null)
  ) {
    return NextResponse.json(
      { erro: "Configuração de áudio inválida (provedor, modelo e custo/min)." },
      { status: 400 }
    )
  }

  const patch: {
    ai_provider: string
    ai_base_url: string
    ai_model_default: string
    ai_model_fast: string
    ai_model_reasoning: string
    ai_global_monthly_limit_usd: number
    ai_automation_enabled: boolean
    updated_by: string
    updated_at: string
    ai_api_key_ciphertext?: string | null
    ai_api_key_hint?: string | null
    transcription_provider?: string
    transcription_model?: string
    transcription_cost_per_min_usd?: number
    tts_provider?: string
    tts_model?: string
    tts_cost_per_min_usd?: number
  } = {
    ai_provider: provider.toLowerCase(),
    ai_base_url: baseUrl,
    ai_model_default: modelDefault,
    ai_model_fast: modelFast,
    ai_model_reasoning: modelReasoning,
    ai_global_monthly_limit_usd: globalLimit,
    ai_automation_enabled: automationEnabled,
    updated_by: user.id,
    updated_at: new Date().toISOString(),
  }

  if (transcriptionProvider) patch.transcription_provider = transcriptionProvider.toLowerCase()
  if (transcriptionModel) patch.transcription_model = transcriptionModel
  if (transcriptionCost !== null) patch.transcription_cost_per_min_usd = transcriptionCost
  if (ttsProvider) patch.tts_provider = ttsProvider.toLowerCase()
  if (ttsModel) patch.tts_model = ttsModel
  if (ttsCost !== null) patch.tts_cost_per_min_usd = ttsCost

  if (apiKey) {
    try {
      patch.ai_api_key_ciphertext = criptografarSegredo(apiKey)
      patch.ai_api_key_hint = apiKey.slice(-4)
    } catch (erro) {
      return NextResponse.json(
        {
          erro:
            erro instanceof Error
              ? erro.message
              : "Falha ao criptografar a chave de API.",
        },
        { status: 500 }
      )
    }
  } else if (removeApiKey) {
    patch.ai_api_key_ciphertext = null
    patch.ai_api_key_hint = null
  }

  const { error } = await admin
    .from("platform_settings")
    .upsert({ id: true, ...patch }, { onConflict: "id" })
  if (error) {
    console.error("[platform/settings] falha ao salvar:", error.message)
    return NextResponse.json(
      { erro: "Não foi possível salvar as configurações da plataforma." },
      { status: 500 }
    )
  }

  await admin.from("platform_audit_log").insert({
    ator: user.id,
    acao: "atualizar_configuracao_ia",
    detalhe: {
      provider: patch.ai_provider,
      base_url: patch.ai_base_url,
      model_default: modelDefault,
      model_fast: modelFast,
      model_reasoning: modelReasoning,
      global_limit_usd: globalLimit,
      automation_enabled: automationEnabled,
      chave_atualizada: Boolean(apiKey),
      chave_removida: !apiKey && removeApiKey,
      ...(transcriptionProvider ? { transcription_provider: transcriptionProvider } : {}),
      ...(transcriptionModel ? { transcription_model: transcriptionModel } : {}),
      ...(transcriptionCost !== null
        ? { transcription_cost_per_min_usd: transcriptionCost }
        : {}),
      ...(ttsProvider ? { tts_provider: ttsProvider } : {}),
      ...(ttsModel ? { tts_model: ttsModel } : {}),
      ...(ttsCost !== null ? { tts_cost_per_min_usd: ttsCost } : {}),
    } as Json,
  })

  return NextResponse.json({ ok: true })
}
