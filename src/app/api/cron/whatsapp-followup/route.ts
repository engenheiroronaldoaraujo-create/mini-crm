import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { enviarTextoWhatsApp, evolutionConfigurada } from "@/lib/whatsapp/evolution"
import { contatoEstaSuprimido } from "@/lib/server/optout"
import { dentroDoHorario, verificarLimiteMensagens } from "@/lib/server/quota"
import {
  obterConfigFollowUp,
  textoFollowUp,
  type ConfigFollowUp,
} from "@/lib/server/followup"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const LIMITE_POR_EXECUCAO = 50

/**
 * Follow-up automático simples para conversas WhatsApp sem resposta.
 * Vercel Cron a cada 10 min, protegido por CRON_SECRET.
 * Respeita opt-out, franquia de mensagens, horário comercial e tentativas máximas.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ erro: "CRON_SECRET não configurado." }, { status: 503 })
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 })
  }
  if (!evolutionConfigurada()) {
    return NextResponse.json({ ignorado: "Evolution não configurada." })
  }
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ erro: "Servidor sem credenciais." }, { status: 503 })
  }

  const [{ data: plataforma }, { data: settings }] = await Promise.all([
    admin
      .from("platform_settings")
      .select("ai_automation_enabled")
      .eq("id", true)
      .maybeSingle(),
    admin
      .from("workspace_settings")
      .select("workspace_id, followup_enabled")
      .eq("followup_enabled", true),
  ])

  if (plataforma?.ai_automation_enabled === false) {
    return NextResponse.json({ ignorado: "Automações desativadas na plataforma." })
  }

  let enviados = 0
  let falhas = 0
  const agora = new Date()
  const agoraISO = agora.toISOString()

  for (const item of settings ?? []) {
    if (enviados + falhas >= LIMITE_POR_EXECUCAO) break
    const workspaceId = item.workspace_id
    const config: ConfigFollowUp = await obterConfigFollowUp(admin, workspaceId)
    if (!config.enabled) continue
    if (
      config.business_hours_only &&
      !dentroDoHorario("09:00", "18:00", config.timezone, agora)
    ) {
      continue
    }

    const { data: instancia } = await admin
      .from("whatsapp_instances")
      .select("instancia")
      .eq("workspace_id", workspaceId)
      .eq("ativo", true)
      .eq("connection_status", "connected")
      .eq("webhook_configured", true)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle()
    if (!instancia?.instancia) continue

    const { data: conversas } = await admin
      .from("conversations")
      .select("id, contato, lead_id, followup_attempts")
      .eq("workspace_id", workspaceId)
      .eq("canal", "whatsapp")
      .eq("status", "aberta")
      .eq("responsavel", "ai")
      .eq("followup_stopped", false)
      .lt("followup_attempts", config.max_attempts)
      .lte("followup_next_at", agoraISO)
      .limit(LIMITE_POR_EXECUCAO - enviados - falhas)

    for (const conversa of conversas ?? []) {
      if (enviados + falhas >= LIMITE_POR_EXECUCAO) break
      try {
        const limite = await verificarLimiteMensagens(admin, workspaceId)
        if (!limite.permitido) break
        if (
          await contatoEstaSuprimido(
            admin,
            workspaceId,
            "whatsapp",
            conversa.contato
          )
        ) {
          await admin
            .from("conversations")
            .update({ followup_stopped: true, followup_next_at: null })
            .eq("id", conversa.id)
            .eq("workspace_id", workspaceId)
          continue
        }

        let nomeLead: string | null = null
        if (conversa.lead_id) {
          const { data: lead } = await admin
            .from("leads")
            .select("name, ai_mode")
            .eq("id", conversa.lead_id)
            .eq("workspace_id", workspaceId)
            .maybeSingle()
          if (lead && lead.ai_mode !== "active") {
            await admin
              .from("conversations")
              .update({ followup_stopped: true, followup_next_at: null })
              .eq("id", conversa.id)
              .eq("workspace_id", workspaceId)
            continue
          }
          nomeLead = lead?.name ?? null
        }
        const texto = textoFollowUp(config.template, nomeLead).slice(0, 4000)
        if (!texto) throw new Error("Template de follow-up vazio")

        const { data: registro, error: erroRegistro } = await admin
          .from("conversation_messages")
          .insert({
            workspace_id: workspaceId,
            conversation_id: conversa.id,
            message_id: crypto.randomUUID(),
            direcao: "saida",
            tipo: "texto",
            conteudo: texto,
            delivery_status: "pending",
          })
          .select("id")
          .single()
        if (erroRegistro || !registro) throw erroRegistro || new Error("Falha ao registrar")

        const messageId = await enviarTextoWhatsApp(
          instancia.instancia,
          conversa.contato,
          texto
        )
        await admin
          .from("conversation_messages")
          .update({
            message_id: messageId,
            delivery_status: "sent",
            delivery_error: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", registro.id)
          .eq("workspace_id", workspaceId)

        const tentativa = Number(conversa.followup_attempts || 0) + 1
        const esgotou = tentativa >= config.max_attempts
        await admin
          .from("conversations")
          .update({
            followup_attempts: tentativa,
            followup_next_at: esgotou
              ? null
              : new Date(
                  agora.getTime() + config.interval_hours * 3600000
                ).toISOString(),
            followup_stopped: esgotou,
          })
          .eq("id", conversa.id)
          .eq("workspace_id", workspaceId)
        enviados++
      } catch (erro) {
        falhas++
        console.error("[cron/whatsapp-followup] falha:", erro)
      }
    }
  }

  return NextResponse.json({ enviados, falhas })
}
