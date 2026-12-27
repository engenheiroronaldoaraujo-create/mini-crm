import type { Database, Json } from "@/lib/supabase/database.types"

type LeadUpdate = Database["public"]["Tables"]["leads"]["Update"]
import { gravarAuditoriaAgente } from "../audit"
import type { ToolExecutionParams, ToolExecutionResult } from "../types"
import type { z } from "zod"
import type { resumirTranscreverSchema } from "./schemas"

type Argumentos = z.infer<typeof resumirTranscreverSchema>

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function executarResumirETranscrever(
  params: ToolExecutionParams,
  args: Argumentos
): Promise<ToolExecutionResult> {
  if (!params.leadId) {
    return { ok: false, erro: "Lead obrigatório para salvar resumo." }
  }

  const resumo = args.resumo?.trim() || null
  const transcricao = args.transcricao?.trim() || null
  if (!resumo && !transcricao) {
    return { ok: false, erro: "Informe ao menos resumo ou transcricao." }
  }

  const { data: lead } = await params.supabase
    .from("leads")
    .select("id, name, last_contact_channel")
    .eq("id", params.leadId)
    .eq("workspace_id", params.workspaceId)
    .maybeSingle()
  if (!lead) {
    return { ok: false, erro: "Lead não encontrado no workspace." }
  }

  const patch: LeadUpdate = {}
  if (resumo) {
    // Dual-write V1: mantém ai_summary em paralelo a last_ai_summary.
    patch.last_ai_summary = resumo
    patch.ai_summary = resumo
  }
  if (args.canal) {
    patch.last_contact_channel = args.canal
  }
  if (Object.keys(patch).length > 0) {
    const { error } = await params.supabase
      .from("leads")
      .update(patch)
      .eq("id", params.leadId)
      .eq("workspace_id", params.workspaceId)
    if (error) {
      await gravarAuditoriaAgente(params.supabase, {
        workspaceId: params.workspaceId,
        leadId: params.leadId,
        actorType: "ai",
        action: "tool_failed",
        reason: "Falha ao salvar resumo no lead.",
        payload: { tool: "resumir_e_transcrever", erro: error.message },
      })
      return { ok: false, erro: error.message }
    }
  }

  // Registra transcrição em call_transcriptions quando houver ligação válida.
  if (transcricao && args.call_id && UUID_RE.test(args.call_id)) {
    const { data: chamada } = await params.supabase
      .from("call_records")
      .select("id")
      .eq("id", args.call_id)
      .eq("workspace_id", params.workspaceId)
      .maybeSingle()
    if (chamada) {
      const { data: existente } = await params.supabase
        .from("call_transcriptions")
        .select("id")
        .eq("workspace_id", params.workspaceId)
        .eq("call_id", chamada.id)
        .eq("texto", transcricao)
        .maybeSingle()
      if (!existente) {
        await params.supabase.from("call_transcriptions").insert({
          workspace_id: params.workspaceId,
          call_id: chamada.id,
          quem: "sistema",
          texto: transcricao,
        })
      }
    }
  }

  // Timeline do lead (interactions).
  const linhas: string[] = []
  if (args.call_id) {
    linhas.push(
      `Ligação IA${args.resultado ? ` — ${args.resultado}` : ""}`
    )
  }
  if (resumo) linhas.push(`Resumo IA: ${resumo}`)
  if (!resumo && transcricao) {
    linhas.push(`Transcrição IA: ${transcricao.slice(0, 800)}`)
  }
  if (linhas.length > 0) {
    await params.supabase.from("interactions").insert({
      lead_id: params.leadId,
      type: args.call_id ? "call" : "note",
      content: linhas.join("\n").slice(0, 4000),
    })
  }

  const payload: Json = {
    tem_resumo: Boolean(resumo),
    tem_transcricao: Boolean(transcricao),
    call_id: args.call_id ?? null,
    resultado: args.resultado ?? null,
    canal: args.canal ?? lead.last_contact_channel ?? null,
    event_key: params.eventKey,
  }
  await gravarAuditoriaAgente(params.supabase, {
    workspaceId: params.workspaceId,
    leadId: params.leadId,
    actorType: "ai",
    action: "summary_saved",
    reason:
      args.reason ||
      args.resultado ||
      (args.call_id
        ? "Resumo/transcrição de ligação salvo pela IA."
        : "Resumo de conversa salvo pela IA."),
    payload,
  })

  return {
    ok: true,
    resultado: {
      lead_id: params.leadId,
      resumo_salvo: Boolean(resumo),
      transcricao_salva: Boolean(transcricao),
      canal: args.canal ?? null,
    },
  }
}
