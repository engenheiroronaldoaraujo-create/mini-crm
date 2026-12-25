"use client"

import { useState } from "react"
import {
  Bot,
  BookOpen,
  Check,
  History,
  Pencil,
  Plus,
  Power,
  Trash2,
} from "lucide-react"
import {
  TIPO_AGENTE_LABEL,
  type Agente,
  type TipoAgente,
  type VersaoAgente,
} from "@/types/agentes"
import { useAgentes, useConhecimento, useVersoes } from "@/hooks/use-agentes"
import { useEquipe } from "@/hooks/use-equipe"
import { usePlano } from "@/hooks/use-plano"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

const CANAIS = [
  { valor: "whatsapp", rotulo: "WhatsApp" },
  { valor: "telefone", rotulo: "Telefone" },
]

interface FormAgente {
  nome: string
  tipo: TipoAgente
  modelo: string
  temperatura: string
  system_prompt: string
  canais: string[]
  horario_inicio: string
  horario_fim: string
  limite_min_mes: string
  voice_enabled: boolean
  voice_reply_mode: string
  voice_name: string
  voice_speed: string
}

const VOZES_FALLBACK = [
  { id: "feminina-calma", rotulo: "Feminina calma" },
  { id: "feminina-clara", rotulo: "Feminina clara" },
  { id: "masculina-natural", rotulo: "Masculina natural" },
  { id: "neutra", rotulo: "Neutra" },
]

const FORM_VAZIO: FormAgente = {
  nome: "",
  tipo: "sdr_whatsapp",
  modelo: "auto",
  temperatura: "0.7",
  system_prompt: "",
  canais: ["whatsapp"],
  horario_inicio: "",
  horario_fim: "",
  limite_min_mes: "",
  voice_enabled: true,
  voice_reply_mode: "espelhar",
  voice_name: "feminina-calma",
  voice_speed: "1",
}

export default function AgentesPage() {
  const { toast } = useToast()
  const { podeEditar } = useEquipe()
  const { agentes, isLoading, criar, atualizarConfig, criarVersao, ativarVersao } =
    useAgentes()
  const { data: planoData } = usePlano()
  const vozes = planoData?.vozes?.length ? planoData.vozes : VOZES_FALLBACK
  const [amostraUrl, setAmostraUrl] = useState<string | null>(null)
  const [amostraCarregando, setAmostraCarregando] = useState(false)

  const [dialogo, setDialogo] = useState<"novo" | "config" | null>(null)
  const [agenteSel, setAgenteSel] = useState<Agente | null>(null)
  const [form, setForm] = useState<FormAgente>(FORM_VAZIO)

  const [versoesAberta, setVersoesAberta] = useState(false)
  const [conhecimentoAberta, setConhecimentoAberta] = useState(false)

  function abrirNovo() {
    setForm(FORM_VAZIO)
    setAgenteSel(null)
    setDialogo("novo")
  }

  function abrirConfig(agente: Agente) {
    setAgenteSel(agente)
    setForm({
      nome: agente.nome,
      tipo: agente.tipo,
      modelo: agente.modelo,
      temperatura: String(agente.temperatura ?? 0.7),
      system_prompt: agente.system_prompt,
      canais: agente.canais ?? [],
      horario_inicio: agente.horario_inicio?.slice(0, 5) ?? "",
      horario_fim: agente.horario_fim?.slice(0, 5) ?? "",
      limite_min_mes: agente.limite_min_mes ? String(agente.limite_min_mes) : "",
      voice_enabled: agente.voice_enabled !== false,
      voice_reply_mode: agente.voice_reply_mode || "espelhar",
      voice_name: agente.voice_name || "feminina-calma",
      voice_speed: String(agente.voice_speed || 1),
    })
    setDialogo("config")
  }

  async function ouvirAmostra() {
    setAmostraCarregando(true)
    try {
      const resposta = await fetch("/api/agents/voice-sample", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voiceId: form.voice_name,
          speed: Number(form.voice_speed || 1),
        }),
      })
      if (!resposta.ok) {
        const corpo = await resposta.json().catch(() => null)
        throw new Error(corpo?.erro || "Não foi possível gerar a amostra.")
      }
      const blob = await resposta.blob()
      if (amostraUrl) URL.revokeObjectURL(amostraUrl)
      setAmostraUrl(URL.createObjectURL(blob))
    } catch (erro: any) {
      toast({
        title: "Amostra indisponível",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      })
    } finally {
      setAmostraCarregando(false)
    }
  }

  function alternarCanal(canal: string) {
    setForm((atual) => ({
      ...atual,
      canais: atual.canais.includes(canal)
        ? atual.canais.filter((item) => item !== canal)
        : [...atual.canais, canal],
    }))
  }

  function salvar() {
    const modeloFinal =
      form.tipo === "sdr_whatsapp" ? "auto" : form.modelo.trim()
    if (!form.nome.trim() || !modeloFinal || !form.system_prompt.trim()) {
      toast({
        title: "Preencha nome, modelo e prompt",
        variant: "destructive",
      })
      return
    }

    if (dialogo === "novo") {
      criar.mutate(
        {
          nome: form.nome,
          tipo: form.tipo,
          modelo: modeloFinal,
          temperatura:
            form.temperatura.trim() === "" ? 0.7 : Number(form.temperatura),
          system_prompt: form.system_prompt,
          canais: form.canais,
          horario_inicio: form.horario_inicio || null,
          horario_fim: form.horario_fim || null,
          limite_min_mes: form.limite_min_mes ? Number(form.limite_min_mes) : null,
          voice_enabled: form.voice_enabled,
          voice_reply_mode: form.voice_reply_mode,
          voice_name: form.voice_name || null,
          voice_speed: Math.min(2, Math.max(0.5, Number(form.voice_speed || 1))),
        },
        {
          onSuccess: () => {
            toast({ title: "Agente criado (pausado)." })
            setDialogo(null)
          },
          onError: (erro: any) =>
            toast({ title: "Erro ao criar", description: erro.message, variant: "destructive" }),
        }
      )
      return
    }

    if (agenteSel) {
      atualizarConfig.mutate(
        {
          id: agenteSel.id,
          dados: {
            nome: form.nome.trim(),
            tipo: form.tipo,
            modelo: modeloFinal,
            temperatura:
              form.temperatura.trim() === "" ? 0.7 : Number(form.temperatura),
            canais: form.canais,
            horario_inicio: form.horario_inicio || null,
            horario_fim: form.horario_fim || null,
            limite_min_mes: form.limite_min_mes ? Number(form.limite_min_mes) : null,
            voice_enabled: form.voice_enabled,
            voice_reply_mode: form.voice_reply_mode,
            voice_name: form.voice_name || null,
            voice_speed: Math.min(2, Math.max(0.5, Number(form.voice_speed || 1))),
          },
        },
        {
          onSuccess: () => {
            toast({ title: "Configuração atualizada." })
            setDialogo(null)
          },
          onError: (erro: any) =>
            toast({ title: "Erro ao salvar", description: erro.message, variant: "destructive" }),
        }
      )
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">INTELIGÊNCIA ARTIFICIAL</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Agentes de IA
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure personalidade, prompt, canais e limites de cada agente.
          </p>
        </div>
        {podeEditar && (
          <Button onClick={abrirNovo}>
            <Plus className="mr-2 h-4 w-4" />
            Novo agente
          </Button>
        )}
      </div>

      {isLoading && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      )}

      {!isLoading && agentes.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
          <Bot className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-lg font-semibold text-slate-900">
            Nenhum agente criado
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Crie o primeiro agente para atender WhatsApp ou fazer ligações.
          </p>
          {podeEditar && (
            <Button className="mt-4" onClick={abrirNovo}>
              <Plus className="mr-2 h-4 w-4" />
              Criar agente
            </Button>
          )}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {agentes.map((agente) => (
          <Card key={agente.id} className="surface-hover">
            <CardContent className="space-y-3 p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Bot className="h-[18px] w-[18px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {agente.nome}
                  </p>
                  <p className="text-xs text-slate-500">
                    {TIPO_AGENTE_LABEL[agente.tipo]} ·{" "}
                    {agente.tipo === "sdr_whatsapp" ||
                    ["auto", "automático", "automatico"].includes(
                      agente.modelo.trim().toLowerCase()
                    )
                      ? "Modelo da plataforma"
                      : agente.modelo}
                  </p>
                </div>
                <Badge
                  variant={agente.ativo ? "default" : "secondary"}
                  className="shrink-0 text-[10px]"
                >
                  {agente.ativo ? "Ativo" : "Pausado"}
                </Badge>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[10px]">
                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">
                  v{agente.versao_ativa}
                </span>
                {(agente.canais ?? []).map((canal) => (
                  <span
                    key={canal}
                    className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary"
                  >
                    {canal === "whatsapp" ? "WhatsApp" : "Telefone"}
                  </span>
                ))}
                {agente.limite_min_mes ? (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">
                    {agente.limite_min_mes} min/mês
                  </span>
                ) : null}
                {agente.tipo === "sdr_whatsapp" && agente.voice_enabled !== false ? (
                  <span className="rounded-full bg-violet-50 px-2 py-0.5 font-semibold text-violet-700">
                    Áudio:{" "}
                    {agente.voice_reply_mode === "audio"
                      ? "sempre áudio"
                      : agente.voice_reply_mode === "texto"
                        ? "sempre texto"
                        : "espelhar"}
                  </span>
                ) : null}
              </div>

              <p className="line-clamp-2 text-xs text-slate-500">
                {agente.system_prompt}
              </p>

              {podeEditar && (
                <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                  <Button size="sm" variant="outline" onClick={() => abrirConfig(agente)}>
                    <Pencil className="mr-1 h-3 w-3" />
                    Configurar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setAgenteSel(agente)
                      setVersoesAberta(true)
                    }}
                  >
                    <History className="mr-1 h-3 w-3" />
                    Versões
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setAgenteSel(agente)
                      setConhecimentoAberta(true)
                    }}
                  >
                    <BookOpen className="mr-1 h-3 w-3" />
                    Base
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className={agente.ativo ? "text-amber-600" : "text-emerald-600"}
                    onClick={() =>
                      atualizarConfig.mutate(
                        { id: agente.id, dados: { ativo: !agente.ativo } },
                        {
                          onSuccess: () =>
                            toast({
                              title: agente.ativo ? "Agente pausado." : "Agente ativado.",
                            }),
                        }
                      )
                    }
                  >
                    <Power className="mr-1 h-3 w-3" />
                    {agente.ativo ? "Pausar" : "Ativar"}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Criar/editar configuração */}
      <Dialog open={!!dialogo} onOpenChange={(valor) => !valor && setDialogo(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {dialogo === "novo" ? "Novo agente" : "Configurar agente"}
            </DialogTitle>
            <DialogDescription>
              O prompt fica versionado; alterações de prompt geram nova versão.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Nome *</Label>
              <Input
                value={form.nome}
                onChange={(evento) => setForm({ ...form, nome: evento.target.value })}
                placeholder="Ex.: Sofia"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Tipo</Label>
              <Select
                value={form.tipo}
                onValueChange={(valor) => setForm({ ...form, tipo: valor as TipoAgente })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sdr_whatsapp">SDR WhatsApp</SelectItem>
                  <SelectItem value="voz">Agente de voz</SelectItem>
                  <SelectItem value="closer" disabled>
                    Closer (em breve)
                  </SelectItem>
                  <SelectItem value="supervisor" disabled>
                    Supervisor (em breve)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Modelo</Label>
              {form.tipo === "sdr_whatsapp" ? (
                <>
                  <div className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-600">
                    Padrão da plataforma (definido pelo proprietário)
                  </div>
                  <p className="text-[11px] text-slate-500">
                    O modelo de texto é uma configuração nativa da plataforma e
                    não pode ser alterado pelo workspace.
                  </p>
                </>
              ) : (
                <>
                  <Input
                    value={form.modelo}
                    onChange={(evento) =>
                      setForm({ ...form, modelo: evento.target.value })
                    }
                    placeholder="Modelo do agente de voz"
                  />
                  <p className="text-[11px] text-slate-500">
                    Configuração específica do serviço de voz.
                  </p>
                </>
              )}
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Temperatura</Label>
              <Input
                type="number"
                step="0.1"
                min="0"
                max="2"
                value={form.temperatura}
                onChange={(evento) => setForm({ ...form, temperatura: evento.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Horário início</Label>
              <Input
                type="time"
                value={form.horario_inicio}
                onChange={(evento) =>
                  setForm({ ...form, horario_inicio: evento.target.value })
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Horário fim</Label>
              <Input
                type="time"
                value={form.horario_fim}
                onChange={(evento) => setForm({ ...form, horario_fim: evento.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Limite de minutos/mês</Label>
              <Input
                type="number"
                value={form.limite_min_mes}
                onChange={(evento) =>
                  setForm({ ...form, limite_min_mes: evento.target.value })
                }
                placeholder="Ex.: 300"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Canais</Label>
              <div className="flex gap-2">
                {CANAIS.map((canal) => (
                  <button
                    key={canal.valor}
                    type="button"
                    onClick={() => alternarCanal(canal.valor)}
                    className={`rounded-md border px-2 py-1 text-xs font-semibold ${
                      form.canais.includes(canal.valor)
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-slate-300 text-slate-500"
                    }`}
                  >
                    {canal.rotulo}
                  </button>
                ))}
              </div>
            </div>

            {form.tipo === "sdr_whatsapp" && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-800">
                    Áudio no WhatsApp
                  </p>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                    <input
                      type="checkbox"
                      checked={form.voice_enabled}
                      onChange={(e) =>
                        setForm({ ...form, voice_enabled: e.target.checked })
                      }
                    />
                    Ativar áudio
                  </label>
                </div>
                {form.voice_enabled && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-xs">Responder em</Label>
                        <Select
                          value={form.voice_reply_mode}
                          onValueChange={(valor) =>
                            setForm({ ...form, voice_reply_mode: valor })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="espelhar">
                              Espelhar o lead (padrão)
                            </SelectItem>
                            <SelectItem value="texto">Sempre texto</SelectItem>
                            <SelectItem value="audio">Sempre áudio</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Velocidade da voz</Label>
                        <Input
                          type="number"
                          step="0.1"
                          min="0.5"
                          max="2"
                          value={form.voice_speed}
                          onChange={(e) =>
                            setForm({ ...form, voice_speed: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-xs">Voz do agente</Label>
                        <div className="flex flex-wrap items-center gap-2">
                          <Select
                            value={form.voice_name}
                            onValueChange={(valor) =>
                              setForm({ ...form, voice_name: valor })
                            }
                          >
                            <SelectTrigger className="w-56">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {vozes.map((voz) => (
                                <SelectItem key={voz.id} value={voz.id}>
                                  {voz.rotulo}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={ouvirAmostra}
                            disabled={amostraCarregando}
                          >
                            {amostraCarregando ? "Gerando..." : "Ouvir amostra"}
                          </Button>
                        </div>
                        {amostraUrl && (
                          <audio controls src={amostraUrl} className="h-9 w-full max-w-sm" />
                        )}
                        <p className="text-[11px] text-slate-500">
                          Voz sintética padrão da plataforma. Respostas longas
                          são resumidas em áudio curto e o detalhe vai em texto.
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {dialogo === "novo" && (
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Prompt do sistema *</Label>
                <Textarea
                  value={form.system_prompt}
                  onChange={(evento) =>
                    setForm({ ...form, system_prompt: evento.target.value })
                  }
                  placeholder="Você é a Sofia, SDR da..."
                  className="min-h-[140px]"
                />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogo(null)}>
              Cancelar
            </Button>
            <Button onClick={salvar} disabled={criar.isPending || atualizarConfig.isPending}>
              {dialogo === "novo" ? "Criar agente" : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {agenteSel && (
        <VersoesDialog
          agente={agenteSel}
          aberto={versoesAberta}
          onOpenChange={setVersoesAberta}
          criarVersao={(prompt, motivo) =>
            criarVersao.mutate(
              { agente: agenteSel, systemPrompt: prompt, motivo },
              {
                onSuccess: () => toast({ title: "Nova versão criada (não ativa)." }),
                onError: (erro: any) =>
                  toast({ title: "Erro", description: erro.message, variant: "destructive" }),
              }
            )
          }
          ativarVersao={(versao) =>
            ativarVersao.mutate(
              { agente: agenteSel, versao },
              {
                onSuccess: () => toast({ title: `Versão v${versao.versao} ativada.` }),
                onError: (erro: any) =>
                  toast({ title: "Erro", description: erro.message, variant: "destructive" }),
              }
            )
          }
        />
      )}

      {agenteSel && (
        <ConhecimentoDialog
          agente={agenteSel}
          aberto={conhecimentoAberta}
          onOpenChange={setConhecimentoAberta}
        />
      )}
    </div>
  )
}

function VersoesDialog({
  agente,
  aberto,
  onOpenChange,
  criarVersao,
  ativarVersao,
}: {
  agente: Agente
  aberto: boolean
  onOpenChange: (valor: boolean) => void
  criarVersao: (prompt: string, motivo: string) => void
  ativarVersao: (versao: VersaoAgente) => void
}) {
  const { versoes } = useVersoes(agente.id)
  const [prompt, setPrompt] = useState("")
  const [motivo, setMotivo] = useState("")
  const [comparar, setComparar] = useState<VersaoAgente | null>(null)

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Versões de {agente.nome}</DialogTitle>
          <DialogDescription>
            Ativa: v{agente.versao_ativa}. Ativar uma versão registra auditoria.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          {versoes.map((versao) => (
            <div
              key={versao.id}
              className="flex flex-wrap items-start gap-2 rounded-lg border border-slate-200 p-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">v{versao.versao}</span>
                  {versao.versao === agente.versao_ativa && (
                    <Badge className="text-[10px]">Ativa</Badge>
                  )}
                  <span className="text-[11px] text-slate-400">
                    {new Date(versao.created_at).toLocaleDateString("pt-BR")}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{versao.motivo ?? "Sem motivo"}</p>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                  {versao.system_prompt}
                </p>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setComparar(versao)}>
                  Ver
                </Button>
                {versao.versao !== agente.versao_ativa && (
                  <Button size="sm" variant="outline" onClick={() => ativarVersao(versao)}>
                    <Check className="mr-1 h-3 w-3" />
                    Ativar
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>

        {comparar && (
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-bold text-slate-500">
                v{comparar.versao}
              </p>
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-2 text-[11px]">
                {comparar.system_prompt}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-xs font-bold text-slate-500">
                v{agente.versao_ativa} (ativa)
              </p>
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-2 text-[11px]">
                {versoes.find((item) => item.versao === agente.versao_ativa)?.system_prompt ??
                  agente.system_prompt}
              </pre>
            </div>
          </div>
        )}

        <div className="space-y-2 rounded-lg border border-dashed border-slate-300 p-3">
          <p className="text-xs font-bold text-slate-600">Nova versão</p>
          <Textarea
            value={prompt}
            onChange={(evento) => setPrompt(evento.target.value)}
            placeholder="Cole o novo prompt..."
            className="min-h-[100px]"
          />
          <Input
            value={motivo}
            onChange={(evento) => setMotivo(evento.target.value)}
            placeholder="Motivo da mudança (ex.: reduzir objeção de preço)"
          />
          <Button
            disabled={!prompt.trim()}
            onClick={() => {
              criarVersao(prompt, motivo || "Nova versão")
              setPrompt("")
              setMotivo("")
            }}
          >
            <Plus className="mr-1 h-4 w-4" />
            Criar versão
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function ConhecimentoDialog({
  agente,
  aberto,
  onOpenChange,
}: {
  agente: Agente
  aberto: boolean
  onOpenChange: (valor: boolean) => void
}) {
  const { itens, criar, excluir } = useConhecimento(agente.id)
  const [titulo, setTitulo] = useState("")
  const [conteudo, setConteudo] = useState("")

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Base de conhecimento — {agente.nome}</DialogTitle>
          <DialogDescription>
            FAQs, políticas e catálogo usados para responder com precisão.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          {itens.length === 0 && (
            <p className="text-xs text-slate-500">Nenhum item cadastrado.</p>
          )}
          {itens.map((item) => (
            <div key={item.id} className="rounded-lg border border-slate-200 p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">{item.titulo}</p>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-destructive"
                  onClick={() => excluir.mutate(item.id)}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
              <p className="line-clamp-3 text-xs text-slate-600">{item.conteudo}</p>
            </div>
          ))}
        </div>

        <div className="space-y-2 rounded-lg border border-dashed border-slate-300 p-3">
          <Input
            value={titulo}
            onChange={(evento) => setTitulo(evento.target.value)}
            placeholder="Título (ex.: Formas de pagamento)"
          />
          <Textarea
            value={conteudo}
            onChange={(evento) => setConteudo(evento.target.value)}
            placeholder="Conteúdo..."
          />
          <Button
            disabled={!titulo.trim() || !conteudo.trim()}
            onClick={() => {
              criar.mutate(
                { titulo, conteudo },
                {
                  onSuccess: () => {
                    setTitulo("")
                    setConteudo("")
                  },
                }
              )
            }}
          >
            <Plus className="mr-1 h-4 w-4" />
            Adicionar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
