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
  { limite = 12, dias = 10 }: { limite?: number; dias?: number } = {}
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
      .select("start_at, status")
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
    ((agendamentos.data ?? []) as Array<{ start_at: string }>).map((item) =>
      new Date(item.start_at).toISOString()
    )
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
    return [
      "\nAGENDA: Não há horários disponíveis no momento.",
      "Não prometa agendar nem invente data/hora. Diga que a equipe entrará em contato para combinar.",
    ].join("\n")
  }
  return [
    "\nAGENDA — HORÁRIOS REAIS DISPONÍVEIS:",
    "Ofereça no máximo 2 horários por mensagem, usando exatamente os rótulos abaixo.",
    "Só confirme um horário se o contato aceitar explicitamente; ao confirmar, repita o dia e a hora.",
    "Ao registrar a confirmação, use exatamente o INICIO ISO correspondente:",
    ...slots.map((slot, i) => `${i + 1}) ${slot.label} — INICIO ${slot.inicio}`),
  ].join("\n")
}

/** Detecta aceitação explícita de um dos slots oferecidos via modelo de texto. */
export async function analisarConfirmacaoAgendamento(params: {
  mensagemContato: string
  respostaIa: string
  slots: SlotAgenda[]
  apiKey: string
  baseUrl: string
  modelo: string
}): Promise<SlotAgenda | null> {
  if (params.slots.length === 0 || !params.mensagemContato.trim()) return null
  const baseUrl = params.baseUrl.replace(/\/$/, "")
  const system = [
    "Você analisa uma conversa de WhatsApp para detectar se o contato CONFIRMOU explicitamente um horário de reunião oferecido.",
    "Responda SOMENTE JSON válido: {\"inicio\":\"<INICIO exato da lista>\"} ou {\"inicio\":null}.",
    "Só preencha inicio se o contato aceitou claramente um dos horários listados (ex.: 'pode ser quinta 10h', 'sim, o segundo', 'confirmado').",
    "Perguntas, dúvidas, 'talvez' ou menções a horários fora da lista significam null.",
    "Nunca invente um início fora da lista.",
  ].join("\n")
  const user = [
    `MENSAGEM DO CONTATO: ${params.mensagemContato}`,
    `ÚLTIMA RESPOSTA DA ASSISTENTE: ${params.respostaIa}`,
    `HORÁRIOS OFERECIDOS:\n${params.slots
      .map((s) => `${s.label} — INICIO ${s.inicio}`)
      .join("\n")}`,
  ].join("\n\n")

  try {
    const resposta = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.modelo,
        temperature: 0,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    })
    if (!resposta.ok) return null
    const corpo = await resposta.json()
    const texto = String(corpo?.choices?.[0]?.message?.content || "")
    const limpo = texto.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim()
    const json = JSON.parse(limpo) as { inicio?: unknown }
    if (typeof json.inicio !== "string") return null
    return params.slots.find((s) => s.inicio === json.inicio) ?? null
  } catch {
    return null
  }
}
