import { buscarSlotsDisponiveis } from "@/lib/server/agenda"
import { gravarAuditoriaAgente } from "../audit"
import type { ToolExecutionParams, ToolExecutionResult } from "../types"
import type { z } from "zod"
import type { agendarReuniaoSchema } from "./schemas"

type Argumentos = z.infer<typeof agendarReuniaoSchema>

export async function executarAgendarReuniao(
  params: ToolExecutionParams,
  args: Argumentos
): Promise<ToolExecutionResult> {
  if (!params.leadId) {
    return { ok: false, erro: "Lead obrigatório para agendar reunião." }
  }

  const inicio = new Date(args.inicio)
  if (Number.isNaN(inicio.getTime())) {
    return { ok: false, erro: "Data/hora inválida." }
  }

  const { data: lead } = await params.supabase
    .from("leads")
    .select("id, name, company")
    .eq("id", params.leadId)
    .eq("workspace_id", params.workspaceId)
    .maybeSingle()
  if (!lead) {
    return { ok: false, erro: "Lead não encontrado no workspace." }
  }

  // Idempotência: se já existe reunião ativa do lead nesse horário, devolve
  // a mesma antes de consultar os slots (o próprio agendamento ocuparia o slot).
  const inicioIso = inicio.toISOString()
  const { data: existente } = await params.supabase
    .from("appointments")
    .select("id, start_at, end_at, status")
    .eq("workspace_id", params.workspaceId)
    .eq("lead_id", params.leadId)
    .eq("start_at", inicioIso)
    .neq("status", "cancelado")
    .maybeSingle()
  if (existente) {
    const label = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(existente.start_at))
    await gravarAuditoriaAgente(params.supabase, {
      workspaceId: params.workspaceId,
      leadId: params.leadId,
      actorType: "ai",
      action: "meeting_scheduled",
      reason:
        args.reason ||
        `Reunião já existente para ${label}; chamada idempotente.`,
      payload: {
        appointment_id: existente.id,
        start_at: existente.start_at,
        end_at: existente.end_at,
        label,
        ja_existia: true,
        event_key: params.eventKey,
      },
    })
    return {
      ok: true,
      resultado: {
        appointment_id: existente.id,
        start_at: existente.start_at,
        end_at: existente.end_at,
        label,
        ja_existia: true,
      },
    }
  }

  // Consulta disponibilidade real (calendar_availability - appointments),
  // sempre no fuso America/Sao_Paulo.
  const slots = await buscarSlotsDisponiveis(params.workspaceId, {
    limite: 200,
    dias: 30,
  })
  const slot = slots.find((item) => item.inicio === inicioIso)
  if (!slot) {
    await gravarAuditoriaAgente(params.supabase, {
      workspaceId: params.workspaceId,
      leadId: params.leadId,
      actorType: "ai",
      action: "tool_failed",
      reason: "Horário solicitado não está livre na agenda.",
      payload: {
        tool: "agendar_reuniao",
        inicio_solicitado: args.inicio,
      },
    })
    return {
      ok: false,
      erro:
        "Horário indisponível. Escolha um dos horários reais da agenda e confirme com o contato.",
    }
  }

  const fim = args.duracao_minutos
    ? new Date(
        inicio.getTime() + args.duracao_minutos * 60000
      ).toISOString()
    : slot.fim
  if (fim <= slot.inicio || new Date(fim).getTime() > new Date(slot.fim).getTime()) {
    return { ok: false, erro: "Duração inválida para o slot disponível." }
  }

  const { data: criado, error } = await params.supabase
    .from("appointments")
    .insert({
      workspace_id: params.workspaceId,
      lead_id: params.leadId,
      title:
        args.titulo?.trim() ||
        `Apresentação — ${lead.name || lead.company || "Lead"}`,
      start_at: slot.inicio,
      end_at: fim,
      status: "agendado",
    })
    .select("id, start_at, end_at")
    .single()
  if (error || !criado) {
    await gravarAuditoriaAgente(params.supabase, {
      workspaceId: params.workspaceId,
      leadId: params.leadId,
      actorType: "ai",
      action: "tool_failed",
      reason: "Falha ao reservar horário na agenda.",
      payload: {
        tool: "agendar_reuniao",
        erro: error?.message ?? "sem retorno",
        start_at: slot.inicio,
      },
    })
    return {
      ok: false,
      erro: error?.message || "Não foi possível agendar o horário.",
    }
  }

  await params.supabase
    .from("leads")
    .update({ ai_next_action: "Apresentação agendada" })
    .eq("id", params.leadId)
    .eq("workspace_id", params.workspaceId)

  await gravarAuditoriaAgente(params.supabase, {
    workspaceId: params.workspaceId,
    leadId: params.leadId,
    actorType: "ai",
    action: "meeting_scheduled",
    reason:
      args.reason || `Reunião agendada pela IA para ${slot.label}.`,
    payload: {
      appointment_id: criado.id,
      start_at: criado.start_at,
      end_at: criado.end_at,
      label: slot.label,
      event_key: params.eventKey,
    },
  })

  return {
    ok: true,
    resultado: {
      appointment_id: criado.id,
      start_at: criado.start_at,
      end_at: criado.end_at,
      label: slot.label,
    },
  }
}
