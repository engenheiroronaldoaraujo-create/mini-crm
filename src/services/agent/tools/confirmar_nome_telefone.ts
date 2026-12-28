import { gravarAuditoriaDaFerramenta } from "./audit"
import type { ToolExecutionParams, ToolExecutionResult } from "../types"
import type { z } from "zod"
import type { confirmarNomeTelefoneSchema } from "./schemas"

type Argumentos = z.infer<typeof confirmarNomeTelefoneSchema>

export async function executarConfirmarNomeTelefone(
  params: ToolExecutionParams,
  args: Argumentos
): Promise<ToolExecutionResult> {
  if (!params.leadId) {
    return { ok: false, erro: "Lead obrigatório para confirmar nome e telefone." }
  }

  const nome = args.nome.trim()
  const telefoneDigitos = args.telefone.replace(/\D/g, "")
  if (nome.length < 2) {
    return { ok: false, erro: "Informe o nome completo do contato." }
  }
  if (telefoneDigitos.length < 10 || telefoneDigitos.length > 13) {
    return {
      ok: false,
      erro:
        "Telefone inválido. Confirme com o contato o número com DDD (10 ou 11 dígitos, ou 55 + DDD + número).",
    }
  }

  const { data: lead, error: erroLead } = await params.supabase
    .from("leads")
    .select("id, name, phone, whatsapp_lid, contact_confirmed")
    .eq("id", params.leadId)
    .eq("workspace_id", params.workspaceId)
    .maybeSingle()
  if (erroLead || !lead) {
    return { ok: false, erro: "Lead não encontrado no workspace." }
  }

  const phoneLast10 = telefoneDigitos.slice(-10)
  const { data: conflito } = await params.supabase
    .from("leads")
    .select("id, name")
    .eq("workspace_id", params.workspaceId)
    .eq("phone_last10", phoneLast10)
    .neq("id", params.leadId)
    .limit(1)
    .maybeSingle()
  if (conflito) {
    return {
      ok: false,
      erro: `Telefone já cadastrado no lead "${conflito.name}". Verifique duplicidade antes de salvar.`,
    }
  }

  const { error: erroUpdate } = await params.supabase
    .from("leads")
    .update({
      name: nome,
      phone: telefoneDigitos,
      contact_confirmed: true,
      contact_confirmed_at: new Date().toISOString(),
    })
    .eq("id", params.leadId)
    .eq("workspace_id", params.workspaceId)
  if (erroUpdate) {
    await gravarAuditoriaDaFerramenta(params, {
      action: "tool_failed",
      reason: "Falha ao salvar nome e telefone confirmados.",
      payload: { tool: "confirmar_nome_telefone", erro: erroUpdate.message },
    })
    return { ok: false, erro: erroUpdate.message }
  }

  await gravarAuditoriaDaFerramenta(params, {
    action: "contact_confirmed",
    reason:
      args.reason ||
      `Nome e telefone confirmados pelo contato: ${nome} — ${telefoneDigitos}.`,
    payload: {
      nome,
      telefone: telefoneDigitos,
      whatsapp_lid: lead.whatsapp_lid ?? null,
      event_key: params.eventKey,
    },
  })

  return {
    ok: true,
    resultado: {
      lead_id: params.leadId,
      nome,
      telefone: telefoneDigitos,
      contact_confirmed: true,
    },
  }
}
