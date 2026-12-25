import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { caminhoDoWorkspace } from "@/lib/server/audio-storage"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * Job diário (Vercel Cron): exclui arquivos de áudio do WhatsApp vencidos
 * pela retenção do workspace (teto do plano), mantendo a transcrição.
 * Protegido por CRON_SECRET — sem ele, o endpoint fica fechado (503).
 * Logs só com metadados e contadores, nunca conteúdo/transcrições.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ erro: "CRON_SECRET não configurado." }, { status: 503 })
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 })
  }

  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ erro: "Servidor sem credenciais." }, { status: 503 })
  }

  const [{ data: settings }, { data: subs }, { data: planos }] = await Promise.all([
    admin.from("workspace_settings").select("workspace_id, recording_retention_days"),
    admin.from("workspace_subscriptions").select("workspace_id, plan_slug"),
    admin.from("plan_catalog").select("slug, recording_retention_days"),
  ])

  const tetoPorPlano = new Map(
    (planos ?? []).map((plano) => [plano.slug, Number(plano.recording_retention_days || 0)])
  )
  const planoPorWorkspace = new Map(
    (subs ?? []).map((sub) => [sub.workspace_id, sub.plan_slug])
  )

  let totalArquivos = 0
  const detalhes: Array<{ workspace_id: string; dias: number; arquivos: number }> = []

  for (const config of settings ?? []) {
    const teto = tetoPorPlano.get(planoPorWorkspace.get(config.workspace_id) ?? "") ?? 0
    const desejado = Math.max(1, Number(config.recording_retention_days || 30))
    const dias = teto > 0 ? Math.min(desejado, teto) : desejado
    const corte = new Date(Date.now() - dias * 24 * 60 * 60 * 1000).toISOString()

    const { data: vencidos } = await admin
      .from("conversation_messages")
      .select("id, midia_url")
      .eq("workspace_id", config.workspace_id)
      .eq("tipo", "audio")
      .not("midia_url", "is", null)
      .lt("created_at", corte)
      .limit(500)

    if (!vencidos?.length) continue
    const caminhos = vencidos
      .map((item) => item.midia_url as string)
      .filter((caminho) => caminhoDoWorkspace(caminho, config.workspace_id))
    if (!caminhos.length) continue

    const { error: erroRemocao } = await admin.storage
      .from("whatsapp-audio")
      .remove(caminhos)
    if (erroRemocao) {
      console.error("[audio-retention] falha ao remover arquivos:", erroRemocao.message)
      continue
    }

    const ids = vencidos.map((item) => item.id)
    const { error: erroLimpeza } = await admin
      .from("conversation_messages")
      .update({ midia_url: null })
      .in("id", ids)
      .eq("workspace_id", config.workspace_id)
    if (erroLimpeza) {
      console.error("[audio-retention] falha ao limpar midia_url:", erroLimpeza.message)
      continue
    }

    totalArquivos += caminhos.length
    detalhes.push({ workspace_id: config.workspace_id, dias, arquivos: caminhos.length })
    await admin.from("audit_log").insert({
      workspace_id: config.workspace_id,
      acao: "audio_expirado_retencao",
      entidade: "conversation_message",
      detalhe: { quantidade: caminhos.length, retencao_dias: dias },
    })
  }

  return NextResponse.json({ ok: true, arquivosExcluidos: totalArquivos, porWorkspace: detalhes })
}
