import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import {
  CHAVES_PROMPT_AUXILIAR,
  listarPromptsAuxiliares,
  type ChavePromptAuxiliar,
} from "@/lib/server/ai-prompts"

export const dynamic = "force-dynamic"

const LIMITE_CARACTERES = 12000

async function autorizar() {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) return { erro: "Não autenticado.", status: 401 } as const
  return { supabase, contexto } as const
}

export async function GET() {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  const prompts = await listarPromptsAuxiliares(
    auth.supabase,
    auth.contexto.workspaceId
  )
  return NextResponse.json({ prompts })
}

export async function PUT(request: Request) {
  const auth = await autorizar()
  if ("erro" in auth) {
    return NextResponse.json({ erro: auth.erro }, { status: auth.status })
  }
  if (!auth.contexto.podeGerenciar) {
    return NextResponse.json(
      { erro: "Somente proprietário ou administrador pode editar prompts." },
      { status: 403 }
    )
  }

  let corpo: { prompts?: Record<string, unknown> }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }
  const recebidos = corpo.prompts
  if (!recebidos || typeof recebidos !== "object") {
    return NextResponse.json({ erro: "Informe os prompts." }, { status: 400 })
  }

  const agora = new Date().toISOString()
  const linhas: Array<{
    workspace_id: string
    chave: ChavePromptAuxiliar
    conteudo: string
    updated_at: string
  }> = []
  for (const chave of CHAVES_PROMPT_AUXILIAR) {
    if (!(chave in recebidos)) continue
    const valor = recebidos[chave]
    if (typeof valor !== "string") {
      return NextResponse.json(
        { erro: `Prompt inválido para ${chave}.` },
        { status: 400 }
      )
    }
    if (valor.length > LIMITE_CARACTERES) {
      return NextResponse.json(
        { erro: `O prompt ${chave} excede ${LIMITE_CARACTERES} caracteres.` },
        { status: 400 }
      )
    }
    linhas.push({
      workspace_id: auth.contexto.workspaceId,
      chave,
      conteudo: valor,
      updated_at: agora,
    })
  }
  if (!linhas.length) {
    return NextResponse.json({ erro: "Nenhum prompt informado." }, { status: 400 })
  }

  const { error } = await auth.supabase
    .from("ai_prompt_templates")
    .upsert(linhas, { onConflict: "workspace_id,chave" })
  if (error) {
    return NextResponse.json({ erro: error.message }, { status: 500 })
  }

  const prompts = await listarPromptsAuxiliares(
    auth.supabase,
    auth.contexto.workspaceId
  )
  return NextResponse.json({ prompts })
}
