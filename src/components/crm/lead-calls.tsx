"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PhoneCall, Play, Loader2 } from "lucide-react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { createClient } from "@/lib/supabase/client"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

interface Chamada {
  id: string
  direcao: string
  telefone: string
  duracao_s: number | null
  gravacao_url: string | null
  resultado: string | null
  custo_usd: number | null
  created_at: string
}

interface Transcricao {
  id: string
  call_id: string
  quem: string
  texto: string
  created_at: string
}

const RESULTADO_LABELS: Record<string, string> = {
  agendada: "Apresentação agendada",
  qualificada: "Qualificada",
  sem_interesse: "Sem interesse",
  concluida: "Concluída",
  outro: "Outro",
}

export function LeadCalls({ leadId }: { leadId: string }) {
  const supabase = createClient()
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({})
  const [carregandoAudio, setCarregandoAudio] = useState<string | null>(null)

  const { data } = useQuery({
    queryKey: ["lead-calls", leadId],
    queryFn: async () => {
      const { data: chamadas, error } = await (supabase as any)
        .from("call_records")
        .select("*")
        .eq("lead_id", leadId)
        .order("created_at", { ascending: false })
      if (error) throw error
      const lista = (chamadas || []) as Chamada[]
      let transcricoes: Transcricao[] = []
      if (lista.length) {
        const { data: linhas, error: erroTranscricao } = await (supabase as any)
          .from("call_transcriptions")
          .select("*")
          .in(
            "call_id",
            lista.map((item) => item.id)
          )
          .order("created_at")
        if (erroTranscricao) throw erroTranscricao
        transcricoes = (linhas || []) as Transcricao[]
      }
      return { chamadas: lista, transcricoes }
    },
    enabled: !!leadId,
  })

  const chamadas = data?.chamadas ?? []
  const transcricoes = data?.transcricoes ?? []

  async function ouvirGravacao(callId: string) {
    if (audioUrls[callId]) return
    setCarregandoAudio(callId)
    try {
      const resposta = await fetch(`/api/voice/recording?callId=${encodeURIComponent(callId)}`)
      const dados = await resposta.json().catch(() => null)
      if (!resposta.ok || !dados?.url) {
        throw new Error(dados?.erro || "Gravação não disponível.")
      }
      setAudioUrls((atual) => ({ ...atual, [callId]: dados.url }))
    } catch (erro) {
      alert(erro instanceof Error ? erro.message : "Gravação não disponível.")
    } finally {
      setCarregandoAudio(null)
    }
  }

  return (
    <Card>
      <CardContent className="pt-6 space-y-3">
        <div className="flex items-center gap-2">
          <PhoneCall className="h-4 w-4 text-primary" />
          <h4 className="font-semibold">Ligações IA ({chamadas.length})</h4>
        </div>
        {chamadas.length === 0 && (
          <p className="text-xs text-slate-500">
            Nenhuma ligação registrada ainda. Use “Ligar com IA” para a Sofia ligar para este lead.
          </p>
        )}
        <div className="space-y-3">
          {chamadas.map((chamada) => {
            const linhas = transcricoes.filter((item) => item.call_id === chamada.id)
            const duracao = chamada.duracao_s ?? 0
            const minutos = Math.floor(duracao / 60)
            const segundos = duracao % 60
            return (
              <div
                key={chamada.id}
                className="rounded-lg border border-slate-200 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span className="font-semibold text-slate-900">
                      {format(new Date(chamada.created_at), "dd/MM/yyyy 'às' HH:mm", {
                        locale: ptBR,
                      })}
                    </span>
                    <span>
                      {minutos > 0 ? `${minutos}min ${segundos}s` : `${segundos}s`}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {chamada.direcao === "ativa" ? "Ativa" : "Receptiva"}
                    </Badge>
                    {chamada.resultado && (
                      <Badge variant="secondary" className="text-[10px]">
                        {RESULTADO_LABELS[chamada.resultado] || chamada.resultado}
                      </Badge>
                    )}
                    {chamada.custo_usd ? (
                      <span className="text-[10px] text-slate-400">
                        US$ {Number(chamada.custo_usd).toFixed(4)}
                      </span>
                    ) : null}
                  </div>
                  {chamada.gravacao_url && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => ouvirGravacao(chamada.id)}
                      disabled={carregandoAudio === chamada.id}
                    >
                      {carregandoAudio === chamada.id ? (
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                      ) : (
                        <Play className="mr-1 h-3 w-3" />
                      )}
                      {audioUrls[chamada.id] ? "Gravação" : "Ouvir gravação"}
                    </Button>
                  )}
                </div>

                {audioUrls[chamada.id] && (
                  <audio controls autoPlay src={audioUrls[chamada.id]} className="w-full" />
                )}

                {linhas.length > 0 && (
                  <details className="text-xs">
                    <summary className="cursor-pointer font-medium text-primary">
                      Ver transcrição
                    </summary>
                    <div className="mt-2 space-y-2 rounded-md bg-slate-50 p-2">
                      {linhas.map((linha) => (
                        <p key={linha.id} className="text-slate-700">
                          <span className="font-semibold">
                            {linha.quem === "cliente" ? "Cliente" : "Sofia"}:
                          </span>{" "}
                          {linha.texto}
                        </p>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
