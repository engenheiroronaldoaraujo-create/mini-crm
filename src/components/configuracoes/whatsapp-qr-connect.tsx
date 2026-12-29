"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  Camera,
  CheckCircle2,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Trash2,
  XCircle,
} from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { StatusLabel } from "@/components/ui/status-dot"
import { formatPhone } from "@/lib/utils"

export interface InstanciaWhatsAppUI {
  id: string
  instancia: string
  rotulo: string | null
  modo: "controlled" | "official"
  ativo: boolean
  connection_status?: string | null
  phone_number?: string | null
  webhook_configured?: boolean | null
  history_synced_at?: string | null
  created_at: string
}

interface QrState {
  instancia: string
  qrcode: string | null
  connected: boolean
  webhookConfigurado: boolean
  webhookErro: string | null
  expiresAt: number
}

export function WhatsAppQrConnect({
  instances,
  podeGerenciar,
  onChanged,
}: {
  instances: InstanciaWhatsAppUI[]
  podeGerenciar: boolean
  onChanged: () => void
}) {
  const { toast } = useToast()
  const [rotulo, setRotulo] = useState("")
  const [manualInstancia, setManualInstancia] = useState("")
  const [manualRotulo, setManualRotulo] = useState("")
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [erroWebhook, setErroWebhook] = useState<string | null>(null)
  const [qr, setQr] = useState<QrState | null>(null)
  const [restante, setRestante] = useState(0)
  const [sincronizando, setSincronizando] = useState<string | null>(null)
  const qrRef = useRef<QrState | null>(null)
  qrRef.current = qr

  const finalizar = useCallback(() => {
    setQr(null)
    setRotulo("")
    onChanged()
  }, [onChanged])

  const sincronizar = useCallback(
    async (instancia: string, opcoes?: { automatico?: boolean }) => {
      if (!instancia) return
      setSincronizando(instancia)
      if (opcoes?.automatico) {
        toast({
          title: "Sincronizando histórico do WhatsApp…",
          description: "Importando conversas e mensagens já existentes na Evolution.",
        })
      }
      try {
        let pagina = 0
        let conversasCriadas = 0
        let mensagensImportadas = 0
        let mensagensIgnoradas = 0
        let chatsIgnorados = 0
        let erros = 0
        let truncado = false
        let totalChats = 0
        // Cada página processa um lote de chats para caber no tempo da função
        // serverless; o laço continua até cobrir todas as conversas.
        for (let rodada = 0; rodada < 200; rodada++) {
          const resposta = await fetch("/api/whatsapp/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ instancia, paginaChats: pagina }),
          })
          const corpo = await resposta.json().catch(() => null)
          if (!resposta.ok) {
            throw new Error(corpo?.erro || "Falha ao sincronizar o histórico.")
          }
          totalChats = corpo?.chatsEncontrados ?? totalChats
          conversasCriadas += corpo?.conversasCriadas ?? 0
          mensagensImportadas += corpo?.mensagensImportadas ?? 0
          mensagensIgnoradas += corpo?.mensagensIgnoradas ?? 0
          chatsIgnorados += corpo?.chatsIgnorados ?? 0
          if (corpo?.truncado) truncado = true
          erros += Array.isArray(corpo?.erros) ? corpo.erros.length : 0
          if (!corpo?.temMaisChats) break
          pagina++
          toast({
            title: "Sincronizando histórico do WhatsApp…",
            description: `Lote ${pagina + 1} · ${totalChats} conversa(s) encontrada(s)`,
          })
        }
        const partes = [
          `${conversasCriadas} conversa(s) nova(s)`,
          `${mensagensImportadas} mensagem(ns) importada(s)`,
        ]
        if (mensagensIgnoradas) {
          partes.push(`${mensagensIgnoradas} já estavam no CRM`)
        }
        if (chatsIgnorados) {
          partes.push(
            `${chatsIgnorados} contato(s) @lid sem telefone visível ignorado(s)`
          )
        }
        if (truncado) {
          partes.push("algumas conversas atingiram o limite de mensagens por chat")
        }
        if (erros) {
          partes.push(`${erros} conversa(s) com erro`)
        }
        toast({
          title: "Histórico sincronizado",
          description: partes.join(" · "),
        })
        onChanged()
      } catch (e: any) {
        toast({
          title: "Erro ao sincronizar histórico",
          description: e?.message || "Tente novamente.",
          variant: "destructive",
        })
      } finally {
        setSincronizando(null)
      }
    },
    [toast, onChanged]
  )

  async function iniciar(instanciaExistente?: string) {
    setCarregando(true)
    setErro(null)
    try {
      const resposta = await fetch("/api/whatsapp/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rotulo: rotulo.trim() || undefined,
          instancia: instanciaExistente,
        }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao gerar o QR Code.")
      if (corpo.connected) {
        toast({ title: "WhatsApp já conectado." })
        finalizar()
        return
      }
      setQr({
        instancia: corpo.instancia,
        qrcode: corpo.qrcode,
        connected: false,
        webhookConfigurado: Boolean(corpo.webhookConfigurado),
        webhookErro: corpo.webhookErro ?? null,
        expiresAt: Date.now() + (corpo.expiresInSeconds ?? 60) * 1000,
      })
      onChanged()
      if (corpo.webhookErro) {
        toast({
          title: "QR gerado, mas o webhook não foi registrado",
          description: corpo.webhookErro,
          variant: "destructive",
        })
      }
    } catch (e: any) {
      setErro(e.message || "Não foi possível conectar.")
      toast({
        title: "Erro ao conectar WhatsApp",
        description: e.message,
        variant: "destructive",
      })
    } finally {
      setCarregando(false)
    }
  }

  // Atualiza contagem do QR e consulta o estado da conexão a cada 4s.
  useEffect(() => {
    if (!qr || qr.connected) return
    const timer = setInterval(async () => {
      const atual = qrRef.current
      if (!atual || atual.connected) return
      setRestante(Math.max(0, Math.ceil((atual.expiresAt - Date.now()) / 1000)))
      try {
        const resposta = await fetch(
          `/api/whatsapp/connect?instancia=${encodeURIComponent(atual.instancia)}`,
          { cache: "no-store" }
        )
        if (!resposta.ok) return
        const corpo = await resposta.json()
        if (corpo.connected) {
          setQr({ ...atual, connected: true, qrcode: null })
          toast({
            title: corpo.webhookErro
              ? "WhatsApp conectado, mas o webhook precisa de atenção"
              : "WhatsApp conectado!",
            description:
              corpo.webhookErro ||
              (corpo.phone
                ? `Número ${formatPhone(corpo.phone)} vinculado.`
                : "Webhook registrado automaticamente."),
            variant: corpo.webhookErro ? "destructive" : "default",
          })
          finalizar()
          void sincronizar(atual.instancia, { automatico: true })
        }
      } catch {
        // mantém tentativa no próximo ciclo
      }
    }, 4000)
    return () => clearInterval(timer)
  }, [qr, finalizar, sincronizar])

  async function vincularManual() {
    setCarregando(true)
    const instanciaVinculada = manualInstancia.trim()
    try {
      const resposta = await fetch("/api/whatsapp/connect", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "vincular",
          instancia: instanciaVinculada,
          rotulo: manualRotulo.trim() || undefined,
        }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao vincular instância.")
      setErroWebhook(corpo.webhookConfigurado ? null : corpo.webhookErro || null)
      toast({
        title: corpo.webhookConfigurado
          ? "Instância vinculada e webhook confirmado."
          : "Instância vinculada, mas o webhook não foi confirmado",
        description: corpo.webhookConfigurado
          ? undefined
          : corpo.webhookErro || "Verifique o botão 'Registrar webhook' abaixo.",
        variant: corpo.webhookConfigurado ? "default" : "destructive",
      })
      setManualInstancia("")
      setManualRotulo("")
      onChanged()
      if (corpo.connected) {
        void sincronizar(instanciaVinculada, { automatico: true })
      }
    } catch (e: any) {
      toast({
        title: "Erro ao vincular instância",
        description: e.message,
        variant: "destructive",
      })
    } finally {
      setCarregando(false)
    }
  }

  async function desconectar(instancia: string) {
    if (!window.confirm("Desconectar e remover esta instância do WhatsApp?")) return
    setCarregando(true)
    try {
      const resposta = await fetch(
        `/api/whatsapp/connect?instancia=${encodeURIComponent(instancia)}`,
        { method: "DELETE" }
      )
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao desconectar.")
      toast({ title: "Instância desconectada." })
      finalizar()
    } catch (e: any) {
      toast({ title: "Erro", description: e.message, variant: "destructive" })
    } finally {
      setCarregando(false)
    }
  }

  async function registrarWebhook(instancia: string) {
    setCarregando(true)
    try {
      const resposta = await fetch("/api/whatsapp/connect", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instancia }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(corpo?.erro || "Falha ao registrar webhook.")
      if (!corpo?.webhookConfigurado) {
        setErroWebhook(corpo?.webhookErro || "Webhook não confirmado na Evolution.")
        toast({
          title: "Não foi possível confirmar o webhook",
          description: corpo?.webhookErro,
          variant: "destructive",
        })
      } else {
        setErroWebhook(null)
        toast({ title: "Webhook registrado e confirmado na Evolution." })
      }
      onChanged()
    } catch (e: any) {
      toast({ title: "Erro", description: e.message, variant: "destructive" })
    } finally {
      setCarregando(false)
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-primary" />
          Conexão do WhatsApp
        </CardTitle>
        <Badge variant="outline" className="text-[10px]">
          QR Code · webhook automático
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Conecte o número do cliente escaneando o QR Code com o WhatsApp. A
          instância e o webhook de mensagens são criados automaticamente — não
          é preciso copiar nomes nem configurar webhook na Evolution. Ao conectar
          (ou vincular uma instância existente), o histórico de conversas e
          mensagens é sincronizado automaticamente, sem disparar respostas da IA.
        </p>

        {podeGerenciar && !qr && (
          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-secondary/30 p-3">
            <div className="min-w-[180px] flex-1 space-y-1">
              <Label className="text-xs">Rótulo do número (opcional)</Label>
              <Input
                value={rotulo}
                onChange={(e) => setRotulo(e.target.value)}
                placeholder="Ex.: Comercial principal"
              />
            </div>
            <Button onClick={() => iniciar()} disabled={carregando}>
              {carregando ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Camera className="mr-2 h-4 w-4" />
              )}
              Conectar por QR Code
            </Button>
          </div>
        )}

        {qr && (
          <div className="flex flex-col gap-4 rounded-lg border border-border bg-secondary/30 p-4 sm:flex-row sm:items-center">
            <div className="flex h-48 w-48 shrink-0 items-center justify-center rounded-lg border border-border bg-white p-2">
              {qr.qrcode ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qr.qrcode}
                  alt="QR Code para parear o WhatsApp"
                  className="h-full w-full object-contain"
                />
              ) : (
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2 text-xs">
              <p className="text-sm font-semibold text-foreground">
                Escaneie no WhatsApp → Aparelhos conectados
              </p>
              <p className="text-muted-foreground">
                Instância: <code>{qr.instancia}</code>
              </p>
              {qr.webhookConfigurado ? (
                <StatusLabel tone="success">Webhook registrado automaticamente</StatusLabel>
              ) : qr.webhookErro ? (
                <div className="space-y-1">
                  <StatusLabel tone="warning">Webhook pendente</StatusLabel>
                  <p className="text-warning">{qr.webhookErro}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => registrarWebhook(qr.instancia)}
                  >
                    Tentar registrar novamente
                  </Button>
                </div>
              ) : null}
              <p className="text-muted-foreground">
                {restante > 0
                  ? `QR válido por mais ${restante}s · verificando conexão automaticamente...`
                  : "QR expirado — gere um novo código."}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={carregando}
                  onClick={() => iniciar(qr.instancia)}
                >
                  <RefreshCw className="mr-1 h-3.5 w-3.5" />
                  Gerar novo QR
                </Button>
                <Button size="sm" variant="ghost" onClick={finalizar}>
                  Cancelar
                </Button>
              </div>
            </div>
          </div>
        )}

        {erro && !qr && (
          <p className="flex items-center gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            <XCircle className="h-4 w-4 shrink-0" />
            {erro}
          </p>
        )}

        {erroWebhook && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            <XCircle className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">
              Webhook não confirmado na Evolution: {erroWebhook}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={carregando}
              onClick={() => registrarWebhook(instances[0]?.instancia || "")}
            >
              Tentar novamente
            </Button>
          </div>
        )}

        <div className="space-y-2">
          {instances.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Nenhum número conectado ainda.
            </p>
          )}
          {instances.map((item) => {
            const conectado =
              item.connection_status === "connected" ||
              (item.connection_status == null && item.ativo)
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {item.rotulo || item.instancia}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {item.phone_number ? formatPhone(item.phone_number) : item.instancia} ·{" "}
                    {item.modo === "official" ? "Cloud API oficial" : "piloto controlado"}
                  </p>
                  {item.history_synced_at && (
                    <p className="truncate text-[11px] text-muted-foreground">
                      Histórico sincronizado em{" "}
                      {new Date(item.history_synced_at).toLocaleString("pt-BR", {
                        day: "2-digit",
                        month: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  )}
                </div>
                <StatusLabel tone={conectado ? "success" : "warning"}>
                  {conectado ? "Conectado" : "Aguardando QR"}
                </StatusLabel>
                {conectado && item.webhook_configured && (
                  <span title="Webhook registrado automaticamente">
                    <CheckCircle2 className="h-4 w-4 text-success" />
                  </span>
                )}
                {podeGerenciar && (
                  <>
                    {item.connection_status === "pending" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={carregando}
                        onClick={() => iniciar(item.instancia)}
                      >
                        Novo QR
                      </Button>
                    )}
                    {!item.webhook_configured && item.modo !== "official" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={carregando}
                        onClick={() => registrarWebhook(item.instancia)}
                      >
                        Registrar webhook
                      </Button>
                    )}
                    {conectado && item.modo !== "official" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={carregando || sincronizando === item.instancia}
                        onClick={() => sincronizar(item.instancia)}
                      >
                        {sincronizando === item.instancia ? (
                          <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="mr-1 h-3.5 w-3.5" />
                        )}
                        {sincronizando === item.instancia
                          ? "Sincronizando..."
                          : "Sincronizar histórico"}
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive"
                      disabled={carregando}
                      onClick={() => desconectar(item.instancia)}
                      title="Desconectar número"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </>
                )}
              </div>
            )
          })}
        </div>

        {podeGerenciar && (
          <details className="rounded-lg border border-border p-3 text-xs">
            <summary className="cursor-pointer font-medium text-muted-foreground">
              Vincular instância existente manualmente (registra o webhook)
            </summary>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div className="min-w-[180px] flex-1 space-y-1">
                <Label className="text-xs">Nome da instância na Evolution</Label>
                <Input
                  value={manualInstancia}
                  onChange={(e) => setManualInstancia(e.target.value)}
                  placeholder="ex.: cliente-acme"
                />
              </div>
              <div className="min-w-[150px] flex-1 space-y-1">
                <Label className="text-xs">Rótulo (opcional)</Label>
                <Input
                  value={manualRotulo}
                  onChange={(e) => setManualRotulo(e.target.value)}
                  placeholder="Ex.: Comercial"
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={carregando || !manualInstancia.trim()}
                onClick={vincularManual}
              >
                Vincular e registrar webhook
              </Button>
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  )
}
