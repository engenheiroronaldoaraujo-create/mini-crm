import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { obterContextoUsuario } from "@/lib/server/workspace"
import {
  estadoConexaoEvolution,
  evolutionConfigurada,
} from "@/lib/whatsapp/evolution"
import {
  LIMITE_CHATS_MAX,
  LIMITE_CHATS_PADRAO,
  LIMITE_MENSAGENS_MAX,
  LIMITE_MENSAGENS_PADRAO,
  PAGINA_CHATS_MAX,
  sincronizarHistoricoWhatsApp,
} from "@/lib/server/whatsapp-history-sync"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 60

function limitar(valor: unknown, padrao: number, maximo: number): number {
  const numero =
    typeof valor === "number"
      ? Math.floor(valor)
      : typeof valor === "string" && valor.trim()
        ? Math.floor(Number(valor))
        : Number.NaN
  if (!Number.isFinite(numero)) return padrao
  return Math.min(maximo, Math.max(1, numero))
}

/**
 * Importa conversas e mensagens já existentes na instância da Evolution.
 * Idempotente e sem efeitos colaterais (não responde, não dispara follow-up
 * nem handoff/opt-out).
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeGerenciar) {
    return NextResponse.json(
      { erro: "Somente proprietário ou administrador pode sincronizar o WhatsApp." },
      { status: 403 }
    )
  }
  if (!evolutionConfigurada()) {
    return NextResponse.json(
      { erro: "Evolution API não configurada no servidor." },
      { status: 503 }
    )
  }

  let corpo: {
    instancia?: string
    limiteChats?: number
    limiteMensagensPorChat?: number
    paginaChats?: number
  }
  try {
    corpo = await request.json()
  } catch {
    corpo = {}
  }
  const instancia = corpo.instancia?.trim() || ""
  if (!instancia) {
    return NextResponse.json({ erro: "Informe a instância." }, { status: 400 })
  }

  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json(
      { erro: "Servidor sem credenciais de serviço (SUPABASE_SERVICE_KEY)." },
      { status: 503 }
    )
  }

  const { data: registro } = await admin
    .from("whatsapp_instances")
    .select("id, workspace_id, instancia, ativo")
    .eq("workspace_id", contexto.workspaceId)
    .eq("instancia", instancia)
    .maybeSingle()
  if (!registro) {
    return NextResponse.json(
      { erro: "Instância não pertence a este workspace." },
      { status: 403 }
    )
  }
  if (!registro.ativo) {
    return NextResponse.json({ erro: "Instância inativa." }, { status: 409 })
  }

  let estado: "open" | "close" | "connecting"
  try {
    estado = await estadoConexaoEvolution(instancia)
  } catch (erro) {
    return NextResponse.json(
      {
        erro:
          erro instanceof Error
            ? erro.message
            : "Falha ao consultar a Evolution.",
      },
      { status: 502 }
    )
  }
  if (estado !== "open") {
    return NextResponse.json(
      { erro: "Conecte o WhatsApp (QR Code) antes de sincronizar o histórico." },
      { status: 409 }
    )
  }

  try {
    const resumo = await sincronizarHistoricoWhatsApp({
      supabase: admin,
      workspaceId: contexto.workspaceId,
      instancia,
      limiteChats: limitar(
        corpo.limiteChats,
        LIMITE_CHATS_PADRAO,
        LIMITE_CHATS_MAX
      ),
      limiteMensagensPorChat: limitar(
        corpo.limiteMensagensPorChat,
        LIMITE_MENSAGENS_PADRAO,
        LIMITE_MENSAGENS_MAX
      ),
      paginaChats: Math.min(
        PAGINA_CHATS_MAX,
        Math.max(0, Math.floor(Number(corpo.paginaChats) || 0))
      ),
    })
    const historySyncedAt = new Date().toISOString()
    await admin
      .from("whatsapp_instances")
      .update({ history_synced_at: historySyncedAt, updated_at: historySyncedAt })
      .eq("workspace_id", contexto.workspaceId)
      .eq("instancia", instancia)
    return NextResponse.json({
      ok: true,
      instancia,
      ...resumo,
      historySyncedAt,
    })
  } catch (erro) {
    return NextResponse.json(
      {
        erro:
          erro instanceof Error
            ? erro.message
            : "Falha ao sincronizar o histórico do WhatsApp.",
      },
      { status: 502 }
    )
  }
}
