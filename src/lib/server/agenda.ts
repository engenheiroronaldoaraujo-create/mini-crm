import { createAdminClient } from "@/lib/supabase/admin"

export interface SlotAgenda {
  inicio: string // ISO UTC
  fim: string // ISO UTC
  label: string
}

const FUSO = "America/Sao_Paulo"
// America/Sao_Paulo é UTC-3 desde 2019 (sem horário de verão).
const OFFSET_SP_HORAS = 3

/** Calcula slots reais a partir de calendar_availability menos appointments ocupados. */
export async function buscarSlotsDisponiveis(
  workspaceId: string,
  {
    limite = 12,
    dias = 10,
    ignorarLeadId,
  }: { limite?: number; dias?: number; ignorarLeadId?: string | null } = {}
): Promise<SlotAgenda[]> {
  if (!workspaceId) return []
  const admin = createAdminClient()
  if (!admin) return []

  const [disponibilidades, agendamentos] = await Promise.all([
    admin
      .from("calendar_availability")
      .select("weekday, start_time, end_time, slot_minutes")
      .eq("workspace_id", workspaceId),
    admin
      .from("appointments")
      .select("start_at, status, lead_id")
      .eq("workspace_id", workspaceId)
      .neq("status", "cancelado")
      .order("start_at", { ascending: true })
      .limit(500),
  ])

  const regras = (disponibilidades.data ?? []) as Array<{
    weekday: number
    start_time: string
    end_time: string
    slot_minutes: number
  }>
  if (regras.length === 0) return []

  const ocupados = new Set(
    ((agendamentos.data ?? []) as Array<{
      start_at: string
      lead_id: string | null
    }>)
      .filter((item) => !ignorarLeadId || item.lead_id !== ignorarLeadId)
      .map((item) => new Date(item.start_at).toISOString())
  )

  const formatador = new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })

  const agora = Date.now()
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
  const [ano, mes, dia] = hoje.split("-").map(Number)
  const baseUTC = Date.UTC(ano, mes - 1, dia)
  const slots: SlotAgenda[] = []

  for (let d = 0; d < dias && slots.length < limite; d++) {
    const diaUTC = new Date(baseUTC + d * 86400000)
    const weekday = diaUTC.getUTCDay()
    for (const regra of regras.filter((item) => Number(item.weekday) === weekday)) {
      const [sh, sm] = String(regra.start_time).split(":").map(Number)
      const [eh, em] = String(regra.end_time).split(":").map(Number)
      let cursor = Date.UTC(
        diaUTC.getUTCFullYear(),
        diaUTC.getUTCMonth(),
        diaUTC.getUTCDate(),
        sh + OFFSET_SP_HORAS,
        sm
      )
      const limiteDia = Date.UTC(
        diaUTC.getUTCFullYear(),
        diaUTC.getUTCMonth(),
        diaUTC.getUTCDate(),
        eh + OFFSET_SP_HORAS,
        em
      )
      const duracao = Math.max(5, Number(regra.slot_minutes || 30)) * 60000
      while (cursor + duracao <= limiteDia && slots.length < limite) {
        const inicio = new Date(cursor)
        const iso = inicio.toISOString()
        if (!ocupados.has(iso) && cursor > agora) {
          slots.push({
            inicio: iso,
            fim: new Date(cursor + duracao).toISOString(),
            label: formatador.format(inicio),
          })
        }
        cursor += duracao
      }
    }
  }
  return slots
}

export function formatarSlotsParaPrompt(slots: SlotAgenda[]): string {
  if (slots.length === 0) {
    return "\nAGENDA: nenhum horário disponível."
  }
  return [
    "\nAGENDA — HORÁRIOS DISPONÍVEIS:",
    ...slots.map((slot, i) => `${i + 1}) ${slot.label} — INICIO ${slot.inicio}`),
  ].join("\n")
}

