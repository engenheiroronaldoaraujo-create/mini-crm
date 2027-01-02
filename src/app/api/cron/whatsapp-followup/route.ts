import { NextResponse } from "next/server"
import type { SupabaseClient } from "@supabase/supabase-js"
import { createAdminClient } from "@/lib/supabase/admin"
import { enviarTextoWhatsApp, evolutionConfigurada } from "@/lib/whatsapp/evolution"
import { contatoEstaSuprimido } from "@/lib/server/optout"
import { dentroDoHorario, verificarLimiteMensagens } from "@/lib/server/quota"
import {
  obterConfigFollowUp,
  registrarEventoFollowUp,
  textoFollowUp,
  type ConfigFollowUp,
} from "@/lib/server/followup"
import type { Database } from "@/lib/supabase/database.types"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const LIMITE_POR_EXECUCAO = 50
const LOCK_MINUTOS = 10

interface LeadFollowUpRow {
  id: string
  workspace_id: string
  lead_id: string
  status: "ativo" | "pausado" | "concluido" | "cancelado"
  attempts: number
  next_attempt_at: string | null
  last_error: string | null
  paused_reason: string | null
}

interface InscricaoProcessada extends LeadFollowUpRow {
  configMaxAttempts: number
  configIntervalHours: number
}

interface LeadRow {
  id: string
  workspace_id: string | null
  name: string | null
  phone: string | null
  status: string
  ai_mode: string | null
}

interface ConversaRow {
  id: string
  lead_id: string | null
  contato: string
  instancia: string | null
  status: string
  responsavel: string
}

type ResultadoAvaliacao =
  | { ok: true; lead: LeadRow; conversa: ConversaRow | null }
  | { ok: false; motivo: string; cancelar?: boolean }

function numeroWhatsApp(telefone: string | null | undefined): string {
  let digitos = (telefone ?? "").replace(/\D/g, "")
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`
  return digitos
}

async function avaliarCondicoes(
  admin: SupabaseClient<Database>,
  workspaceId: string,
  leadId: string
): Promise<ResultadoAvaliacao> {
  const { data: leadData } = await admin
    .from("leads")
    .select("id, workspace_id, name, phone, status, ai_mode")
    .eq("id", leadId)
    .eq("workspace_id", workspaceId)
    .maybeSingle()
  const lead = leadData as unknown as LeadRow | null

  if (!lead) {
    return { ok: false, motivo: "Lead não encontrado.", cancelar: true }
  }
  if (lead.status !== "followup") {
    return {
      ok: false,
      motivo: "Lead fora do estágio Follow-up Automático.",
      cancelar: true,
    }
  }
  if (lead.ai_mode && lead.ai_mode !== "active") {
    return { ok: false, motivo: "Aguardando: IA do lead não está ativa." }
  }

  const { data: conversaData } = await admin
    .from("conversations")
    .select("id, lead_id, contato, instancia, status, responsavel")
    .eq("workspace_id", workspaceId)
    .eq("lead_id", leadId)
    .eq("canal", "whatsapp")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  const conversa = conversaData as unknown as ConversaRow | null

  if (conversa?.status === "aberta" && conversa.responsavel !== "ai") {
    return { ok: false, motivo: "Aguardando: atendimento humano na conversa." }
  }
  if (conversa?.status === "pendente") {
    return { ok: false, motivo: "Aguardando: conversa pendente de atendimento." }
  }

  return { ok: true, lead, conversa }
}

/**
 * Follow-up automático por estágio do funil.
 * Leads entram no fluxo ao serem movidos para o estágio "followup" e saem
 * automaticamente ao deixá-lo. Vercel Cron a cada 10 min, protegido por
 * CRON_SECRET. Respeita opt-out, franquia, horário comercial e tentativas.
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
  let pausados = 0
  let concluidos = 0
  let cancelados = 0
  const agora = new Date()
  const agoraISO = agora.toISOString()

  async function registrarFalha(inscricao: InscricaoProcessada, erro: unknown) {
    const mensagem =
      erro instanceof Error ? erro.message.slice(0, 500) : "Falha desconhecida no envio."
    const tentativa = Number(inscricao.attempts || 0) + 1
    const esgotou = tentativa >= inscricao.configMaxAttempts
    const proxima = esgotou
      ? null
      : new Date(
          agora.getTime() + inscricao.configIntervalHours * 3600000
        ).toISOString()

    await admin!
      .from("lead_followups")
      .update({
        status: esgotou ? "concluido" : "ativo",
        attempts: tentativa,
        next_attempt_at: proxima,
        paused_reason: null,
        last_attempt_at: agoraISO,
        last_error: mensagem,
        updated_at: agoraISO,
      })
      .eq("id", inscricao.id)
      .eq("workspace_id", inscricao.workspace_id)

    await registrarEventoFollowUp(admin!, {
      workspaceId: inscricao.workspace_id,
      leadId: inscricao.lead_id,
      enrollmentId: inscricao.id,
      tipo: "tentativa_falha",
      detalhe: `Tentativa ${tentativa} de ${inscricao.configMaxAttempts} falhou: ${mensagem}`,
    })

    if (esgotou) {
      await registrarEventoFollowUp(admin!, {
        workspaceId: inscricao.workspace_id,
        leadId: inscricao.lead_id,
        enrollmentId: inscricao.id,
        tipo: "concluido",
        detalhe: `Follow-up concluído após ${tentativa} tentativa(s) com falha.`,
      })
      concluidos++
    }
    falhas++
  }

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

    const { data: instanciasData } = await admin
      .from("whatsapp_instances")
      .select("instancia, connection_status, webhook_configured")
      .eq("workspace_id", workspaceId)
      .eq("ativo", true)
      .eq("connection_status", "connected")
      .eq("webhook_configured", true)
      .order("created_at", { ascending: true })
    const instancias = (instanciasData ?? []) as { instancia: string }[]
    if (!instancias.length) continue

    // Retoma inscrições pausadas apenas por condição temporária (IA/humano).
    const { data: pausadasData } = await admin
      .from("lead_followups")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("status", "pausado")
      .like("paused_reason", "Aguardando:%")
      .limit(LIMITE_POR_EXECUCAO)
    for (const pausadaRaw of pausadasData ?? []) {
      const pausada = pausadaRaw as unknown as LeadFollowUpRow
      const avaliacao = await avaliarCondicoes(admin, workspaceId, pausada.lead_id)
      if (avaliacao.ok) {
        await admin
          .from("lead_followups")
          .update({
            status: "ativo",
            paused_reason: null,
            updated_at: agoraISO,
          })
          .eq("id", pausada.id)
          .eq("workspace_id", workspaceId)
        await registrarEventoFollowUp(admin, {
          workspaceId,
          leadId: pausada.lead_id,
          enrollmentId: pausada.id,
          tipo: "retomado",
          detalhe: "Condições normalizadas: follow-up retomado.",
        })
      } else if (avaliacao.cancelar) {
        await admin
          .from("lead_followups")
          .update({
            status: "cancelado",
            next_attempt_at: null,
            paused_reason: null,
            updated_at: agoraISO,
          })
          .eq("id", pausada.id)
          .eq("workspace_id", workspaceId)
        await registrarEventoFollowUp(admin, {
          workspaceId,
          leadId: pausada.lead_id,
          enrollmentId: pausada.id,
          tipo: "cancelado",
          detalhe: avaliacao.motivo,
        })
        cancelados++
      }
    }

    const { data: inscricoesData } = await admin
      .from("lead_followups")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("status", "ativo")
      .lte("next_attempt_at", agoraISO)
      .order("next_attempt_at", { ascending: true })
      .limit(LIMITE_POR_EXECUCAO - enviados - falhas)

    for (const inscricaoRaw of inscricoesData ?? []) {
      if (enviados + falhas >= LIMITE_POR_EXECUCAO) break
      const base = inscricaoRaw as unknown as LeadFollowUpRow
      const inscricao: InscricaoProcessada = {
        ...base,
        configMaxAttempts: config.max_attempts,
        configIntervalHours: config.interval_hours,
      }

      const avaliacao = await avaliarCondicoes(admin, workspaceId, inscricao.lead_id)
      if (!avaliacao.ok) {
        if (avaliacao.cancelar) {
          await admin
            .from("lead_followups")
            .update({
              status: "cancelado",
              next_attempt_at: null,
              paused_reason: null,
              updated_at: agoraISO,
            })
            .eq("id", inscricao.id)
            .eq("workspace_id", workspaceId)
          await registrarEventoFollowUp(admin, {
            workspaceId,
            leadId: inscricao.lead_id,
            enrollmentId: inscricao.id,
            tipo: "cancelado",
            detalhe: avaliacao.motivo,
          })
          cancelados++
        } else {
          await admin
            .from("lead_followups")
            .update({
              status: "pausado",
              paused_reason: avaliacao.motivo,
              updated_at: agoraISO,
            })
            .eq("id", inscricao.id)
            .eq("workspace_id", workspaceId)
          await registrarEventoFollowUp(admin, {
            workspaceId,
            leadId: inscricao.lead_id,
            enrollmentId: inscricao.id,
            tipo: "pausado",
            detalhe: avaliacao.motivo,
          })
          pausados++
        }
        continue
      }

      if (Number(inscricao.attempts || 0) >= config.max_attempts) {
        await admin
          .from("lead_followups")
          .update({
            status: "concluido",
            next_attempt_at: null,
            paused_reason: null,
            updated_at: agoraISO,
          })
          .eq("id", inscricao.id)
          .eq("workspace_id", workspaceId)
        await registrarEventoFollowUp(admin, {
          workspaceId,
          leadId: inscricao.lead_id,
          enrollmentId: inscricao.id,
          tipo: "concluido",
          detalhe: `Follow-up concluído após ${inscricao.attempts} tentativa(s).`,
        })
        concluidos++
        continue
      }

      const { lead, conversa } = avaliacao
      const contato =
        numeroWhatsApp(lead.phone) ||
        (conversa?.contato ?? "").replace(/\D/g, "")
      if (contato.length < 10) {
        await registrarFalha(
          inscricao,
          new Error("Lead sem telefone válido para WhatsApp.")
        )
        continue
      }

      if (
        await contatoEstaSuprimido(admin, workspaceId, "whatsapp", contato)
      ) {
        await admin
          .from("lead_followups")
          .update({
            status: "cancelado",
            next_attempt_at: null,
            paused_reason: null,
            updated_at: agoraISO,
          })
          .eq("id", inscricao.id)
          .eq("workspace_id", workspaceId)
        await registrarEventoFollowUp(admin, {
          workspaceId,
          leadId: inscricao.lead_id,
          enrollmentId: inscricao.id,
          tipo: "cancelado",
          detalhe: "Contato com opt-out: follow-up cancelado.",
        })
        cancelados++
        continue
      }

      const limite = await verificarLimiteMensagens(admin, workspaceId)
      if (!limite.permitido) break

      // Trava atômica da inscrição para evitar envio duplicado entre execuções.
      const lockAte = new Date(
        agora.getTime() + LOCK_MINUTOS * 60000
      ).toISOString()
      const { data: travada } = await admin
        .from("lead_followups")
        .update({ next_attempt_at: lockAte, updated_at: agoraISO })
        .eq("id", inscricao.id)
        .eq("workspace_id", workspaceId)
        .eq("status", "ativo")
        .lte("next_attempt_at", agoraISO)
        .select("id")
        .maybeSingle()
      if (!travada) continue

      let registroId: string | null = null
      try {
        const texto = textoFollowUp(config.template, lead.name).slice(0, 4000)
        if (!texto) throw new Error("Template de follow-up vazio.")

        const instancia =
          instancias.find((item) => item.instancia === conversa?.instancia)
            ?.instancia || instancias[0].instancia

        let conversaAtual = conversa
        if (conversaAtual) {
          if (
            conversaAtual.status !== "aberta" ||
            conversaAtual.responsavel !== "ai"
          ) {
            const { data: reaberta } = await admin
              .from("conversations")
              .update({
                status: "aberta",
                responsavel: "ai",
                lead_id: lead.id,
              })
              .eq("id", conversaAtual.id)
              .eq("workspace_id", workspaceId)
              .select("id, lead_id, contato, instancia, status, responsavel")
              .maybeSingle()
            if (reaberta) {
              conversaAtual = reaberta as unknown as ConversaRow
            }
          }
        } else {
          const { data: criada, error: erroConversa } = await admin
            .from("conversations")
            .insert({
              workspace_id: workspaceId,
              lead_id: lead.id,
              canal: "whatsapp",
              contato,
              instancia,
              status: "aberta",
              responsavel: "ai",
              followup_stopped: false,
            })
            .select("id, lead_id, contato, instancia, status, responsavel")
            .single()
          if (erroConversa || !criada) {
            throw erroConversa || new Error("Falha ao criar conversa do lead.")
          }
          conversaAtual = criada as unknown as ConversaRow
        }

        if (!conversaAtual) {
          throw new Error("Não foi possível preparar a conversa do lead.")
        }

        const instanciaEnvio =
          instancias.find((item) => item.instancia === conversaAtual?.instancia)
            ?.instancia || instancia

        const { data: registro, error: erroRegistro } = await admin
          .from("conversation_messages")
          .insert({
            workspace_id: workspaceId,
            conversation_id: conversaAtual.id,
            message_id: crypto.randomUUID(),
            direcao: "saida",
            tipo: "texto",
            conteudo: texto,
            delivery_status: "pending",
          })
          .select("id")
          .single()
        if (erroRegistro || !registro) {
          throw erroRegistro || new Error("Falha ao registrar mensagem.")
        }
        registroId = registro.id

        const messageId = await enviarTextoWhatsApp(
          instanciaEnvio,
          contato,
          texto
        )
        const enviadoEm = new Date().toISOString()
        await admin
          .from("conversation_messages")
          .update({
            message_id: messageId,
            delivery_status: "sent",
            delivery_error: null,
            updated_at: enviadoEm,
          })
          .eq("id", registro.id)
          .eq("workspace_id", workspaceId)
        await admin
          .from("conversations")
          .update({ updated_at: enviadoEm })
          .eq("id", conversaAtual.id)
          .eq("workspace_id", workspaceId)

        const tentativa = Number(inscricao.attempts || 0) + 1
        const esgotou = tentativa >= config.max_attempts
        await admin
          .from("lead_followups")
          .update({
            status: esgotou ? "concluido" : "ativo",
            attempts: tentativa,
            last_attempt_at: enviadoEm,
            last_error: null,
            paused_reason: null,
            next_attempt_at: esgotou
              ? null
              : new Date(
                  agora.getTime() + config.interval_hours * 3600000
                ).toISOString(),
            updated_at: enviadoEm,
          })
          .eq("id", inscricao.id)
          .eq("workspace_id", workspaceId)

        await registrarEventoFollowUp(admin, {
          workspaceId,
          leadId: inscricao.lead_id,
          enrollmentId: inscricao.id,
          tipo: "tentativa_enviada",
          detalhe: `Tentativa ${tentativa} de ${config.max_attempts} enviada.`,
        })
        if (esgotou) {
          await registrarEventoFollowUp(admin, {
            workspaceId,
            leadId: inscricao.lead_id,
            enrollmentId: inscricao.id,
            tipo: "concluido",
            detalhe: `Follow-up concluído após ${tentativa} tentativa(s) sem resposta.`,
          })
          concluidos++
        }
        enviados++
      } catch (erro) {
        if (registroId) {
          const mensagem =
            erro instanceof Error ? erro.message.slice(0, 500) : "Falha no envio."
          await admin
            .from("conversation_messages")
            .update({
              delivery_status: "failed",
              delivery_error: mensagem,
              updated_at: new Date().toISOString(),
            })
            .eq("id", registroId)
            .eq("workspace_id", workspaceId)
        }
        await registrarFalha(inscricao, erro)
      }
    }
  }

  return NextResponse.json({
    enviados,
    falhas,
    pausados,
    concluidos,
    cancelados,
  })
}
