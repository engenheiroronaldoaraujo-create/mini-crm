"use client"

import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { FileText, Loader2, Save } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { useEquipe } from "@/hooks/use-equipe"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

type ChavePrompt =
  | "resumo_conversa"
  | "resumo_audio"
  | "audio_baixa_confianca"
  | "copiloto_operador"

type Prompts = Record<ChavePrompt, string>

const CAMPOS: Array<{
  chave: ChavePrompt
  rotulo: string
  descricao: string
  linhas: number
}> = [
  {
    chave: "resumo_conversa",
    rotulo: "Prompt de resumo da conversa",
    descricao:
      "Usado para gerar resumo, próxima ação e dados de qualificação do lead. O código valida o retorno JSON com as chaves resumo, proxima_acao e dados.",
    linhas: 5,
  },
  {
    chave: "resumo_audio",
    rotulo: "Prompt de resumo para áudio (TTS)",
    descricao:
      "Usado para gerar a versão falada quando a resposta em áudio é longa. O código aplica o limite técnico de caracteres.",
    linhas: 4,
  },
  {
    chave: "audio_baixa_confianca",
    rotulo: "Resposta para áudio com baixa confiança",
    descricao:
      "Texto enviado quando a transcrição do áudio recebido tem baixa confiança.",
    linhas: 3,
  },
  {
    chave: "copiloto_operador",
    rotulo: "Prompt do copiloto interno do operador",
    descricao:
      "Instruções do assistente interno que ajuda o operador no CRM. Workspace, data/hora, lead aberto e ferramentas são anexados como contexto técnico.",
    linhas: 10,
  },
]

const VAZIO: Prompts = {
  resumo_conversa: "",
  resumo_audio: "",
  audio_baixa_confianca: "",
  copiloto_operador: "",
}

export function AuxiliaryPromptsCard() {
  const { podeGerenciar } = useEquipe()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [prompts, setPrompts] = useState<Prompts>(VAZIO)
  const [salvando, setSalvando] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ["ai-prompts-auxiliares"],
    queryFn: async () => {
      const resposta = await fetch("/api/settings/ai-prompts", {
        cache: "no-store",
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar prompts.")
      return (corpo?.prompts ?? VAZIO) as Prompts
    },
  })

  useEffect(() => {
    if (data) {
      setPrompts({ ...VAZIO, ...data })
    }
  }, [data])

  async function salvar() {
    setSalvando(true)
    try {
      const resposta = await fetch("/api/settings/ai-prompts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompts }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar prompts.")
      if (corpo?.prompts) setPrompts({ ...VAZIO, ...corpo.prompts })
      await queryClient.invalidateQueries({ queryKey: ["ai-prompts-auxiliares"] })
      toast({ title: "Prompts auxiliares salvos." })
    } catch (erro: any) {
      toast({
        title: "Erro ao salvar prompts",
        description: erro?.message || "Tente novamente.",
        variant: "destructive",
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-primary" />
          Prompts auxiliares
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Textos usados internamente pela IA fora do atendimento principal.
          Edite livremente; o código só mantém validações técnicas e o envio.
        </p>
        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando prompts…
          </div>
        ) : (
          <>
            {CAMPOS.map((campo) => (
              <div key={campo.chave} className="space-y-1">
                <Label className="text-xs" htmlFor={`prompt-${campo.chave}`}>
                  {campo.rotulo}
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  {campo.descricao}
                </p>
                <Textarea
                  id={`prompt-${campo.chave}`}
                  value={prompts[campo.chave]}
                  rows={campo.linhas}
                  disabled={!podeGerenciar || salvando}
                  onChange={(evento) =>
                    setPrompts({
                      ...prompts,
                      [campo.chave]: evento.target.value,
                    })
                  }
                />
              </div>
            ))}
            {podeGerenciar ? (
              <Button size="sm" onClick={salvar} disabled={salvando}>
                {salvando ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-2 h-4 w-4" />
                )}
                {salvando ? "Salvando..." : "Salvar prompts auxiliares"}
              </Button>
            ) : (
              <p className="text-xs text-slate-500">
                Somente proprietário ou administrador pode editar estes prompts.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
