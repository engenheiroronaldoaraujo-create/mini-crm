"use client"

import { useEffect, useRef, useState } from "react"
import {
  ArrowRight,
  CalendarCheck,
  Check,
  ChevronDown,
  Headphones,
  MessageCircle,
  Menu,
  RefreshCcw,
  ShieldCheck,
  X,
} from "lucide-react"
import { Logo } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

const WHATSAPP_URL = process.env.NEXT_PUBLIC_LANDING_WHATSAPP || ""

type Utm = { source: string; medium: string; campaign: string }

function lerUtms(): Utm {
  try {
    const params = new URLSearchParams(window.location.search)
    const utm: Utm = {
      source: params.get("utm_source") || "",
      medium: params.get("utm_medium") || "",
      campaign: params.get("utm_campaign") || "",
    }
    if (utm.source || utm.medium || utm.campaign) {
      localStorage.setItem("fluana_utm", JSON.stringify(utm))
      return utm
    }
    const salvo = localStorage.getItem("fluana_utm")
    if (salvo) return JSON.parse(salvo) as Utm
  } catch {
    // segue sem UTM
  }
  return { source: "", medium: "", campaign: "" }
}

function track(eventType: string, metadata: Record<string, unknown> = {}) {
  try {
    const utm = lerUtms()
    void fetch("/api/landing/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventType,
        path: window.location.pathname,
        utmSource: utm.source || undefined,
        utmMedium: utm.medium || undefined,
        utmCampaign: utm.campaign || undefined,
        metadata,
      }),
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    // tracking nunca bloqueia a navegação
  }
}

const FLUXO_EXEMPLO = [
  {
    hora: "09:41",
    titulo: "Áudio recebido no WhatsApp",
    detalhe: "Transcrito e entendido pela IA, como uma mensagem de texto",
  },
  {
    hora: "09:41",
    titulo: "IA responde em áudio",
    detalhe: "Qualifica a necessidade e tira dúvidas com a base da empresa",
  },
  {
    hora: "09:42",
    titulo: "Horários reais oferecidos",
    detalhe: "Agenda do especialista, sem conflito de horários",
  },
  {
    hora: "09:42",
    titulo: "Apresentação agendada",
    detalhe: "Amanhã às 10h, com confirmação enviada ao cliente",
  },
  {
    hora: "09:42",
    titulo: "Resumo no CRM",
    detalhe: "Contexto completo e próximo passo já com o consultor",
  },
]

/**
 * Painel honesto do fluxo real (sem mockup de interface, sem avatar).
 * Substituir por captura real da caixa de entrada quando disponível
 * (ver flag mostrarTelasProduto em LandingPage).
 */
function FluxoExemplo() {
  return (
    <div className="min-w-0 rounded-2xl border border-white/15 bg-white/[0.04] p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-white">Exemplo de fluxo</p>
        <p className="text-xs text-slate-300">dados fictícios</p>
      </div>
      <ol className="mt-5 space-y-4">
        {FLUXO_EXEMPLO.map((passo) => (
          <li key={passo.titulo} className="flex gap-4">
            <span className="w-11 shrink-0 pt-0.5 text-xs font-semibold tabular-nums text-slate-300">
              {passo.hora}
            </span>
            <div className="min-w-0 border-l border-white/15 pl-4">
              <p className="text-sm font-semibold text-white">{passo.titulo}</p>
              <p className="mt-0.5 text-sm leading-snug text-slate-300">{passo.detalhe}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

const PASSOS = [
  {
    titulo: "A mensagem chega",
    texto: "Anúncio, site ou ligação: o contato entra pelo WhatsApp ou telefone da sua empresa.",
  },
  {
    titulo: "A IA responde em segundos",
    texto: "Mesmo fora do horário comercial, sem fila e sem depender de alguém estar online.",
  },
  {
    titulo: "Qualifica com contexto",
    texto: "Entende a necessidade, tira dúvidas com a base da sua empresa e registra tudo no CRM.",
  },
  {
    titulo: "Agenda ou transfere",
    texto: "Marca no horário do especialista ou passa para uma pessoa — sempre com o resumo pronto.",
  },
  {
    titulo: "Sua equipe acompanha",
    texto: "Funil, próxima ação e histórico completo de conversas e ligações em um só lugar.",
  },
]

const FAQ = [
  {
    pergunta: "Preciso contratar alguma IA, API ou telefonia separada?",
    resposta:
      "Para o chat, não: a IA de texto e áudio no WhatsApp é nativa da Fluana, já configurada e sem custo extra dentro da franquia de conversas do plano. Para voz por telefone, sim: você contrata e conecta à Fluana um provedor de IA de voz e uma telefonia SIP — pode ser o seu provedor atual ou um parceiro indicado pela Fluana. Esses custos de terceiros (provedor de voz, telefonia SIP e, quando aplicável, Cloud API oficial da Meta) são pagos por você direto ao provedor, sem repasse pela Fluana. A Fluana configura o agente e o fluxo na implantação, e conectar WhatsApp e SIP não tem taxa de configuração.",
  },
  {
    pergunta: "A IA substitui minha equipe?",
    resposta:
      "Não. Ela atende o primeiro contato, qualifica e agenda. Quando o cliente pede uma pessoa ou o assunto é sensível, a conversa passa para sua equipe com o resumo completo — e você pode assumir ou devolver à IA quando quiser.",
  },
  {
    pergunta: "Consigo manter meu número atual?",
    resposta:
      "Em geral, sim. Quem já tem número ou tronco SIP mantém e conecta à Fluana; quem ainda não tem pode contratar pelo parceiro indicado pela Fluana ou por outro provedor. Na demonstração, validamos o canal e o provedor antes de qualquer mudança — a configuração do agente e do fluxo é da Fluana, na implantação.",
  },
  {
    pergunta: "E se o cliente não responde no WhatsApp?",
    resposta:
      "O discador power-assistido da Fluana liga para os contatos elegíveis em sequência, respeitando janela de horário, tentativas e opt-out. A ligação é gravada, transcrita e resumida no lead.",
  },
  {
    pergunta: "Como ficam gravações e dados dos clientes?",
    resposta:
      "Conversas e ligações ficam registradas no seu workspace, com acesso por papéis, trilha de auditoria e política de retenção configurável. Pedidos de não contato (opt-out) são respeitados em todos os canais.",
  },
  {
    pergunta: "Quanto tempo leva para entrar no ar?",
    resposta:
      "A implantação é acompanhada: conectamos o canal, treinamos os agentes com o seu contexto, configuramos agenda e testamos com você antes de ativar. O prazo é definido na demonstração, conforme canais e integrações.",
  },
]


const PLANOS = [
  {
    slug: "essencial",
    nome: "Essencial",
    destaque: "Para começar a responder rápido",
    preco: "297",
    implantacao: "Onboarding guiado incluído · Implantação assistida opcional: R$ 594",
    anual: "Anual: pague 10, use 12 meses.",
    itens: [
      "3 usuários · 1 workspace",
      "500 conversas de IA por mês",
      "1 agente ativo (chat) + 1 funil",
      "1 número de WhatsApp",
      "Texto e áudio no WhatsApp com IA",
      "Agenda, CRM e caixa de entrada",
      "Opt-out automático em todos os envios",
      "Contato ativo manual, 1 a 1, para quem já conversou",
    ],
  },
  {
    slug: "profissional",
    nome: "Profissional",
    destaque: "Para operação comercial diária",
    preco: "597",
    implantacao: "Implantação assistida: R$ 1.194 (2× R$ 597)",
    anual: "Anual: pague 10/use 12, ou 12 meses com implantação grátis.",
    principal: true,
    itens: [
      "8 usuários · 1 workspace",
      "1.500 conversas de IA por mês",
      "2 agentes ativos (chat + voz)* · 3 funis",
      "2 números de WhatsApp",
      "Telefonia SIP* + discador power-assistido*",
      "Transferência ao vivo para o consultor*",
      "Relatórios de campanha e ROI",
      "Gravações por 6 meses",
    ],
  },
  {
    slug: "performance",
    nome: "Performance",
    destaque: "Para escalar vários canais e equipes",
    preco: "997",
    implantacao: "Implantação assistida: R$ 1.994 (2× R$ 997)",
    anual: "Anual: pague 10/use 12, ou 12 meses com implantação grátis.",
    itens: [
      "15 usuários · 3 workspaces",
      "4.000 conversas de IA por mês",
      "4 agentes ativos* · funis ilimitados",
      "3 números de WhatsApp",
      "Tudo do Profissional",
      "Auditoria completa da operação",
      "Gravações por 12 meses",
    ],
  },
]

export function LandingPage() {
  const [faqAberta, setFaqAberta] = useState(0)
  const [menuAberto, setMenuAberto] = useState(false)
  const [planoEscolhido, setPlanoEscolhido] = useState<string>("")
  // TODO(dono): ligar quando existirem capturas reais em public/produto/
  // (caixa-de-entrada.png com áudio transcrito, funil.png, agenda.png),
  // geradas com dados de demonstração. Sem captura, a seção fica oculta.
  const mostrarTelasProduto = false
  const inicioForm = useRef(false)

  useEffect(() => {
    track("page_view")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function irParaDemo(origem: string, plano?: string) {
    track("cta_click", { origem, ...(plano ? { plano } : {}) })
    if (plano) setPlanoEscolhido(plano)
    document.getElementById("demo")?.scrollIntoView({ behavior: "smooth" })
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-white text-slate-900 antialiased">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <a href="#topo" aria-label="Fluana — início">
            <Logo className="h-9" />
          </a>
          <nav className="ml-8 hidden items-center gap-6 text-sm font-medium text-slate-600 lg:flex" aria-label="Principal">
            <a href="#como-funciona" className="hover:text-slate-900">Como funciona</a>
            <a href="#canais" className="hover:text-slate-900">Canais</a>
            <a href="#planos" className="hover:text-slate-900">Planos</a>
            <a href="#faq" className="hover:text-slate-900">FAQ</a>
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <a
              href="/auth/login"
              className="hidden text-sm font-medium text-slate-600 hover:text-slate-900 sm:inline"
            >
              Entrar
            </a>
            <Button
              size="sm"
              className="hidden bg-[#0A1A3D] font-bold text-white hover:bg-[#12294d] sm:inline-flex"
              onClick={() => irParaDemo("header")}
            >
              Agendar demonstração
            </Button>
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 lg:hidden"
              aria-expanded={menuAberto}
              aria-label={menuAberto ? "Fechar menu" : "Abrir menu"}
              onClick={() => setMenuAberto((atual) => !atual)}
            >
              {menuAberto ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {menuAberto && (
          <nav className="border-t border-slate-100 bg-white px-4 py-3 lg:hidden" aria-label="Menu móvel">
            <div className="flex flex-col gap-1 text-sm font-medium text-slate-700">
              {[
                ["#como-funciona", "Como funciona"],
                ["#canais", "Canais"],
                ["#planos", "Planos"],
                ["#faq", "FAQ"],
                ["/auth/login", "Entrar"],
              ].map(([href, rotulo]) => (
                <a
                  key={href}
                  href={href}
                  onClick={() => setMenuAberto(false)}
                  className="rounded-lg px-3 py-2.5 hover:bg-slate-50"
                >
                  {rotulo}
                </a>
              ))}
              <Button
                className="mt-2 bg-[#0A1A3D] font-bold text-white hover:bg-[#12294d]"
                onClick={() => {
                  setMenuAberto(false)
                  irParaDemo("menu_movel")
                }}
              >
                Agendar demonstração
              </Button>
            </div>
          </nav>
        )}
      </header>

      {/* Hero */}
      <section id="topo" className="bg-[#0A1A3D] text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-12 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:pb-16 lg:pt-16 lg:gap-14">
          <div className="min-w-0">
            <h1 className="font-display text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
              Sua empresa responde em segundos. No WhatsApp e no telefone.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-300">
              A Fluana atende com IA, qualifica o contato, agenda no horário da
              sua equipe e transfere para uma pessoa quando precisa — tudo
              registrado no seu CRM.
            </p>
            <div className="mt-7">
              <Button
                size="lg"
                className="bg-white font-bold text-[#0A1A3D] shadow-lg hover:bg-slate-200"
                onClick={() => irParaDemo("hero")}
              >
                Agendar demonstração
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
            <p className="mt-4 text-sm text-slate-300">
              Implantação assistida · IA de chat nativa, configurada pela Fluana · Humano
              assume quando o cliente pede
            </p>
          </div>
          <FluxoExemplo />
        </div>
      </section>

      {/* Fatos do produto */}
      <section aria-label="Fatos do produto" className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-4 gap-y-6 px-4 py-8 sm:px-6 lg:grid-cols-4">
          {[
            ["24h", "atendimento sem fila, mesmo fora do horário comercial"],
            ["500 a 4.000", "conversas de IA por mês, conforme o plano"],
            ["Texto e áudio", "no WhatsApp em todos os planos, sem franquia separada de minutos"],
            ["Opt-out", "respeitado automaticamente em todos os canais"],
          ].map(([valor, rotulo]) => (
            <div key={rotulo}>
              <p className="font-display text-xl font-semibold tracking-tight text-[#0A1A3D] sm:text-2xl">
                {valor}
              </p>
              <p className="mt-1 text-sm leading-snug text-slate-600">{rotulo}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Dores */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
          Onde a venda se perde hoje
        </h2>
        <p className="mt-3 max-w-2xl text-slate-600">
          Quem chama no anúncio não espera: enquanto ninguém responde, o
          contato esfria ou vai para o concorrente.
        </p>
        <div className="mt-8 divide-y divide-slate-200 border-y border-slate-200">
          {[
            {
              titulo: "Demora para responder",
              texto: "A primeira empresa a responder leva a conversa. A Fluana responde em segundos, 24 horas.",
            },
            {
              titulo: "Contato perdido fora do horário",
              texto: "Mensagem sem resposta à noite ou no fim de semana é oportunidade indo embora. A IA acolhe, qualifica e agenda.",
            },
            {
              titulo: "Conversa presa no celular",
              texto: "Sem histórico visível, ninguém sabe o que foi combinado — nem qual é o próximo passo. A Fluana centraliza tudo no CRM.",
            },
          ].map((item, indice) => (
            <div key={item.titulo} className="grid gap-2 py-5 sm:grid-cols-[64px_240px_1fr] sm:gap-6 sm:items-baseline">
              <span className="font-display text-sm font-semibold text-[#0A1A3D]">
                {String(indice + 1).padStart(2, "0")}
              </span>
              <h3 className="font-bold text-slate-900">{item.titulo}</h3>
              <p className="max-w-xl text-sm leading-relaxed text-slate-600">{item.texto}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="bg-slate-50 py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            Da primeira mensagem à reunião marcada
          </h2>
          <div className="relative mt-12">
            <div
              className="absolute left-0 right-0 top-4 hidden border-t-2 border-dashed border-slate-300 md:block"
              aria-hidden
            />
            <div className="grid gap-8 md:grid-cols-5 md:gap-6">
              {PASSOS.map((passo, indice) => (
                <div key={passo.titulo} className="relative">
                  <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-white text-sm font-bold text-[#0A1A3D]">
                    {indice + 1}
                  </span>
                  <h3 className="mt-4 font-display text-base font-semibold text-slate-900">
                    {passo.titulo}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{passo.texto}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Canais / produto em destaque */}
      <section id="canais" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="max-w-2xl font-display text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          WhatsApp, telefone e agenda no mesmo histórico
        </h2>
        <p className="mt-3 max-w-2xl text-slate-600">
          A mesma IA atende nos canais da sua empresa e registra tudo no lead:
          o contexto não se perde quando a conversa muda de canal ou de
          atendente.
        </p>
        <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-14">
          <div className="min-w-0 space-y-8">
            <div className="border-t-2 border-[#0A1A3D] pt-5">
              <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900">
                <MessageCircle className="h-5 w-5 text-[#0A1A3D]" />
                WhatsApp com a equipe junta
              </h3>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-600">
                {[
                  "Caixa de entrada única, com histórico completo por contato",
                  "IA responde em texto ou áudio, qualifica e registra a origem do anúncio",
                  "Pedido de humano vira pendência para sua equipe assumir",
                  "Opt-out respeitado automaticamente em todos os envios",
                ].map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <span className="mt-[7px] h-1.5 w-1.5 shrink-0 bg-[#0A1A3D]" aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-t-2 border-slate-200 pt-5">
              <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900">
                <Headphones className="h-5 w-5 text-[#0A1A3D]" />
                Telefone atendido pela IA
              </h3>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-600">
                {[
                  "Atende e liga com voz natural, no tom da sua empresa",
                  "Navega em URA/menu eletrônico e busca o responsável certo",
                  "Grava, transcreve e resume cada conversa no lead",
                  "Agenda a apresentação direto na disponibilidade da equipe",
                ].map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <span className="mt-[7px] h-1.5 w-1.5 shrink-0 bg-[#0A1A3D]" aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div id="discador" className="min-w-0 border-t-2 border-slate-200 pt-5 lg:border-t-2">
            <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900">
              <RefreshCcw className="h-5 w-5 text-[#0A1A3D]" />
              Discador power-assistido
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Para recuperar quem não respondeu no chat: selecione os leads,
              defina agente, janela de horário e tentativas. A Fluana disca em
              sequência, respeita opt-out e registra cada tentativa — sua
              equipe só entra nas conversas que valem a pena.
            </p>
            <p className="mt-3 text-sm text-slate-600">
              Disponível nos planos{" "}
              <a href="#planos" className="font-semibold text-[#0A1A3D] underline underline-offset-2">
                Profissional e Performance
              </a>
              .
            </p>
          </div>
        </div>
      </section>

      {mostrarTelasProduto && (
        <section id="dentro-da-fluana" className="border-t border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
              Dentro da Fluana
            </h2>
            <div className="mt-8 grid gap-6 md:grid-cols-3">
              {[
                {
                  src: "/produto/caixa-de-entrada.png",
                  alt: "Caixa de entrada da Fluana com conversa de áudio transcrita e resposta da IA",
                  legenda: "Caixa de entrada: áudio transcrito e resumo da conversa sem ouvir tudo",
                },
                {
                  src: "/produto/funil.png",
                  alt: "Funil de oportunidades da Fluana",
                  legenda: "Funil: cada lead com origem, etapa e próximo passo visíveis",
                },
                {
                  src: "/produto/agenda.png",
                  alt: "Agenda da Fluana com apresentação agendada pela IA",
                  legenda: "Agenda: a IA só oferece horários reais da sua disponibilidade",
                },
              ].map((tela) => (
                <figure key={tela.src} className="min-w-0">
                  <img
                    src={tela.src}
                    alt={tela.alt}
                    className="w-full rounded-xl border border-slate-200"
                    loading="lazy"
                  />
                  <figcaption className="mt-2 text-sm text-slate-600">{tela.legenda}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Agenda + humano no comando */}
      <section className="bg-slate-50 py-16">
        <div className="mx-auto grid max-w-6xl gap-4 px-4 sm:px-6 lg:grid-cols-2">
          <div className="border-t-2 border-[#0A1A3D] pt-6">
            <h3 className="flex items-center gap-2 font-display text-xl font-semibold text-slate-900">
              <CalendarCheck className="h-5 w-5 text-[#0A1A3D]" />
              Agenda e CRM juntos
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              A IA só oferece horários reais da sua disponibilidade. Confirmação,
              remarcação e registro de comparecimento alimentam o funil — sem
              conflito de horários e sem a equipe redigitar nada.
            </p>
          </div>
          <div className="border-t-2 border-slate-300 pt-6">
            <h3 className="flex items-center gap-2 font-display text-xl font-semibold text-slate-900">
              <ShieldCheck className="h-5 w-5 text-[#0A1A3D]" />
              Humano no comando, sempre
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Pediu uma pessoa? A conversa chega para sua equipe com resumo,
              contexto e próximo passo. Papéis, auditoria e dados isolados por
              empresa mantêm a operação sob controle.
            </p>
          </div>
        </div>

        <div className="mx-auto mt-10 max-w-6xl px-4 sm:px-6">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
              <h4 className="font-bold text-emerald-900">Bom encaixe</h4>
              <ul className="mt-2 space-y-1.5 text-sm text-emerald-900/80">
                <li>• Recebe mensagens/ligações todos os dias</li>
                <li>• Agenda reuniões ou apresentações comerciais</li>
                <li>• Investe em anúncios ou depende de indicação</li>
              </ul>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h4 className="font-bold text-slate-900">Não é para você, por enquanto</h4>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-600">
                <li>• Quer apenas disparo em massa sem atendimento</li>
                <li>• Não tem ninguém para assumir as conversas qualificadas</li>
                <li>• Prefere montar integrações técnicas por conta própria</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Planos */}
      <section id="planos" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <p className="eyebrow text-center">Planos</p>
        <h2 className="mt-2 text-center font-display text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          Preço claro, sem surpresa na franquia
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-slate-600">
          IA de chat nativa, configurada pela Fluana, franquia de conversas de IA visível
          no seu painel e implantação conforme o plano. A conversa por áudio no
          WhatsApp entra em todos os planos, dentro da mesma franquia de
          conversas — sem franquia separada de minutos.
        </p>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {PLANOS.map((plano) => (
            <div
              key={plano.slug}
              className={`relative flex flex-col rounded-3xl border p-6 shadow-sm ${
                plano.principal
                  ? "border-[#0A1A3D] bg-[#0A1A3D] text-white"
                  : "border-slate-200 bg-white"
              }`}
            >
              {plano.principal && (
                <Badge className="absolute -top-3 left-6 bg-[#FF7A59] text-[10px] font-bold text-[#0A1A3D] hover:bg-[#FF7A59]">
                  Mais escolhido
                </Badge>
              )}
              <h3 className="font-extrabold">{plano.nome}</h3>
              <p className={plano.principal ? "text-slate-200" : "text-slate-600"}>{plano.destaque}</p>
              <p className="mt-4">
                <span className="align-top text-sm font-bold">R$</span>{" "}
                <span className="font-display text-4xl font-semibold tracking-tight">
                  {plano.preco}
                </span>
                <span className={plano.principal ? "text-slate-200" : "text-slate-600"}>/mês</span>
              </p>
              <p className={`mt-1 text-xs ${plano.principal ? "text-slate-300" : "text-slate-600"}`}>
                {plano.implantacao}
              </p>
              <ul className="mt-4 flex-1 space-y-2 text-sm">
                {plano.itens.map((item) => (
                  <li key={item} className="flex gap-2">
                    <Check className={`mt-0.5 h-4 w-4 shrink-0 ${plano.principal ? "text-white" : "text-[#0A1A3D]"}`} />
                    <span className={plano.principal ? "text-slate-200" : "text-slate-600"}>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-4">
                <p className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${plano.principal ? "bg-white/10 text-slate-100" : "bg-slate-50 text-slate-600"}`}>
                  {plano.anual}
                </p>
                <Button
                  className={`mt-3 w-full ${plano.principal ? "bg-white font-bold text-[#0A1A3D] hover:bg-slate-200" : "bg-[#0A1A3D] font-bold text-white hover:bg-[#12294d]"}`}
                  onClick={() => irParaDemo(`plano_${plano.slug}`, plano.nome)}
                >
                  Agendar demonstração
                </Button>
              </div>
            </div>
          ))}
        </div>
        <p className="mx-auto mt-6 max-w-3xl text-center text-xs leading-relaxed text-slate-600">
          * WhatsApp e SIP sem taxa de configuração. A IA de chat é nativa e
          entra na franquia do plano. Para voz por telefone, você contrata e
          conecta um provedor de IA de voz e uma telefonia SIP (o seu ou um
          parceiro indicado); custos de terceiros são pagos direto ao
          provedor. Demais canais e integrações são módulos pagos. Pacotes
          extras (ex.: +500 conversas por R$ 99/mês) são ativados manualmente
          pela Fluana. Plano mensal sem fidelidade; plano anual com
          fidelidade de 12 meses (multa proporcional em caso de cancelamento).
        </p>
      </section>

      {/* FAQ */}
      <section id="faq" className="bg-slate-50 py-16">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 className="mt-2 text-center font-display text-3xl font-semibold tracking-tight text-slate-900">
            Antes de agendar
          </h2>
          <div className="mt-8 space-y-2">
            {FAQ.map((item, indice) => {
              const aberto = faqAberta === indice
              return (
                <div key={item.pergunta} className="rounded-2xl border border-slate-200 bg-white">
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 px-5 py-4 text-left font-bold text-slate-900"
                    onClick={() => setFaqAberta(aberto ? -1 : indice)}
                    aria-expanded={aberto}
                  >
                    <span className="flex-1">{item.pergunta}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${aberto ? "rotate-180" : ""}`}
                    />
                  </button>
                  {aberto && (
                    <p className="px-5 pb-5 text-sm leading-relaxed text-slate-600">
                      {item.resposta}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Formulário */}
      <section id="demo" className="bg-[#0A1A3D] py-16 text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
              Veja a Fluana atendendo como seria na sua empresa
            </h2>
            <p className="mt-3 max-w-lg leading-relaxed text-slate-300">
              Em poucos minutos mostramos o fluxo com o seu contexto: canais,
              agente, agenda e o que a sua equipe recebe. Sem compromisso e sem
              custo de implantação para conhecer.
            </p>
            <ul className="mt-5 space-y-2 text-sm text-slate-200">
              {[
                "Resposta em horário comercial, sem insistência",
                "Seus dados usados apenas para agendar a demonstração",
                "Você pode pedir para falar com uma pessoa a qualquer momento",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <LandingForm inicioRef={inicioForm} plano={planoEscolhido} />
        </div>
      </section>

      {/* Footer */}
      {/* TODO(dono): adicionar e-mail de contato, razão social, CNPJ e endereço
          da empresa aqui assim que os dados reais estiverem disponíveis.
          Nenhum placeholder deve ser publicado visível. */}
      <footer className="bg-[#071224] pb-24 pt-10 text-slate-300 sm:pb-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-start gap-6 px-4 sm:px-6">
          <div>
            <Logo light className="h-10" />
            <p className="mt-3 max-w-xs text-sm">
              AI Chat &amp; Voice CRM — atendimento com IA, humano no comando.
            </p>
            <p className="mt-3 flex items-center gap-1 text-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Conversas registradas · Opt-out respeitado · LGPD
            </p>
          </div>
          <nav className="flex flex-col gap-2 text-sm" aria-label="Rodapé">
            <a href="/privacidade" className="hover:text-white">Privacidade</a>
            <a href="/termos" className="hover:text-white">Termos</a>
            <a href="/auth/login" className="hover:text-white">Entrar</a>
          </nav>
        </div>
        <p className="mx-auto mt-6 max-w-6xl px-4 text-xs text-slate-300 sm:px-6">
          © 2026 Fluana. Demonstração com dados fictícios.
        </p>
      </footer>

      {/* CTA fixo no celular */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 backdrop-blur sm:hidden">
        <Button
          className="w-full bg-[#0A1A3D] font-bold text-white hover:bg-[#12294d]"
          onClick={() => irParaDemo("cta_movel_fixo")}
        >
          Agendar demonstração
        </Button>
      </div>
    </div>
  )
}

function LandingForm({
  inicioRef,
  plano,
}: {
  inicioRef: React.MutableRefObject<boolean>
  plano: string
}) {
  const [enviado, setEnviado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState("")
  const [planoSelecionado, setPlanoSelecionado] = useState(plano)
  const [adiantarAberto, setAdiantarAberto] = useState(false)

  useEffect(() => {
    if (plano) {
      setPlanoSelecionado(plano)
      setAdiantarAberto(true)
    }
  }, [plano])

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setEnviando(true)
    setErro("")
    const dados = new FormData(evento.currentTarget)
    const utm = lerUtms()
    const mensagemPartes = [
      planoSelecionado ? `Plano de interesse: ${planoSelecionado}` : null,
      dados.get("mensagem") || null,
    ].filter(Boolean)
    try {
      const resposta = await fetch("/api/landing/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: dados.get("nome"),
          empresa: dados.get("empresa"),
          whatsapp: dados.get("whatsapp"),
          email: dados.get("email") || undefined,
          canalPrincipal: dados.get("canalPrincipal") || undefined,
          volume: dados.get("volume") || undefined,
          mensagem: mensagemPartes.length ? mensagemPartes.join(" | ") : undefined,
          consentimento: dados.get("consentimento") === "on",
          website: dados.get("website"),
          utmSource: utm.source || undefined,
          utmMedium: utm.medium || undefined,
          utmCampaign: utm.campaign || undefined,
        }),
      })
      const corpo = await resposta.json().catch(() => null)
      if (!resposta.ok) {
        throw new Error(corpo?.erro || "Não foi possível enviar. Tente novamente.")
      }
      setEnviado(true)
    } catch (erroEnvio) {
      setErro(
        erroEnvio instanceof Error
          ? erroEnvio.message
          : "Não foi possível enviar. Tente novamente."
      )
    } finally {
      setEnviando(false)
    }
  }

  if (enviado) {
    return (
      <div className="border border-slate-200 bg-white p-8 text-center text-slate-900">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#0A1A3D] text-white">
          <Check className="h-7 w-7" />
        </div>
        <h3 className="mt-4 font-display text-xl font-semibold">Pedido recebido!</h3>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Já registramos seu interesse. Nossa equipe vai te chamar no WhatsApp
          para agendar a demonstração no horário comercial.
        </p>
        {WHATSAPP_URL && (
          <Button asChild className="mt-5 w-full bg-[#0A1A3D] text-white hover:bg-[#12294d]">
            <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" onClick={() => track("whatsapp_click", { origem: "form_sucesso" })}>
              <MessageCircle className="mr-2 h-4 w-4" />
              Falar agora no WhatsApp</a>
          </Button>
        )}
      </div>
    )
  }

  return (
    <form
      onSubmit={enviar}
      onFocus={() => {
        if (!inicioRef.current) {
          inicioRef.current = true
          track("demo_form_start")
        }
      }}
      className="border border-slate-200 bg-white p-6 text-slate-900 sm:p-8"
    >
      <h3 className="font-display text-lg font-semibold">Agendar demonstração</h3>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="landing-nome" className="text-xs">Seu nome *</Label>
          <Input id="landing-nome" name="nome" required autoComplete="name" placeholder="Ex.: Ana Silva" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="landing-empresa" className="text-xs">Empresa *</Label>
          <Input id="landing-empresa" name="empresa" required autoComplete="organization" placeholder="Nome da empresa" />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="landing-whatsapp" className="text-xs">WhatsApp *</Label>
          <Input id="landing-whatsapp" name="whatsapp" required inputMode="tel" autoComplete="tel" placeholder="(11) 99999-9999" />
        </div>
      </div>

      <details
        className="mt-4"
        open={adiantarAberto}
        onToggle={(evento) =>
          setAdiantarAberto((evento.currentTarget as HTMLDetailsElement).open)
        }
      >
        <summary className="cursor-pointer text-xs font-semibold text-[#0A1A3D]">
          Quer adiantar? (opcional)
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="landing-plano" className="text-xs">Plano de interesse</Label>
            <select
              id="landing-plano"
              value={planoSelecionado}
              onChange={(evento) => setPlanoSelecionado(evento.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-white px-3 text-sm"
            >
              <option value="">Selecione</option>
              <option>Essencial</option>
              <option>Profissional</option>
              <option>Performance</option>
              <option>Ainda não sei</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="landing-email" className="text-xs">E-mail</Label>
            <Input id="landing-email" name="email" type="email" autoComplete="email" placeholder="voce@empresa.com.br" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="landing-canal" className="text-xs">Canal principal hoje</Label>
            <select
              id="landing-canal"
              name="canalPrincipal"
              defaultValue=""
              className="flex h-10 w-full rounded-lg border border-input bg-white px-3 text-sm"
            >
              <option value="" disabled>Selecione</option>
              <option>WhatsApp</option>
              <option>Telefone</option>
              <option>WhatsApp e telefone</option>
              <option>Instagram/redes sociais</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="landing-volume" className="text-xs">Volume de atendimento</Label>
            <select
              id="landing-volume"
              name="volume"
              defaultValue=""
              className="flex h-10 w-full rounded-lg border border-input bg-white px-3 text-sm"
            >
              <option value="" disabled>Selecione</option>
              <option>Até 300/mês</option>
              <option>300 a 1.000/mês</option>
              <option>1.000 a 5.000/mês</option>
              <option>+5.000/mês</option>
            </select>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="landing-mensagem" className="text-xs">O que você quer melhorar?</Label>
            <Input id="landing-mensagem" name="mensagem" placeholder="Ex.: perder menos contato fora do horário" />
          </div>
        </div>
      </details>

      {/* Honeypot anti-spam (invisível) */}
      <div className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden>
        <label>
          Não preencha este campo
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <label className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-slate-600">
        <input type="checkbox" name="consentimento" required className="mt-0.5" />
        <span>
          Autorizo o contato pelo WhatsApp/e-mail sobre esta demonstração
          (LGPD).{" "}
          <a href="/privacidade" className="font-semibold underline underline-offset-2">
            Política de Privacidade
          </a>
          .
        </span>
      </label>

      {erro && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          <X className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {erro}
        </p>
      )}

      <Button
        type="submit"
        disabled={enviando}
        className="mt-5 w-full bg-[#0A1A3D] font-bold text-white hover:bg-[#12294d]"
      >
        {enviando ? "Enviando..." : "Agendar demonstração"}
        <ArrowRight className="ml-2 h-4 w-4" />
      </Button>
      <p className="mt-3 text-center text-[11px] text-slate-500">
        Você recebe a confirmação no seu WhatsApp.
      </p>
    </form>
  )
}
