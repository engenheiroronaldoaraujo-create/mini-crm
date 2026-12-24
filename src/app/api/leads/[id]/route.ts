import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { obterContextoUsuario } from "@/lib/server/workspace"

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeGerenciar) {
    return NextResponse.json(
      { erro: "Somente proprietário ou administrador pode excluir leads." },
      { status: 403 }
    )
  }

  const leadId = params.id
  if (!leadId) {
    return NextResponse.json({ erro: "Lead inválido." }, { status: 400 })
  }

  const { data: lead, error: erroLead } = await supabase
    .from("leads")
    .select("id")
    .eq("id", leadId)
    .eq("workspace_id", contexto.workspaceId)
    .maybeSingle()
  if (erroLead || !lead) {
    return NextResponse.json({ erro: "Lead não encontrado." }, { status: 404 })
  }

  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json(
      { erro: "Servidor sem credenciais para exclusão completa." },
      { status: 503 }
    )
  }

  const { data: chamadas } = await admin
    .from("call_records")
    .select("gravacao_url")
    .eq("workspace_id", contexto.workspaceId)
    .eq("lead_id", leadId)

  const prefixo = `${contexto.workspaceId}/`
  const arquivos = (chamadas ?? [])
    .map((item) => item.gravacao_url)
    .filter(
      (caminho): caminho is string =>
        typeof caminho === "string" &&
        caminho.startsWith(prefixo) &&
        !caminho.includes("..")
    )

  // Exclui primeiro o registro em cascata. Só depois remove objetos do
  // Storage, evitando perda de gravação caso o delete no banco falhe.
  const { error: erroDelete } = await admin
    .from("leads")
    .delete()
    .eq("id", leadId)
    .eq("workspace_id", contexto.workspaceId)
  if (erroDelete) {
    console.error("[leads/erase] falha ao excluir lead:", erroDelete.message)
    return NextResponse.json(
      { erro: "Não foi possível excluir o lead." },
      { status: 500 }
    )
  }

  let gravacoesRemovidas = 0
  let erroStorageMsg: string | null = null
  if (arquivos.length) {
    const { error: erroStorage } = await admin.storage
      .from("recordings")
      .remove(arquivos)
    if (erroStorage) {
      erroStorageMsg = erroStorage.message
      console.error("[leads/erase] falha ao remover gravações:", erroStorage.message)
    } else {
      gravacoesRemovidas = arquivos.length
    }
  }

  await admin.from("audit_log").insert({
    workspace_id: contexto.workspaceId,
    ator: contexto.userId,
    acao: "excluir_lead_definitivamente",
    entidade: "lead",
    entidade_id: leadId,
    detalhe: {
      gravacoes_removidas: gravacoesRemovidas,
      gravacoes_pendentes: erroStorageMsg ? arquivos.length : 0,
      erro_storage: erroStorageMsg,
    },
  })

  return NextResponse.json({
    ok: true,
    gravacoesRemovidas,
    aviso: erroStorageMsg
      ? "Lead excluído, mas houve falha ao limpar arquivos de gravação."
      : undefined,
  })
}
