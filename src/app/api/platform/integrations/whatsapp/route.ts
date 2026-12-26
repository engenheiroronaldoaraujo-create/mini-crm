import { randomBytes } from "crypto"
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { ehDonoPlataforma } from "@/lib/server/platform"
import { criptografarSegredo } from "@/lib/server/secrets"
import { obterSegredoWebhookWhatsapp } from "@/lib/server/whatsapp"

export const dynamic = "force-dynamic"

async function autorizar() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { erro: "Não autenticado.", status: 401 } as const
  if (!(await ehDonoPlataforma(user))) {
    return { erro: "Acesso restrito ao proprietário.", status: 403 } as const
  }
  const admin = createAdminClient()
  if (!admin) return { erro: "Servidor indisponível.", status: 503 } as const
  return { admin, user } as const
}

export async function GET() {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  const atual = await obterSegredoWebhookWhatsapp()
  return NextResponse.json({
    configurado: Boolean(atual.segredo),
    origem: atual.origem,
  })
}

export async function PUT(request: Request) {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  const { admin, user } = auth

  let corpo: {
    webhookSecret?: string
    gerar?: boolean
    removerWebhookSecret?: boolean
  }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }

  const digitado = (corpo.webhookSecret || "").trim()
  const gerado = corpo.gerar ? randomBytes(24).toString("hex") : ""
  const novoSegredo = gerado || digitado

  const patch: Record<string, unknown> = {
    id: true,
    updated_by: user.id,
    updated_at: new Date().toISOString(),
  }
  if (novoSegredo) {
    if (novoSegredo.length < 12) {
      return NextResponse.json(
        { erro: "O segredo deve ter ao menos 12 caracteres." },
        { status: 400 }
      )
    }
    patch.whatsapp_webhook_secret_ciphertext = criptografarSegredo(novoSegredo)
  } else if (corpo.removerWebhookSecret) {
    patch.whatsapp_webhook_secret_ciphertext = null
  } else {
    return NextResponse.json({ erro: "Nenhuma alteração informada." }, { status: 400 })
  }

  const { error } = await admin
    .from("platform_settings")
    .upsert(patch, { onConflict: "id" })
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })

  await admin.from("platform_audit_log").insert({
    ator: user.id,
    acao: "configurar_segredo_webhook_whatsapp",
    detalhe: {
      origem: gerado ? "gerado" : novoSegredo ? "informado" : "removido",
    },
  })

  const atual = await obterSegredoWebhookWhatsapp()
  return NextResponse.json({
    ok: true,
    configurado: Boolean(atual.segredo),
    origem: atual.origem,
    segredoGerado: gerado || null,
  })
}
