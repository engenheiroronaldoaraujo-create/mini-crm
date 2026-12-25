"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import {
  CalendarCheck,
  FilterX,
  Loader2,
  PhoneCall,
  Play,
  Search,
  Target,
  Wallet,
} from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useEquipe } from "@/hooks/use-equipe"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { normalizar } from "@/lib/utils"
import { CampaignsPanel } from "@/components/telephony/campaigns-panel"
import { SoftphoneWebRTC } from "@/components/telephony/softphone-webrtc"

interface Chamada {
  id: string
  lead_id: string | null
  direcao: string
  telefone: string
  duracao_s: number | null
  gravacao_url: string | null
  resultado: string | null
  custo_usd: number | null
  created_at: string
  leads?: {
    id: string
    name: string
    company: string | null
    phone: string | null
  } | null
}

interface Transcricao {
  id: string
  call_id: string
  quem: string
  texto: string
  created_at: string
}

const RESULTADOS = [
  { value: "todos", label: "Todos os resultados" },
  { value: "agendada", label: "Apresentação agendada" },
  { value: "qualificada", label: "Qualificada" },
  { value: "sem_interesse", label: "Sem interesse" },
  { value: "concluida", label: "Concluída" },
  { value: "outro", label: "Outro" },
]

const RESULTADO_LABELS: Record<string, string> = {
  agendada: "Agendada",
  qualificada: "Qualificada",
  sem_interesse: "Sem interesse",
  concluida: "Concluída",
  outro: "Outro",
}

function duracaoFormatada(segundos: number | null): string {
  const total = segundos ?? 0
  const minutos = Math.floor(total / 60)
  const resto = total % 60
  return minutos > 0 ? `${minutos}min ${resto}s` : `${resto}s`
}

function Kpi({
  titulo,
  valor,
  icone: Icone,
  tom,
}: {
  titulo: string
  valor: string
  icone: typeof PhoneCall
  tom: string
}) {
  return (
    <div className="surface surface-hover flex items-start gap-3 p-4">
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tom}`}>
        <Icone className="h-[18px] w-[18px]" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {titulo}
        </p>
        <p className="mt-1 truncate text-lg font-extrabold tracking-tight text-slate-900">
          {valor}
        </p>
      </div>
    </div>
  )
}

export default function LigacoesPage() {
  const supabase = createClient()
  const { workspaceId } = useEquipe()

  const [dataInicio, setDataInicio] = useState("")
  const [dataFim, setDataFim] = useState("")
  const [resultado, setResultado] = useState("todos")
  const [direcao, setDirecao] = useState("todas")
  const [busca, setBusca] = useState("")
  const [chamadaSelecionada, setChamadaSelecionada] = useState<Chamada | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [carregandoAudio, setCarregandoAudio] = useState(false)
  const [erroAudio, setErroAudio] = useState<string | null>(null)

  const { data: chamadas = [], isLoading } = useQuery({
    queryKey: ["ligacoes", workspaceId, dataInicio, dataFim, resultado, direcao],
    queryFn: async () => {
      let consulta = supabase
        .from("call_records")
        .select("*, leads(id,name,company,phone)")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(300)

      if (dataInicio) {
        consulta = consulta.gte(
          "created_at",
          new Date(`${dataInicio}T00:00:00`).toISOString()
        )
      }
      if (dataFim) {
        consulta = consulta.lte(
          "created_at",
          new Date(`${dataFim}T23:59:59.999`).toISOString()
        )
      }
      if (resultado !== "todos") consulta = consulta.eq("resultado", resultado)
      if (direcao !== "todas") consulta = consulta.eq("direcao", direcao as "ativa" | "receptiva")

      const { data, error } = await consulta
      if (error) throw error
      return (data || []) as Chamada[]
    },
    enabled: !!workspaceId,
  })

  const { data: transcricoes = [] } = useQuery({
    queryKey: ["ligacao-transcricoes", chamadaSelecionada?.id],
    queryFn: async () => {
      const callId = chamadaSelecionada?.id
      if (!callId) return []
      const { data, error } = await supabase
        .from("call_transcriptions")
        .select("*")
        .eq("call_id", callId)
        .order("created_at")
      if (error) throw error
      return (data || []) as Transcricao[]
    },
    enabled: !!chamadaSelecionada?.id,
  })

  const filtradas = useMemo(() => {
    const termo = normalizar(busca.trim())
    if (!termo) return chamadas
    return chamadas.filter((chamada) => {
      const alvo = normalizar(
        `${chamada.leads?.name ?? ""} ${chamada.leads?.company ?? ""} ${
          chamada.telefone ?? ""
        }`
      )
      return alvo.includes(termo)
    })
  }, [chamadas, busca])

  const totais = useMemo(() => {
    const total = filtradas.length
    const agendadas = filtradas.filter((item) => item.resultado === "agendada").length
    const qualificadas = filtradas.filter((item) => item.resultado === "qualificada").length
    const custo = filtradas.reduce(
      (soma, item) => soma + Number(item.custo_usd || 0),
      0
    )
    return { total, agendadas, qualificadas, custo }
  }, [filtradas])

  const temFiltro =
    !!dataInicio || !!dataFim || resultado !== "todos" || direcao !== "todas" || !!busca

  function limparFiltros() {
    setDataInicio("")
    setDataFim("")
    setResultado("todos")
    setDirecao("todas")
    setBusca("")
  }

  async function abrirChamada(chamada: Chamada) {
    setChamadaSelecionada(chamada)
    setAudioUrl(null)
    setErroAudio(null)
    if (!chamada.gravacao_url) return
    setCarregandoAudio(true)
    try {
      const resposta = await fetch(
        `/api/voice/recording?callId=${encodeURIComponent(chamada.id)}`
      )
      const dados = await resposta.json().catch(() => null)
      if (!resposta.ok || !dados?.url) {
        throw new Error(dados?.erro || "Gravação não disponível.")
      }
      setAudioUrl(dados.url)
    } catch (erro) {
      setErroAudio(erro instanceof Error ? erro.message : "Gravação não disponível.")
    } finally {
      setCarregandoAudio(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">VOZ</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          Ligações
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Todas as ligações da IA, com gravação, transcrição e resultado.
        </p>
      </div>

      <CampaignsPanel />
      <SoftphoneWebRTC />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          titulo="Ligações"
          valor={String(totais.total)}
          icone={PhoneCall}
          tom="bg-primary/10 text-primary"
        />
        <Kpi
          titulo="Agendadas"
          valor={String(totais.agendadas)}
          icone={CalendarCheck}
          tom="bg-emerald-50 text-emerald-600"
        />
        <Kpi
          titulo="Qualificadas"
          valor={String(totais.qualificadas)}
          icone={Target}
          tom="bg-amber-50 text-amber-600"
        />
        <Kpi
          titulo="Custo estimado"
          valor={`US$ ${totais.custo.toFixed(4)}`}
          icone={Wallet}
          tom="bg-slate-100 text-slate-600"
        />
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            <div className="space-y-1">
              <Label className="text-xs">De</Label>
              <Input
                type="date"
                value={dataInicio}
                onChange={(evento) => setDataInicio(evento.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Até</Label>
              <Input
                type="date"
                value={dataFim}
                onChange={(evento) => setDataFim(evento.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Resultado</Label>
              <Select value={resultado} onValueChange={setResultado}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RESULTADOS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Direção</Label>
              <Select value={direcao} onValueChange={setDirecao}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas</SelectItem>
                  <SelectItem value="ativa">Ativa</SelectItem>
                  <SelectItem value="receptiva">Receptiva</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Buscar</Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  value={busca}
                  onChange={(evento) => setBusca(evento.target.value)}
                  placeholder="Lead, empresa ou telefone"
                  className="pl-8"
                />
              </div>
            </div>
          </div>

          {temFiltro && (
            <div className="mt-3 flex justify-end">
              <Button variant="ghost" size="sm" onClick={limparFiltros}>
                <FilterX className="mr-1 h-4 w-4" />
                Limpar filtros
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex h-40 items-center justify-center text-sm text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Carregando ligações...
            </div>
          ) : filtradas.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center text-sm text-slate-500">
              <PhoneCall className="mb-2 h-6 w-6 text-slate-300" />
              Nenhuma ligação encontrada.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Lead</TableHead>
                  <TableHead>Direção</TableHead>
                  <TableHead>Duração</TableHead>
                  <TableHead>Resultado</TableHead>
                  <TableHead>Custo</TableHead>
                  <TableHead className="text-right">Detalhes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtradas.map((chamada) => (
                  <TableRow key={chamada.id}>
                    <TableCell className="whitespace-nowrap text-xs text-slate-600">
                      {format(parseISO(chamada.created_at), "dd/MM/yyyy HH:mm", {
                        locale: ptBR,
                      })}
                    </TableCell>
                    <TableCell>
                      <p className="font-medium text-slate-900">
                        {chamada.leads?.name || "Sem lead"}
                      </p>
                      <p className="text-xs text-slate-500">
                        {chamada.leads?.company || chamada.telefone}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px]">
                        {chamada.direcao === "ativa" ? "Ativa" : "Receptiva"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      {duracaoFormatada(chamada.duracao_s)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="text-[10px]">
                        {RESULTADO_LABELS[chamada.resultado || ""] ||
                          chamada.resultado ||
                          "—"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-slate-500">
                      US$ {Number(chamada.custo_usd || 0).toFixed(4)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => abrirChamada(chamada)}
                      >
                        {chamada.gravacao_url ? (
                          <Play className="mr-1 h-3 w-3" />
                        ) : null}
                        Abrir
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Sheet
        open={!!chamadaSelecionada}
        onOpenChange={(aberto) => {
          if (!aberto) {
            setChamadaSelecionada(null)
            setAudioUrl(null)
            setErroAudio(null)
          }
        }}
      >
        <SheetContent className="w-full sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>
              {chamadaSelecionada?.leads?.name || "Ligação sem lead"}
            </SheetTitle>
            <SheetDescription>
              {chamadaSelecionada
                ? format(
                    parseISO(chamadaSelecionada.created_at),
                    "dd/MM/yyyy 'às' HH:mm",
                    { locale: ptBR }
                  )
                : ""}
            </SheetDescription>
          </SheetHeader>

          {chamadaSelecionada && (
            <div className="mt-6 space-y-5">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Telefone</p>
                  <p className="font-medium">{chamadaSelecionada.telefone}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Duração</p>
                  <p className="font-medium">
                    {duracaoFormatada(chamadaSelecionada.duracao_s)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Direção</p>
                  <p className="font-medium">
                    {chamadaSelecionada.direcao === "ativa" ? "Ativa" : "Receptiva"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Resultado</p>
                  <p className="font-medium">
                    {RESULTADO_LABELS[chamadaSelecionada.resultado || ""] ||
                      chamadaSelecionada.resultado ||
                      "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Empresa</p>
                  <p className="font-medium">
                    {chamadaSelecionada.leads?.company || "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Custo estimado</p>
                  <p className="font-medium">
                    US$ {Number(chamadaSelecionada.custo_usd || 0).toFixed(4)}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-slate-900">Gravação</p>
                {!chamadaSelecionada.gravacao_url && (
                  <p className="text-sm text-slate-500">
                    Esta ligação não possui gravação.
                  </p>
                )}
                {carregandoAudio && (
                  <p className="flex items-center text-sm text-slate-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Carregando gravação...
                  </p>
                )}
                {erroAudio && (
                  <p className="text-sm text-destructive">{erroAudio}</p>
                )}
                {audioUrl && (
                  <audio controls src={audioUrl} className="w-full" />
                )}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-slate-900">Transcrição</p>
                {transcricoes.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    Sem transcrição registrada.
                  </p>
                ) : (
                  <div className="space-y-2 rounded-lg bg-slate-50 p-3">
                    {transcricoes.map((linha) => (
                      <p key={linha.id} className="text-sm text-slate-700">
                        <span className="font-semibold">
                          {linha.quem === "cliente" ? "Cliente" : "Agente"}:
                        </span>{" "}
                        {linha.texto}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
