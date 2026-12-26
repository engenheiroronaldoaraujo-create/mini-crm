import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { obterContextoUsuario } from "@/lib/server/workspace"
import { obterConfiguracaoPlataformaIA } from "@/lib/server/platform"
import { evolutionConfigurada, obterWebhookEvolution } from "@/lib/whatsapp/evolution"
import { obterSegredoWebhookWhatsapp } from "@/lib/server/whatsapp"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

type Alvo = "whatsapp" | "ia" | "voz" | "sip"

interface ResultadoTeste {
  ok: boolean
  titulo: string
  detalhe: string
  acao?: { rotulo: string; href: string }
}

const ALVOS: Alvo[] = ["whatsapp", "ia", "voz", "sip"]

/** Testa uma integração do workspace sem expor segredos nem enviar mensagens reais. */
export async function POST(request: Request) {
  const supabase = await createClient()
  const contexto = await obterContextoUsuario(supabase)
  if (!contexto) {
    return NextResponse.json({ erro: "Não autenticado." }, { status: 401 })
  }
  if (!contexto.podeGerenciar) {
    return NextResponse.json(
      { erro: "Somente proprietário ou administrador pode testar integrações." },
      { status: 403 }
    )
  }

  let corpo: { alvo?: string }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 })
  }
  if (!corpo.alvo || !ALVOS.includes(corpo.alvo as Alvo)) {
    return NextResponse.json({ erro: "Integração desconhecida." }, { status: 400 })
  }

  const alvo = corpo.alvo as Alvo
  let resultado: ResultadoTeste

  try {
    if (alvo === "whatsapp") {
      resultado = await testarWhatsApp(supabase, contexto.workspaceId)
    } else if (alvo === "ia") {
      resultado = await testarIA()
    } else if (alvo === "voz") {
      resultado = testarVoz()
    } else {
      resultado = await testarSIP(contexto.workspaceId, supabase)
    }
  } catch (erro) {
    resultado = {
      ok: false,
      titulo: "Falha inesperada no teste",
      detalhe: erro instanceof Error ? erro.message : "Tente novamente.",
      acao: { rotulo: "Ver configurações", href: "/configuracoes" },
    }
  }

  return NextResponse.json(resultado)
}

async function testarWhatsApp(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string
): Promise<ResultadoTeste> {
  if (!evolutionConfigurada() || !process.env.EVOLUTION_URL) {
    return {
      ok: false,
      titulo: "Evolution não configurada no servidor",
      detalhe: "Defina EVOLUTION_URL e EVOLUTION_API_KEY no ambiente.",
      acao: { rotulo: "Ver ambiente", href: "/configuracoes" },
    }
  }
  const { segredo } = await obterSegredoWebhookWhatsapp()
  if (!segredo) {
    return {
      ok: false,
      titulo: "Webhook sem proteção",
      detalhe: "Configure o segredo em /plataforma → Integrações → Webhook WhatsApp.",
      acao: { rotulo: "Configurar segredo", href: "/plataforma?aba=integracoes" },
    }
  }
  const { data: instancias } = await supabase
    .from("whatsapp_instances")
    .select("instancia, rotulo")
    .eq("workspace_id", workspaceId)
    .eq("ativo", true)
  const instancia = instancias?.[0]
  if (!instancia) {
    return {
      ok: false,
      titulo: "Nenhuma instância ativa vinculada",
      detalhe: "Conecte um número por QR Code em Configurações → Canais.",
      acao: { rotulo: "Conectar WhatsApp", href: "/configuracoes" },
    }
  }
  const webhook = await obterWebhookEvolution(instancia.instancia)
  if (!webhook?.enabled) {
    return {
      ok: false,
      titulo: "Webhook não registrado na Evolution",
      detalhe: "Use 'Registrar webhook' em Configurações → Canais para gravá-lo automaticamente.",
      acao: { rotulo: "Registrar webhook", href: "/configuracoes" },
    }
  }

  try {
    const resposta = await fetch(
      `${process.env.EVOLUTION_URL.replace(/\/$/, "")}/instance/connectionState/${encodeURIComponent(instancia.instancia)}`,
      {
        headers: { apikey: process.env.EVOLUTION_API_KEY || "" },
        signal: AbortSignal.timeout(8000),
      }
    )
    if (!resposta.ok) {
      return {
        ok: false,
        titulo: "Instância não encontrada na Evolution",
        detalhe: `A Evolution respondeu ${resposta.status} para "${instancia.instancia}". Confira o nome e a chave de API.`,
        acao: { rotulo: "Conferir vínculo", href: "/configuracoes" },
      }
    }
    const corpo = await resposta.json().catch(() => null)
    const estado = String(corpo?.state || corpo?.instance?.state || "").toLowerCase()
    const conectado = ["open", "connected", "conectado"].includes(estado)
    return {
      ok: conectado,
      titulo: conectado
        ? `WhatsApp conectado (${instancia.rotulo || instancia.instancia})`
        : `Instância "${instancia.instancia}" desconectada`,
      detalhe: conectado
        ? "Instância ativa e pronta para receber e enviar mensagens."
        : "Leia o QR Code no painel da Evolution para reconectar o número.",
      acao: conectado ? undefined : { rotulo: "Conferir vínculo", href: "/configuracoes" },
    }
  } catch {
    return {
      ok: false,
      titulo: "Não foi possível consultar a Evolution",
      detalhe: "Verifique EVOLUTION_URL, conectividade e o nome da instância.",
      acao: { rotulo: "Ver vínculo", href: "/configuracoes" },
    }
  }
}

async function testarIA(): Promise<ResultadoTeste> {
  const config = await obterConfiguracaoPlataformaIA()
  if (!config.apiKey) {
    return {
      ok: false,
      titulo: "IA da plataforma sem chave",
      detalhe: "Configure a chave do provedor em /plataforma ou OPENROUTER_API_KEY.",
      acao: { rotulo: "Abrir painel da plataforma", href: "/plataforma" },
    }
  }
  return {
    ok: true,
    titulo: "IA nativa configurada",
    detalhe: `Provedor ${config.provider} · chave via ${config.origemChave === "database" ? "banco criptografado" : "variável de ambiente"} · modelo ${config.modeloPadrao}.`,
  }
}

function testarVoz(): ResultadoTeste {
  if (!process.env.VOICE_API_URL || !process.env.VOICE_API_TOKEN) {
    return {
      ok: false,
      titulo: "Serviço de voz não configurado",
      detalhe: "Defina VOICE_API_URL e VOICE_API_TOKEN iguais no app e na VPS.",
      acao: { rotulo: "Ver ambiente", href: "/configuracoes" },
    }
  }
  return {
    ok: true,
    titulo: "Credenciais do serviço de voz presentes",
    detalhe: "URL e token configurados. Para validar o tronco SIP, use o teste de Telefonia.",
  }
}

async function testarSIP(
  workspaceId: string,
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<ResultadoTeste> {
  const { data: config } = await supabase
    .from("workspace_telephony_configs")
    .select("id")
    .eq("workspace_id", workspaceId)
    .maybeSingle()
  if (!config) {
    return {
      ok: false,
      titulo: "Tronco SIP não configurado",
      detalhe: "Preencha host, usuário e senha do provedor de telefonia.",
      acao: { rotulo: "Configurar SIP", href: "/configuracoes" },
    }
  }
  if (!process.env.VOICE_API_URL || !process.env.VOICE_API_TOKEN) {
    return {
      ok: false,
      titulo: "Serviço de voz indisponível para testar o SIP",
      detalhe: "Configure VOICE_API_URL e VOICE_API_TOKEN.",
      acao: { rotulo: "Ver ambiente", href: "/configuracoes" },
    }
  }

  const base = process.env.VOICE_API_URL.replace(/\/$/, "")
  const chamar = async (caminho: string) => {
    const resposta = await fetch(`${base}${caminho}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.VOICE_API_TOKEN}`,
      },
      body: JSON.stringify({ workspace_id: workspaceId }),
      signal: AbortSignal.timeout(20000),
    })
    return { resposta, corpo: await resposta.json().catch(() => null) }
  }

  try {
    let { resposta, corpo } = await chamar("/telephony/test")
    if (resposta.status === 404) {
      const fallback = await chamar("/telephony/sync")
      resposta = fallback.resposta
      corpo = fallback.corpo
    }
    if (!resposta.ok) {
      return {
        ok: false,
        titulo: "Teste do tronco SIP falhou",
        detalhe:
          resposta.status === 404
            ? "O servico-voz na VPS está em versão antiga: reimplante a partir de servico-voz/src/index.ts."
            : corpo?.erro || "Confira host, portas, usuário e senha do tronco.",
        acao: { rotulo: "Revisar SIP", href: "/configuracoes" },
      }
    }
    return {
      ok: true,
      titulo: "Tronco SIP registrado",
      detalhe: "O provedor aceitou as credenciais e o registro está ativo.",
    }
  } catch {
    return {
      ok: false,
      titulo: "Não foi possível contatar o serviço de voz",
      detalhe: "Verifique VOICE_API_URL e se o serviço na VPS está no ar.",
      acao: { rotulo: "Ver ambiente", href: "/configuracoes" },
    }
  }
}
