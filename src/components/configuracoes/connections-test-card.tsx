"use client"

import { useState } from "react"
import Link from "next/link"
import { useMutation } from "@tanstack/react-query"
import { CheckCircle2, FlaskConical, Loader2, XCircle } from "lucide-react"
import { useEquipe } from "@/hooks/use-equipe"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

type Alvo = "whatsapp" | "ia" | "voz" | "sip"

interface ResultadoTeste {
  ok: boolean
  titulo: string
  detalhe: string
  acao?: { rotulo: string; href: string }
}

const ITENS: Array<{ alvo: Alvo; rotulo: string; ajuda: string }> = [
  {
    alvo: "whatsapp",
    rotulo: "WhatsApp (Evolution)",
    ajuda: "Confirma credenciais, webhook e estado da instância",
  },
  {
    alvo: "ia",
    rotulo: "IA nativa",
    ajuda: "Confirma provedor e chave configurada pelo proprietário",
  },
  {
    alvo: "voz",
    rotulo: "Serviço de voz",
    ajuda: "Confirma credenciais do serviço na VPS",
  },
  {
    alvo: "sip",
    rotulo: "Tronco SIP",
    ajuda: "Testa o registro do provedor de telefonia",
  },
]

export function ConnectionsTestCard() {
  const { podeGerenciar } = useEquipe()
  const { toast } = useToast()
  const [resultados, setResultados] = useState<Partial<Record<Alvo, ResultadoTeste>>>({})
  const [testando, setTestando] = useState<Alvo | null>(null)

  const testar = useMutation({
    mutationFn: async (alvo: Alvo) => {
      const resposta = await fetch("/api/integrations/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alvo }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao testar.")
      return corpo as ResultadoTeste
    },
    onMutate: (alvo) => setTestando(alvo),
    onSuccess: (resultado, alvo) => {
      setResultados((atual) => ({ ...atual, [alvo]: resultado }))
      toast({
        title: resultado.titulo,
        description: resultado.detalhe,
        variant: resultado.ok ? "default" : "destructive",
      })
    },
    onError: (erro: Error, alvo) => {
      setResultados((atual) => ({
        ...atual,
        [alvo]: {
          ok: false,
          titulo: "Não foi possível executar o teste",
          detalhe: erro.message,
        },
      }))
      toast({ title: "Erro no teste", description: erro.message, variant: "destructive" })
    },
    onSettled: () => setTestando(null),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-primary" />
          Testar conexões
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2">
        {!podeGerenciar && (
          <p className="text-xs text-slate-500 sm:col-span-2">
            Somente proprietário ou administrador pode executar testes de conexão.
          </p>
        )}
        {ITENS.map((item) => {
          const resultado = resultados[item.alvo]
          const carregando = testando === item.alvo
          return (
            <div
              key={item.alvo}
              className={`rounded-lg border p-3 ${
                resultado
                  ? resultado.ok
                    ? "border-emerald-200 bg-emerald-50/40"
                    : "border-amber-200 bg-amber-50/40"
                  : "border-slate-200"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                {resultado ? (
                  resultado.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-amber-600" />
                  )
                ) : (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-slate-300" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">{item.rotulo}</p>
                  <p className="text-[11px] text-slate-500">{item.ajuda}</p>
                </div>
                {podeGerenciar && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={testando !== null}
                    onClick={() => testar.mutate(item.alvo)}
                  >
                    {carregando && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                    {carregando ? "Testando..." : resultado ? "Testar de novo" : "Testar"}
                  </Button>
                )}
              </div>
              {resultado && (
                <div className="mt-2 pl-6 text-xs">
                  <p className="font-semibold text-slate-800">{resultado.titulo}</p>
                  <p className="text-slate-600">{resultado.detalhe}</p>
                  {resultado.acao && (
                    <Link
                      href={resultado.acao.href}
                      className="mt-1 inline-block font-semibold text-primary hover:underline"
                    >
                      {resultado.acao.rotulo} →
                    </Link>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
