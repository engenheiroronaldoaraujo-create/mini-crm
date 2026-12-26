"use client"

import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  CheckCircle2,
  PhoneCall,
  Plus,
  Save,
  Trash2,
  AlertTriangle,
} from "lucide-react"
import { useEquipe } from "@/hooks/use-equipe"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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
import { formatPhone } from "@/lib/utils"

interface TelephonyConfig {
  id: string
  provider_label: string
  sip_host: string
  sip_port: number
  transport: string
  sip_username: string
  auth_username: string | null
  caller_id: string | null
  did_number: string | null
  endpoint_name: string
  codecs: string[]
  dtmf_mode: string
  dial_strip_country: boolean
  dial_prefix: string | null
  concurrent_channels: number
  active: boolean
  registration_status: string
  last_error: string | null
  last_checked_at: string | null
  last_test_at: string | null
  hasPassword?: boolean
  password_hint?: string | null
}

interface TransferTarget {
  id: string
  tipo: string
  rotulo: string
  destino: string
  endpoint_name: string | null
  priority: number
  active: boolean
}

const CODECS = ["PCMU", "PCMA", "G722", "OPUS", "G729"]
const FORM_PADRAO = {
  providerLabel: "Genérico (SIP padrão)",
  sipHost: "",
  sipPort: "5060",
  transport: "udp",
  sipUsername: "",
  authUsername: "",
  callerId: "",
  didNumber: "",
  dtmfMode: "auto",
  dialStripCountry: false,
  dialPrefix: "",
  concurrentChannels: "1",
  active: true,
}

export function TelephonyConfigCard() {
  const { podeGerenciar } = useEquipe()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [form, setForm] = useState(FORM_PADRAO)
  const [password, setPassword] = useState("")
  const [codecs, setCodecs] = useState<string[]>(["PCMU", "PCMA", "G722"])
  const [avancado, setAvancado] = useState(false)

  const { data } = useQuery({
    queryKey: ["telephony-config"],
    queryFn: async () => {
      const resposta = await fetch("/api/telephony/config", { cache: "no-store" })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar SIP.")
      return corpo.config as TelephonyConfig | null
    },
  })

  useEffect(() => {
    if (!data) return
    setForm({
      providerLabel: data.provider_label,
      sipHost: data.sip_host,
      sipPort: String(data.sip_port),
      transport: data.transport,
      sipUsername: data.sip_username,
      authUsername: data.auth_username || "",
      callerId: data.caller_id || "",
      didNumber: data.did_number || "",
      dtmfMode: data.dtmf_mode,
      dialStripCountry: data.dial_strip_country,
      dialPrefix: data.dial_prefix || "",
      concurrentChannels: String(data.concurrent_channels),
      active: data.active,
    })
    setCodecs(data.codecs?.length ? data.codecs : ["PCMU", "PCMA"])
  }, [data?.id])

  const salvar = useMutation({
    mutationFn: async () => {
      const resposta = await fetch("/api/telephony/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, password, codecs }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao salvar SIP.")
    },
    onSuccess: () => {
      setPassword("")
      toast({ title: "Configuração SIP salva." })
      queryClient.invalidateQueries({ queryKey: ["telephony-config"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao salvar SIP",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const testar = useMutation({
    mutationFn: async () => {
      const resposta = await fetch("/api/telephony/test", { method: "POST" })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha no teste SIP.")
      return corpo
    },
    onSuccess: () => {
      toast({ title: "Tronco testado. Endpoint sincronizado no Asterisk." })
      queryClient.invalidateQueries({ queryKey: ["telephony-config"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Falha no teste de tronco",
        description: erro.message || "Verifique host, credenciais e o serviço de voz.",
        variant: "destructive",
      }),
  })

  const statusLabel = useMemo(() => {
    if (!data) return "Não configurado"
    if (data.registration_status === "registered") return "Registrado"
    if (data.registration_status === "syncing") return "Sincronizando"
    return data.registration_status
  }, [data])

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <PhoneCall className="h-4 w-4 text-primary" />
          Telefonia SIP (padrão PJSIP)
        </CardTitle>
        <Badge
          variant={data?.registration_status === "registered" ? "default" : "secondary"}
          className="text-[10px]"
        >
          {statusLabel}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-slate-600">
          Informe o tronco SIP da sua operadora. O Fluana provisiona o endpoint
          PJSIP automaticamente; você não precisa acessar o Asterisk.
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Provedor / modelo">
            <Select
              value={form.providerLabel}
              disabled={!podeGerenciar}
              onValueChange={(valor) =>
                setForm({
                  ...form,
                  providerLabel: valor,
                  dialStripCountry:
                    valor.toLowerCase().includes("sobreip") ||
                    form.dialStripCountry,
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Genérico (SIP padrão)">Genérico (SIP padrão)</SelectItem>
                <SelectItem value="SobreIP">SobreIP</SelectItem>
                <SelectItem value="Twilio Elastic SIP">Twilio Elastic SIP</SelectItem>
                <SelectItem value="Telnyx">Telnyx</SelectItem>
                <SelectItem value="Outro provedor SIP">Outro provedor SIP</SelectItem>
              </SelectContent>
            </Select>
          </Campo>

          <Campo rotulo="Host SIP *">
            <Input
              value={form.sipHost}
              disabled={!podeGerenciar}
              onChange={(e) => setForm({ ...form, sipHost: e.target.value })}
              placeholder="sip.provedor.com.br"
            />
          </Campo>

          {avancado && (
            <Campo rotulo="Porta">
              <Input
                type="number"
                min={1}
                max={65535}
                value={form.sipPort}
                disabled={!podeGerenciar}
                onChange={(e) => setForm({ ...form, sipPort: e.target.value })}
              />
            </Campo>
          )}

          {avancado && (
            <Campo rotulo="Transporte">
              <Select
                value={form.transport}
                disabled={!podeGerenciar}
                onValueChange={(valor) => setForm({ ...form, transport: valor })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="udp">UDP</SelectItem>
                  <SelectItem value="tcp">TCP</SelectItem>
                  <SelectItem value="tls">TLS</SelectItem>
                </SelectContent>
              </Select>
            </Campo>
          )}

          <Campo rotulo="Usuário SIP *">
            <Input
              value={form.sipUsername}
              disabled={!podeGerenciar}
              onChange={(e) => setForm({ ...form, sipUsername: e.target.value })}
              placeholder="Usuário/ramal do provedor"
            />
          </Campo>

          {avancado && (
            <Campo rotulo="Usuário de autenticação">
              <Input
                value={form.authUsername}
                disabled={!podeGerenciar}
                onChange={(e) => setForm({ ...form, authUsername: e.target.value })}
                placeholder="Opcional — padrão: usuário SIP"
              />
            </Campo>
          )}

          <Campo rotulo="Senha do tronco">
            <Input
              type="password"
              autoComplete="new-password"
              value={password}
              disabled={!podeGerenciar}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                data?.hasPassword
                  ? `Cadastrada${data.password_hint ? ` (final ${data.password_hint})` : ""} — deixe em branco para manter`
                  : "Senha do provedor SIP"
              }
            />
          </Campo>

          <Campo rotulo="Caller ID (número apresentado)">
            <Input
              value={form.callerId}
              disabled={!podeGerenciar}
              onChange={(e) => setForm({ ...form, callerId: e.target.value })}
              placeholder="Ex.: 5511999999999"
            />
          </Campo>

          <Campo rotulo="DID para receber ligações">
            <Input
              value={form.didNumber}
              disabled={!podeGerenciar}
              onChange={(e) => setForm({ ...form, didNumber: e.target.value })}
              placeholder="Ex.: 5511300000000"
            />
          </Campo>

          {avancado && (
            <Campo rotulo="DTMF">
              <Select
                value={form.dtmfMode}
                disabled={!podeGerenciar}
                onValueChange={(valor) => setForm({ ...form, dtmfMode: valor })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Automático (RFC 2833)</SelectItem>
                  <SelectItem value="rfc2833">RFC 2833</SelectItem>
                  <SelectItem value="sipinfo">SIP INFO</SelectItem>
                  <SelectItem value="inband">In-band</SelectItem>
                </SelectContent>
              </Select>
            </Campo>
          )}

          {avancado && (
            <Campo rotulo="Prefixo de discagem">
              <Input
                value={form.dialPrefix}
                disabled={!podeGerenciar}
                onChange={(e) => setForm({ ...form, dialPrefix: e.target.value })}
                placeholder="Opcional"
              />
            </Campo>
          )}

          {avancado && (
            <Campo rotulo="Canais simultâneos">
              <Input
                type="number"
                min={1}
                max={20}
                value={form.concurrentChannels}
                disabled={!podeGerenciar}
                onChange={(e) =>
                  setForm({ ...form, concurrentChannels: e.target.value })
                }
              />
            </Campo>
          )}
        </div>

        {avancado && (
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-600">Codecs</p>
            <div className="flex flex-wrap gap-2">
              {CODECS.map((codec) => {
                const ativo = codecs.includes(codec)
                return (
                  <button
                    key={codec}
                    type="button"
                    disabled={!podeGerenciar}
                    onClick={() =>
                      setCodecs((atual) =>
                        ativo
                          ? atual.filter((item) => item !== codec)
                          : [...atual, codec]
                      )
                    }
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      ativo
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-slate-200 text-slate-500"
                    }`}
                  >
                    {codec}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {avancado && (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={form.dialStripCountry}
              disabled={!podeGerenciar}
              onChange={(e) =>
                setForm({ ...form, dialStripCountry: e.target.checked })
              }
            />
            Provedor espera número nacional (remover código 55 ao discar)
          </label>
        )}

        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 px-0 text-xs text-slate-500"
          onClick={() => setAvancado((atual) => !atual)}
        >
          {avancado ? "Ocultar" : "Mostrar"} opções avançadas de SIP
        </Button>

        {data?.last_error && (
          <p className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
            <AlertTriangle className="h-3.5 w-3.5" />
            {data.last_error}
          </p>
        )}
        {data?.endpoint_name && (
          <p className="text-[11px] text-slate-400">
            Endpoint gerado: <strong>{data.endpoint_name}</strong> · última
            verificação:{" "}
            {data.last_checked_at
              ? new Date(data.last_checked_at).toLocaleString("pt-BR")
              : "—"}
          </p>
        )}

        {podeGerenciar ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
              <Save className="mr-2 h-4 w-4" />
              {salvar.isPending ? "Salvando..." : "Salvar tronco SIP"}
            </Button>
            <Button
              variant="outline"
              onClick={() => testar.mutate()}
              disabled={testar.isPending || !data}
            >
              <CheckCircle2 className="mr-2 h-4 w-4" />
              {testar.isPending ? "Testando..." : "Testar tronco"}
            </Button>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Somente proprietário ou administrador pode alterar a telefonia.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

export function TransferTargetsCard() {
  const { membros, podeEditar } = useEquipe()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [tipo, setTipo] = useState("callback")
  const [rotulo, setRotulo] = useState("")
  const [destino, setDestino] = useState("")
  const [endpointName, setEndpointName] = useState("")
  const [userId, setUserId] = useState("nenhum")
  const [priority, setPriority] = useState("100")

  const { data = [] } = useQuery({
    queryKey: ["transfer-targets"],
    queryFn: async () => {
      const resposta = await fetch("/api/telephony/targets", { cache: "no-store" })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao carregar destinos.")
      return (corpo.targets ?? []) as TransferTarget[]
    },
  })

  const criar = useMutation({
    mutationFn: async () => {
      const resposta = await fetch("/api/telephony/targets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo,
          rotulo,
          destino,
          endpointName: endpointName || undefined,
          userId: userId === "nenhum" ? undefined : userId,
          priority: Number(priority),
          active: true,
        }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao criar destino.")
    },
    onSuccess: () => {
      setRotulo("")
      setDestino("")
      setEndpointName("")
      setUserId("nenhum")
      toast({ title: "Destino de transferência cadastrado." })
      queryClient.invalidateQueries({ queryKey: ["transfer-targets"] })
    },
    onError: (erro: any) =>
      toast({
        title: "Erro ao cadastrar destino",
        description: erro.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  const remover = useMutation({
    mutationFn: async (id: string) => {
      const resposta = await fetch(
        `/api/telephony/targets?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      )
      if (!resposta.ok) {
        const corpo = await resposta.json().catch(() => null)
        throw new Error(corpo?.erro || "Falha ao remover destino.")
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["transfer-targets"] }),
  })

  const placeholder =
    tipo === "callback"
      ? "Telefone do consultor (com DDD)"
      : tipo === "extensao"
        ? "Ex.: 2001"
        : "Usuário WebRTC (ex.: consultor01)"

  return (
    <Card>
      <CardHeader>
        <CardTitle>Destinos de transferência</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-slate-600">
          Para onde a IA transfere quando o cliente pede uma pessoa ou quando a
          campanha está no modo discadora. A ordem de prioridade é respeitada.
        </p>

        <div className="space-y-2">
          {data.length === 0 && (
            <p className="text-xs text-slate-500">
              Nenhum destino configurado. Sem destino, o pedido de humano vira
              tarefa de retorno para a equipe.
            </p>
          )}
          {data.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-3 py-2"
            >
              <Badge variant="outline" className="text-[10px] uppercase">
                {item.tipo}
              </Badge>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {item.rotulo}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {item.tipo === "callback"
                    ? formatPhone(item.destino)
                    : item.destino}
                  {item.endpoint_name ? ` · endpoint ${item.endpoint_name}` : ""} ·
                  prioridade {item.priority}
                </p>
              </div>
              {podeEditar && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-destructive"
                  onClick={() => remover.mutate(item.id)}
                  title="Remover destino"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          ))}
        </div>

        {podeEditar && (
          <div className="space-y-3 rounded-lg border border-dashed border-slate-300 p-3">
            <p className="text-xs font-bold text-slate-600">Novo destino</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Campo rotulo="Tipo">
                <Select value={tipo} onValueChange={setTipo}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="callback">Callback (celular)</SelectItem>
                    <SelectItem value="extensao">Extensão SIP</SelectItem>
                    <SelectItem value="webrtc">Softphone WebRTC</SelectItem>
                  </SelectContent>
                </Select>
              </Campo>
              <Campo rotulo="Rótulo *">
                <Input
                  value={rotulo}
                  onChange={(e) => setRotulo(e.target.value)}
                  placeholder="Ex.: Consultor de plantão"
                />
              </Campo>
              <Campo rotulo="Destino *">
                <Input
                  value={destino}
                  onChange={(e) => setDestino(e.target.value)}
                  placeholder={placeholder}
                />
              </Campo>
              <Campo rotulo="Endpoint (opcional)">
                <Input
                  value={endpointName}
                  onChange={(e) => setEndpointName(e.target.value)}
                  placeholder="Endpoint PJSIP específico"
                />
              </Campo>
              <Campo rotulo="Consultor responsável">
                <Select value={userId} onValueChange={setUserId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nenhum">Nenhum / fila geral</SelectItem>
                    {membros
                      .filter((membro) => membro.active)
                      .map((membro) => (
                        <SelectItem key={membro.user_id} value={membro.user_id}>
                          {membro.email || membro.user_id.slice(0, 8)}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </Campo>
              <Campo rotulo="Prioridade (menor primeiro)">
                <Input
                  type="number"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                />
              </Campo>
            </div>
            <Button
              onClick={() => criar.mutate()}
              disabled={criar.isPending || !rotulo.trim() || !destino.trim()}
            >
              <Plus className="mr-1 h-4 w-4" />
              Cadastrar destino
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function Campo({
  rotulo,
  children,
}: {
  rotulo: string
  children: React.ReactNode
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{rotulo}</Label>
      {children}
    </div>
  )
}
