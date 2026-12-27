import { Card, CardContent } from "@/components/ui/card"

const CAMPOS: Record<string, string> = {
  dor: "Dor",
  orcamento: "Orçamento",
  prazo: "Prazo",
  decisor: "Decisor",
  temperatura: "Temperatura",
  observacoes: "Observações",
  necessidade: "Necessidade",
  urgencia: "Urgência",
  objecao: "Objeção",
  segmento: "Segmento",
  equipe: "Equipe",
  desafio: "Desafio",
  interesse: "Interesse",
}

function labelCampo(chave: string): string {
  if (CAMPOS[chave]) return CAMPOS[chave]
  const limpo = chave.replace(/_/g, " ")
  return limpo.charAt(0).toUpperCase() + limpo.slice(1)
}

function valorLegivel(valor: unknown): string {
  if (valor === null || valor === undefined) return ""
  if (typeof valor === "object") {
    try {
      return JSON.stringify(valor)
    } catch {
      return String(valor)
    }
  }
  return String(valor)
}

export function LeadQualificationCard({
  qualificationData,
  lastAiSummary,
}: {
  qualificationData?: Record<string, unknown> | null
  lastAiSummary?: string | null
}) {
  const entradas = Object.entries(qualificationData ?? {}).filter(
    ([, valor]) => valorLegivel(valor).trim() !== ""
  )
  const resumo = lastAiSummary?.trim()
  if (!resumo && entradas.length === 0) return null

  return (
    <Card className="border-emerald-200 bg-emerald-50/40">
      <CardContent className="space-y-3 pt-6">
        <div>
          <h4 className="font-semibold text-emerald-900">Qualificação e Resumo IA</h4>
          {resumo && (
            <p className="mt-1 whitespace-pre-line text-sm text-slate-700">
              {resumo}
            </p>
          )}
        </div>
        {entradas.length > 0 && (
          <dl className="grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
            {entradas.map(([chave, valor]) => (
              <div
                key={chave}
                className="flex gap-2 rounded-md bg-white/70 px-2 py-1.5"
              >
                <dt className="font-semibold text-slate-500">
                  {labelCampo(chave)}:
                </dt>
                <dd className="min-w-0 break-words text-slate-800">
                  {valorLegivel(valor)}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  )
}
