import { createClient as createSupabaseClient } from "@supabase/supabase-js"
import type { Database } from "./database.types"

/**
 * Cliente Supabase com service_role — ignora RLS.
 * Uso exclusivo em rotas server-side sem sessão de usuário (webhook),
 * onde o workspace é resolvido pelo payload/ambiente. Nunca expor ao browser.
 * Retorna null quando as variáveis não estão configuradas.
 */
export function createAdminClient() {
  const url =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_KEY
  if (!url || !serviceKey) return null

  return createSupabaseClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
