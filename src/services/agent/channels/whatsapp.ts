import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"
import { enviarTextoWhatsApp } from "@/lib/whatsapp/evolution"

/** Envia texto pelo WhatsApp e registra a mensagem de saída na conversa. */
export async function enviarTextoWhatsappRegistrado(params: {
  supabase: SupabaseClient<Database>
  workspaceId: string
  conversationId: string
  instancia: string
  contato: string
  texto: string
}): Promise<void> {
  const messageId = await enviarTextoWhatsApp(
    params.instancia,
    params.contato,
    params.texto
  )
  const { error } = await params.supabase.from("conversation_messages").insert({
    workspace_id: params.workspaceId,
    conversation_id: params.conversationId,
    message_id: messageId,
    direcao: "saida",
    tipo: "texto",
    conteudo: params.texto,
    delivery_status: "sent",
  })
  if (error) {
    console.error(
      "[agent/whatsapp] resposta enviada, mas não registrada:",
      error.message
    )
  }
}
