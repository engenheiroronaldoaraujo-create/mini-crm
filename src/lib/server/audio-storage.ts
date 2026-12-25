import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"

export const BUCKET_AUDIO_WHATSAPP = "whatsapp-audio"

function extensaoPorMime(mimeType: string): string {
  const mapa: Record<string, string> = {
    "audio/ogg": "ogg",
    "audio/opus": "ogg",
    "audio/mpeg": "mp3",
    "audio/mp4": "mp4",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/webm": "webm",
    "audio/aac": "aac",
    "audio/amr": "amr",
  }
  return mapa[mimeType.toLowerCase()] || "ogg"
}

/**
 * Salva áudio (recebido ou sintetizado) no storage privado do workspace:
 * {workspace_id}/{conversation_id}/{message_id}.{ext}
 */
export async function salvarAudioWhatsApp(
  admin: SupabaseClient<Database>,
  params: {
    workspaceId: string
    conversationId: string
    messageId: string
    buffer: Buffer
    mimeType: string
  }
): Promise<string> {
  const caminho = `${params.workspaceId}/${params.conversationId}/${params.messageId}.${extensaoPorMime(params.mimeType)}`
  const { error } = await admin.storage
    .from(BUCKET_AUDIO_WHATSAPP)
    .upload(caminho, params.buffer, {
      contentType: params.mimeType || "audio/ogg",
      upsert: true,
    })
  if (error) throw new Error(`Falha ao salvar áudio: ${error.message}`)
  return caminho
}

/** Valida que um caminho pertence ao workspace (prefixo exato + sem traversal). */
export function caminhoDoWorkspace(caminho: string, workspaceId: string): boolean {
  return (
    caminho.startsWith(`${workspaceId}/`) &&
    !caminho.includes("..") &&
    !caminho.includes("//")
  )
}
