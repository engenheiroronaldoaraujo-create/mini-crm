"use client"

import { useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Mic, MicOff, PhoneCall, PhoneIncoming, PhoneOff } from "lucide-react"
import { useEquipe } from "@/hooks/use-equipe"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type EstadoSoftphone =
  | "desconectado"
  | "conectando"
  | "registrado"
  | "tocando"
  | "em_chamada"
  | "erro"

interface Destino {
  id: string
  tipo: string
  rotulo: string
  destino: string
  user_id: string | null
  endpoint_name: string | null
}

export function SoftphoneWebRTC() {
  const { usuario } = useEquipe()
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const simpleUserRef = useRef<unknown>(null)
  const [estado, setEstado] = useState<EstadoSoftphone>("desconectado")
  const [erro, setErro] = useState("")
  const [extensao, setExtensao] = useState("")
  const [senha, setSenha] = useState("")
  const [mudo, setMudo] = useState(false)

  const wsUrl = process.env.NEXT_PUBLIC_SIP_WS_URL || ""
  const dominio = process.env.NEXT_PUBLIC_SIP_DOMAIN || ""

  const { data: destinos = [] } = useQuery({
    queryKey: ["transfer-targets-softphone"],
    queryFn: async () => {
      const resposta = await fetch("/api/telephony/targets", { cache: "no-store" })
      if (!resposta.ok) return []
      const corpo = await resposta.json().catch(() => null)
      return ((corpo?.targets ?? []) as Destino[]).filter(
        (item) => item.tipo === "webrtc"
      )
    },
  })

  const meuDestino = destinos.find((item) => item.user_id === usuario?.id)

  useEffect(() => {
    if (meuDestino?.destino && !extensao) setExtensao(meuDestino.destino)
  }, [meuDestino?.destino, extensao])

  useEffect(() => {
    return () => {
      const user = simpleUserRef.current as
        | { disconnect?: () => Promise<void> }
        | null
      void user?.disconnect?.().catch(() => undefined)
      simpleUserRef.current = null
    }
  }, [])

  async function conectar() {
    setErro("")
    if (!wsUrl) {
      setErro("NEXT_PUBLIC_SIP_WS_URL não configurada.")
      setEstado("erro")
      return
    }
    if (!extensao.trim() || !senha) {
      setErro("Informe extensão e senha do ramal WebRTC.")
      setEstado("erro")
      return
    }
    if (!dominio) {
      setErro("NEXT_PUBLIC_SIP_DOMAIN não configurado.")
      setEstado("erro")
      return
    }
    try {
      setEstado("conectando")
      const sip = await import("sip.js")
      const SimpleUserCtor = (sip as unknown as {
        SimpleUser: new (
          server: string,
          options: Record<string, unknown>
        ) => {
          delegate?: unknown
          connect: () => Promise<void>
          register: () => Promise<void>
          answer: () => Promise<void>
          decline: () => Promise<void>
          hangup: () => Promise<void>
          mute: () => void
          unmute: () => void
          disconnect: () => Promise<void>
        }
      }).SimpleUser

      const user = new SimpleUserCtor(wsUrl, {
        aor: `sip:${extensao.trim()}@${dominio}`,
        media: {
          constraints: { audio: true, video: false },
          remote: { audio: audioRef.current || undefined },
        },
        userAgentOptions: {
          authorizationUsername: extensao.trim(),
          authorizationPassword: senha,
          transportOptions: { server: wsUrl },
        },
        delegate: {
          onCallCreated: () => setEstado("tocando"),
          onCallAnswered: () => setEstado("em_chamada"),
          onCallHangup: () => setEstado("registrado"),
          onCallHold: () => undefined,
        },
      })
      simpleUserRef.current = user
      await user.connect()
      await user.register()
      setEstado("registrado")
    } catch (erroLogin: unknown) {
      console.error("[softphone] falha ao registrar:", erroLogin)
      setErro(
        erroLogin instanceof Error
          ? erroLogin.message
          : "Falha ao registrar o ramal WebRTC."
      )
      setEstado("erro")
      simpleUserRef.current = null
    }
  }

  async function desligar() {
    const user = simpleUserRef.current as
      | { hangup?: () => Promise<void>; disconnect?: () => Promise<void> }
      | null
    try {
      await user?.hangup?.()
    } catch {
      // ignore
    }
    try {
      await user?.disconnect?.()
    } catch {
      // ignore
    }
    simpleUserRef.current = null
    setEstado("desconectado")
    setMudo(false)
  }

  async function atender() {
    const user = simpleUserRef.current as { answer?: () => Promise<void> } | null
    try {
      await user?.answer?.()
      setEstado("em_chamada")
    } catch (erroAtender) {
      setErro(
        erroAtender instanceof Error ? erroAtender.message : "Falha ao atender."
      )
    }
  }

  async function recusar() {
    const user = simpleUserRef.current as { decline?: () => Promise<void> } | null
    try {
      await user?.decline?.()
    } catch {
      // ignore
    }
    setEstado("registrado")
  }

  function alternarMudo() {
    const user = simpleUserRef.current as
      | { mute?: () => void; unmute?: () => void }
      | null
    if (mudo) user?.unmute?.()
    else user?.mute?.()
    setMudo((valor) => !valor)
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <PhoneIncoming className="h-4 w-4 text-primary" />
          Softphone WebRTC — receber transferências
        </CardTitle>
        <Badge
          variant={
            estado === "registrado" || estado === "em_chamada"
              ? "default"
              : estado === "erro"
                ? "destructive"
                : "secondary"
          }
          className="text-[10px]"
        >
          {estado === "registrado"
            ? "Online"
            : estado === "em_chamada"
              ? "Em chamada"
              : estado === "tocando"
                ? "Chamada entrando"
                : estado === "conectando"
                  ? "Conectando"
                  : estado === "erro"
                    ? "Erro"
                    : "Offline"}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <audio ref={audioRef} autoPlay />
        {!wsUrl ? (
          <div className="space-y-2 text-sm text-slate-600">
            <p>
              O softphone WebRTC fica ativo quando o Asterisk publica o transporte
              WSS/TLS. Configure <code>NEXT_PUBLIC_SIP_WS_URL</code> e{" "}
              <code>NEXT_PUBLIC_SIP_DOMAIN</code>, crie o endpoint WebRTC do
              consultor no Asterisk e cadastre-o como destino WebRTC acima.
            </p>
            <p className="text-xs text-slate-500">
              Endpoints WebRTC cadastrados:{" "}
              {destinos.length
                ? destinos.map((item) => item.rotulo).join(", ")
                : "nenhum"}
            </p>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Extensão WebRTC</Label>
                <Input
                  value={extensao}
                  onChange={(e) => setExtensao(e.target.value)}
                  placeholder="Ex.: consultor01"
                  disabled={estado === "registrado" || estado === "em_chamada"}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Senha do ramal</Label>
                <Input
                  type="password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Senha do endpoint no Asterisk"
                  disabled={estado === "registrado" || estado === "em_chamada"}
                />
              </div>
            </div>
            {erro && (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {erro}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {estado === "desconectado" || estado === "erro" ? (
                <Button onClick={conectar} disabled={!extensao.trim() || !senha}>
                  <PhoneCall className="mr-2 h-4 w-4" />
                  Ficar online
                </Button>
              ) : null}
              {estado === "tocando" && (
                <>
                  <Button onClick={atender}>
                    <PhoneIncoming className="mr-2 h-4 w-4" />
                    Atender transferência
                  </Button>
                  <Button variant="destructive" onClick={recusar}>
                    Recusar
                  </Button>
                </>
              )}
              {estado === "em_chamada" && (
                <>
                  <Button variant="outline" onClick={alternarMudo}>
                    {mudo ? (
                      <MicOff className="mr-2 h-4 w-4" />
                    ) : (
                      <Mic className="mr-2 h-4 w-4" />
                    )}
                    {mudo ? "Ativar microfone" : "Silenciar"}
                  </Button>
                  <Button variant="destructive" onClick={desligar}>
                    <PhoneOff className="mr-2 h-4 w-4" />
                    Encerrar
                  </Button>
                </>
              )}
              {(estado === "registrado" || estado === "conectando") && (
                <Button variant="outline" onClick={desligar}>
                  <PhoneOff className="mr-2 h-4 w-4" />
                  Sair
                </Button>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Quando a IA transfere, o Asterisk chama este endpoint WebRTC e faz a
              ponte com o cliente. Mantenha esta aba aberta como consultor online.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}
