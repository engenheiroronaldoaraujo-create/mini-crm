import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import {
  buscarQrCodeEvolution,
  criarInstanciaEvolution,
  deletarInstanciaEvolution,
  estadoConexaoEvolution,
  evolutionConfigurada,
  gerarNomeInstancia,
  obterWebhookEvolution,
  registrarWebhookEvolution,
  telefoneInstanciaEvolution,
} from "@/lib/whatsapp/evolution"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

async function autorizar() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) return { erro: "Não autenticado.", status: 401 } as const
  if (!contexto.podeGerenciar) {
    return {
      erro: "Somente proprietário ou administrador pode conectar o WhatsApp.",
      status: 403,
    } as const
  }
  if (!evolutionConfigurada()) {
    return {
      erro:
        "Evolution API não configurada no servidor (EVOLUTION_URL e EVOLUTION_API_KEY).",
      status: 503,
    } as const
  }
  return { supabase, contexto } as const
}

async function instanciaDoWorkspace(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string,
  instancia: string
) {
  const { data } = await supabase
    .from("whatsapp_instances")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("instancia", instancia)
    .maybeSingle()
  return data
}

/** Cria a instância, registra o webhook e devolve o QR Code para pareamento. */
export async function POST(request: Request) {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  const { supabase, contexto } = auth

  let corpo: { rotulo?: string; instancia?: string }
  try {
    corpo = await request.json()
  } catch {
    corpo = {}
  }

  let instancia = corpo.instancia?.trim() || ""
  let webhookConfigurado = false
  let webhookErro: string | null = null

  try {
    if (instancia) {
      const existente = await instanciaDoWorkspace(
        supabase,
        contexto.workspaceId,
        instancia
      )
      if (!existente) {
        return NextResponse.json(
          { erro: "Instância não pertence a este workspace." },
          { status: 403 }
        )
      }
      webhookConfigurado = Boolean(existente.webhook_configured)
    } else {
      instancia = gerarNomeInstancia(contexto.workspaceId)
      await criarInstanciaEvolution(instancia)
      const { error } = await supabase.from("whatsapp_instances").insert({
        workspace_id: contexto.workspaceId,
        instancia,
        rotulo: corpo.rotulo?.trim() || null,
        modo: "controlled",
        ativo: true,
        connection_status: "pending",
        qr_generated_at: new Date().toISOString(),
      })
      if (error) throw error
    }

    if (!webhookConfigurado) {
      try {
        await registrarWebhookEvolution(instancia, request.url)
        webhookConfigurado = true
        await supabase
          .from("whatsapp_instances")
          .update({ webhook_configured: true, updated_at: new Date().toISOString() })
          .eq("workspace_id", contexto.workspaceId)
          .eq("instancia", instancia)
      } catch (erro) {
        webhookErro =
          erro instanceof Error ? erro.message : "Falha ao registrar o webhook."
      }
    }

    const qr = await buscarQrCodeEvolution(instancia)
    if (qr.connected) {
      await supabase
        .from("whatsapp_instances")
        .update({
          connection_status: "connected",
          connected_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("workspace_id", contexto.workspaceId)
        .eq("instancia", instancia)
    } else {
      await supabase
        .from("whatsapp_instances")
        .update({
          qr_generated_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("workspace_id", contexto.workspaceId)
        .eq("instancia", instancia)
    }

    return NextResponse.json({
      instancia,
      qrcode: qr.qrcode,
      connected: qr.connected,
      webhookConfigurado,
      webhookErro,
      expiresInSeconds: 60,
    })
  } catch (erro) {
    return NextResponse.json(
      { erro: erro instanceof Error ? erro.message : "Falha ao conectar WhatsApp." },
      { status: 502 }
    )
  }
}

/** Consulta o estado da conexão; ?qrcode=1 renova o QR se ainda não conectou. */
export async function GET(request: Request) {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  const { supabase, contexto } = auth
  const url = new URL(request.url)
  const instancia = url.searchParams.get("instancia")?.trim() || ""
  const querQr = url.searchParams.get("qrcode") === "1"
  if (!instancia) {
    return NextResponse.json({ erro: "Informe a instância." }, { status: 400 })
  }
  const registro = await instanciaDoWorkspace(
    supabase,
    contexto.workspaceId,
    instancia
  )
  if (!registro) {
    return NextResponse.json(
      { erro: "Instância não pertence a este workspace." },
      { status: 403 }
    )
  }

  try {
    const estado = await estadoConexaoEvolution(instancia)
    if (estado === "open") {
      // Sempre confirma na Evolution ao conectar: se o webhook não estiver
      // ativo ou apontando para este app, registra novamente.
      const atual = await obterWebhookEvolution(instancia)
      const segredo = process.env.WHATSAPP_WEBHOOK_SECRET?.trim() || ""
      const origem =
        process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
        (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "") ||
        new URL(request.url).origin
      const urlEsperada = `${origem}/api/whatsapp/webhook?secret=${encodeURIComponent(segredo)}`
      let webhookConfigurado = Boolean(
        atual?.enabled && atual.url === urlEsperada
      )
      let webhookErro: string | null = null
      if (!webhookConfigurado) {
        try {
          await registrarWebhookEvolution(instancia, request.url)
          webhookConfigurado = true
        } catch (erro) {
          webhookErro =
            erro instanceof Error ? erro.message : "Falha ao registrar o webhook."
        }
      }
      const telefone = await telefoneInstanciaEvolution(instancia)
      await supabase
        .from("whatsapp_instances")
        .update({
          connection_status: "connected",
          phone_number: telefone,
          connected_at: new Date().toISOString(),
          webhook_configured: webhookConfigurado,
          updated_at: new Date().toISOString(),
        })
        .eq("workspace_id", contexto.workspaceId)
        .eq("instancia", instancia)
      return NextResponse.json({
        instancia,
        connected: true,
        estado,
        phone: telefone,
        webhookConfigurado,
        webhookErro,
        qrcode: null,
      })
    }

    let qrcode: string | null = null
    if (querQr) {
      const qr = await buscarQrCodeEvolution(instancia)
      qrcode = qr.qrcode
      await supabase
        .from("whatsapp_instances")
        .update({
          connection_status: "pending",
          qr_generated_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("workspace_id", contexto.workspaceId)
        .eq("instancia", instancia)
    }

    return NextResponse.json({
      instancia,
      connected: false,
      estado,
      webhookConfigurado: Boolean(registro.webhook_configured),
      qrcode,
      expiresInSeconds: qrcode ? 60 : 0,
    })
  } catch (erro) {
    return NextResponse.json(
      { erro: erro instanceof Error ? erro.message : "Falha ao consultar a Evolution." },
      { status: 502 }
    )
  }
}

/** Vincula instância existente ou re-registra o webhook, sempre com confirmação. */
export async function PUT(request: Request) {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  const { supabase, contexto } = auth
  let corpo: { instancia?: string; rotulo?: string; acao?: string }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }
  const instancia = corpo.instancia?.trim() || ""
  if (!instancia) {
    return NextResponse.json({ erro: "Informe a instância." }, { status: 400 })
  }

  let registro = await instanciaDoWorkspace(
    supabase,
    contexto.workspaceId,
    instancia
  )

  if (corpo.acao === "vincular") {
    if (registro) {
      return NextResponse.json(
        { erro: "Esta instância já está vinculada a este workspace." },
        { status: 409 }
      )
    }
    const { data: ocupada } = await supabase
      .from("whatsapp_instances")
      .select("id")
      .eq("instancia", instancia)
      .maybeSingle()
    if (ocupada) {
      return NextResponse.json(
        { erro: "Esta instância já está vinculada a outro workspace." },
        { status: 409 }
      )
    }
    let estado: "open" | "close" | "connecting"
    try {
      estado = await estadoConexaoEvolution(instancia)
    } catch {
      return NextResponse.json(
        { erro: "Instância não encontrada na Evolution API." },
        { status: 404 }
      )
    }
    const telefone = estado === "open" ? await telefoneInstanciaEvolution(instancia) : null
    const { data: criado, error } = await supabase
      .from("whatsapp_instances")
      .insert({
        workspace_id: contexto.workspaceId,
        instancia,
        rotulo: corpo.rotulo?.trim() || null,
        modo: "controlled",
        ativo: true,
        connection_status: estado === "open" ? "connected" : "pending",
        phone_number: telefone,
        connected_at: estado === "open" ? new Date().toISOString() : null,
        webhook_configured: false,
      })
      .select("*")
      .maybeSingle()
    if (error) {
      return NextResponse.json({ erro: error.message }, { status: 500 })
    }
    registro = criado
  } else if (!registro) {
    return NextResponse.json(
      { erro: "Instância não pertence a este workspace." },
      { status: 403 }
    )
  }

  try {
    await registrarWebhookEvolution(instancia, request.url)
    await supabase
      .from("whatsapp_instances")
      .update({ webhook_configured: true, updated_at: new Date().toISOString() })
      .eq("workspace_id", contexto.workspaceId)
      .eq("instancia", instancia)
    return NextResponse.json({ ok: true, instancia, webhookConfigurado: true })
  } catch (erro) {
    return NextResponse.json(
      { webhookConfigurado: false, erro: erro instanceof Error ? erro.message : "Falha ao registrar webhook." },
      { status: 502 }
    )
  }
}

/** Desconecta e remove a instância na Evolution e no workspace. */
export async function DELETE(request: Request) {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  const { supabase, contexto } = auth
  const instancia = new URL(request.url).searchParams.get("instancia")?.trim() || ""
  if (!instancia) {
    return NextResponse.json({ erro: "Informe a instância." }, { status: 400 })
  }
  const registro = await instanciaDoWorkspace(
    supabase,
    contexto.workspaceId,
    instancia
  )
  if (!registro) {
    return NextResponse.json(
      { erro: "Instância não pertence a este workspace." },
      { status: 403 }
    )
  }
  await deletarInstanciaEvolution(instancia)
  const { error } = await supabase
    .from("whatsapp_instances")
    .delete()
    .eq("workspace_id", contexto.workspaceId)
    .eq("instancia", instancia)
  if (error) {
    return NextResponse.json({ erro: error.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
