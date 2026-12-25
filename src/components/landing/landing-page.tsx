"use client"

import { useEffect, useRef, useState } from "react"
import {
  ArrowRight,
  CalendarCheck,
  Check,
  ChevronDown,
  Clock3,
  Headphones,
  MessageCircle,
  MonitorSmartphone,
  PhoneCall,
  PlayCircle,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from "lucide-react"
import { Logo } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

const WHATSAPP_URL = process.env.NEXT_PUBLIC_LANDING_WHATSAPP || ""
const GRADIENT_TEXT = {
  backgroundImage: "linear-gradient(90deg,#7C3AED,#EC4899,#FB923C)",
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  color: "transparent",
} as const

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

const ROTEIRO_CHAT: Array<{ lado: "cliente" | "ia"; texto: string }> = [
  { lado: "cliente", texto: "Olá! Vi o anúncio e quero saber como funciona, por favor." },
  { lado: "ia", texto: "Olá! Sou a assistente virtual da empresa. Posso te ajudar rapidinho: é para você ou para sua equipe?" },
  { lado: "cliente", texto: "Para minha equipe, somos um escritório com 6 pessoas." },
  { lado: "ia", texto: "Perfeito. Temos horários amanhã às 10h ou às 14h30. Qual fica melhor?" },
  { lado: "cliente", texto: "Amanhã às 10h está ótimo." },
  { lado: "ia", texto: "Agendado! Amanhã às 10h. Enviei a confirmação aqui e avisei a equipe com o resumo da conversa. ✓" },
]

function ChatAnimado() {
  const [visiveis, setVisiveis] = useState(1)

  useEffect(() => {
    const timer = setInterval(() => {
      setVisiveis((atual) => (atual >= ROTEIRO_CHAT.length ? 1 : atual + 1))
    }, 1900)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div className="absolute -inset-6 rounded-[2rem] bg-gradient-to-br from-violet-600/25 via-pink-500/20 to-orange-400/25 blur-2xl" aria-hidden />
      <div className="relative overflow-hidden rounded-[1.75rem] border border-white/50 bg-white shadow-2xl shadow-navy/30">
        <div className="flex items-center gap-3 bg-[#0A1A3D] px-4 py-3 text-white">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 via-pink-500 to-orange-400 text-sm font-bold">
            S
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">Atendimento · Empresa exemplo</p>
            <p className="text-[11px] text-emerald-300">● respondeu em segundos</p>
          </div>
          <Badge className="bg-white/10 text-[10px] text-white hover:bg-white/10">
            Exemplo
          </Badge>
        </div>
        <div className="min-h-[300px] space-y-2.5 bg-[#ECE5DD] p-4">
          {ROTEIRO_CHAT.slice(0, visiveis).map((mensagem, indice) => (
            <div
              key={indice}
              className={`flex ${mensagem.lado === "ia" ? "justify-start" : "justify-end"}`}
            >
              <p
                className={`max-w-[82%] rounded-2xl px-3 py-2 text-[13px] leading-snug shadow-sm ${
                  mensagem.lado === "ia"
                    ? "rounded-bl-md bg-white text-slate-800"
                    : "rounded-br-md bg-[#D9FDD3] text-slate-800"
                }`}
              >
                {mensagem.texto}
              </p>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 border-t border-slate-100 bg-white px-4 py-3">
          <PhoneCall className="h-4 w-4 text-slate-400" />
          <span className="flex-1 text-sm text-slate-400">
            A IA continua no WhatsApp e no telefone…
          </span>
          <Sparkles className="h-4 w-4 text-pink-500" />
        </div>
      </div>

      <div className="relative mt-3 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-lg">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <CalendarCheck className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-slate-900">
            Apresentação agendada · amanhã, 10h
          </p>
          <p className="truncate text-xs text-slate-500">
            Resumo da conversa já está com o consultor
          </p>
        </div>
        <Badge className="shrink-0 bg-emerald-600 text-[10px]">Qualificado</Badge>
      </div>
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
    pergunta: "Preciso contratar alguma IA ou API separada?",
    resposta:
      "Não. A IA é nativa da Fluana e configurada na implantação: provedor, modelos e limites são responsabilidade da plataforma. Você só ajusta comportamento, base de conhecimento e horários.",
  },
  {
    pergunta: "A IA substitui minha equipe?",
    resposta:
      "Não. Ela atende o primeiro contato, qualifica e agenda. Quando o cliente pede uma pessoa ou o assunto é sensível, a conversa passa para sua equipe com o resumo completo — e você pode assumir ou devolver à IA quando quiser.",
  },
  {
    pergunta: "Consigo manter meu número atual?",
    resposta:
      "Sim. A implantação é assistida: conectamos seu número/WhatsApp e, se usar telefonia, o tronco SIP da sua operação, sem você precisar configurar nada técnico.",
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
    anual: "Anual: pague 10 meses, use 12.",
    itens: [
      "3 usuários · 1 workspace",
      "500 conversas de IA por mês",
      "1 agente ativo (chat) + 1 funil",
      "1 número de WhatsApp",
      "Texto e áudio no WhatsApp com IA",
      "Agenda, CRM e caixa de entrada",
    ],
  },
  {
    slug: "profissional",
    nome: "Profissional",
    destaque: "Para operação comercial diária",
    preco: "597",
    implantacao: "Implantação assistida: R$ 1.194 (2× R$ 597)",
    anual: "Anual: pague 10/use 12 com implantação paga, ou plano de 12 meses com implantação grátis.",
    principal: true,
    itens: [
      "8 usuários · 1 workspace",
      "1.500 conversas de IA por mês",
      "2 agentes ativos (chat + voz) · 3 funis",
      "2 números de WhatsApp",
      "Telefonia SIP + discador power-assistido",
      "Transferência ao vivo para o consultor",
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
    anual: "Anual: pague 10/use 12 com implantação paga, ou plano de 12 meses com implantação grátis.",
    itens: [
      "15 usuários · 3 workspaces",
      "4.000 conversas de IA por mês",
      "4 agentes ativos · funis ilimitados",
      "3 números de WhatsApp",
      "Tudo do Profissional",
      "Auditoria completa da operação",
      "Gravações por 12 meses",
    ],
  },
]

export function LandingPage() {
  const [faqAberta, setFaqAberta] = useState(0)
  const inicioForm = useRef(false)

  useEffect(() => {
    track("page_view")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function irParaDemo(origem: string) {
    track("cta_click", { origem })
    document.getElementById("demo")?.scrollIntoView({ behavior: "smooth" })
  }

  function falarWhatsapp() {
    track("whatsapp_click", { origem: "landing" })
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 antialiased">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <a href="#topo" aria-label="Fluana — início">
            <Logo />
          </a>
          <nav className="ml-6 hidden items-center gap-6 text-sm font-medium text-slate-600 lg:flex">
            <a href="#como-funciona" className="hover:text-slate-900">Como funciona</a>
            <a href="#canais" className="hover:text-slate-900">WhatsApp e voz</a>
            <a href="#discador" className="hover:text-slate-900">Discador</a>
            <a href="#planos" className="hover:text-slate-900">Planos</a>
            <a href="#faq" className="hover:text-slate-900">FAQ</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="hidden sm:inline-flex"
              onClick={() => irParaDemo("header")}
            >
              Agendar demonstração
            </Button>
            <Button asChild size="sm" className="bg-[#0A1A3D] text-white hover:bg-[#12294d]">
              <a href="/auth/login">Entrar</a>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section id="topo" className="relative overflow-hidden bg-[#0A1A3D] text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              "radial-gradient(circle at 15% 20%, rgba(124,58,237,.35), transparent 40%), radial-gradient(circle at 85% 10%, rgba(236,72,153,.28), transparent 42%), radial-gradient(circle at 70% 90%, rgba(251,146,60,.22), transparent 45%)",
          }}
          aria-hidden
        />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-4 pb-20 pt-16 sm:px-6 lg:grid-cols-2 lg:items-center lg:pt-24">
          <div>
            <Badge className="border border-white/20 bg-white/10 text-white hover:bg-white/10">
              AI Chat &amp; Voice CRM
            </Badge>
            <h1 className="mt-5 font-display text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl">
              Sua empresa responde em{" "}
              <span style={GRADIENT_TEXT}>segundos</span>. No WhatsApp e no
              telefone.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-300">
              A Fluana atende com IA, qualifica o contato, agenda no horário da
              sua equipe e transfere para uma pessoa quando precisa — tudo
              registrado no seu CRM.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button
                size="lg"
                className="bg-gradient-to-r from-violet-600 via-pink-500 to-orange-400 font-bold text-white shadow-lg shadow-pink-900/30 hover:opacity-95"
                onClick={() => irParaDemo("hero")}
              >
                Agendar demonstração
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
              {WHATSAPP_URL ? (
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
                >
                  <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" onClick={falarWhatsapp}>
                    <MessageCircle className="mr-2 h-4 w-4" />
                    Falar com especialista
                  </a>
                </Button>
              ) : (
                <Button
                  size="lg"
                  variant="outline"
                  className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
                  onClick={() => irParaDemo("hero_whatsapp")}
                >
                  <MessageCircle className="mr-2 h-4 w-4" />
                  Falar com especialista
                </Button>
              )}
            </div>
            <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-300">
              <span className="inline-flex items-center gap-1">
                <Check className="h-3.5 w-3.5 text-emerald-400" /> Implantação assistida
              </span>
              <span className="inline-flex items-center gap-1">
                <Check className="h-3.5 w-3.5 text-emerald-400" /> IA nativa configurada pela Fluana
              </span>
              <span className="inline-flex items-center gap-1">
                <Check className="h-3.5 w-3.5 text-emerald-400" /> Humano no comando
              </span>
            </p>
          </div>
          <ChatAnimado />
        </div>
      </section>

      {/* Dores */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              icone: Clock3,
              titulo: "Demora para responder",
              texto: "Quem chama no anúncio espera outra empresa responder primeiro. A Fluana responde em segundos, 24 horas.",
            },
            {
              icone: PhoneCall,
              titulo: "Contato perdido fora do horário",
              texto: "Mensagem sem resposta é oportunidade indo para o concorrente. A IA acolhe, qualifica e agenda.",
            },
            {
              icone: MonitorSmartphone,
              titulo: "Conversa presa no celular",
              texto: "Sem histórico visível, ninguém sabe o que foi combinado — nem qual é o próximo passo. A Fluana centraliza tudo.",
            },
          ].map((item) => (
            <div key={item.titulo} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0A1A3D]/5 text-[#0A1A3D]">
                <item.icone className="h-5 w-5" />
              </div>
              <h3 className="mt-3 font-bold text-slate-900">{item.titulo}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{item.texto}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="bg-slate-50 py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="eyebrow text-center">Como funciona</p>
          <h2 className="mt-2 text-center font-display text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            Da primeira mensagem à reunião marcada
          </h2>
          <div className="mt-10 grid gap-3 md:grid-cols-5">
            {PASSOS.map((passo, indice) => (
              <div key={passo.titulo} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-extrabold text-white"
                  style={{ backgroundImage: "linear-gradient(135deg,#7C3AED,#EC4899,#FB923C)" }}
                >
                  {indice + 1}
                </span>
                <h3 className="mt-3 text-sm font-bold text-slate-900">{passo.titulo}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{passo.texto}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Canais */}
      <section id="canais" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <p className="eyebrow text-center">WhatsApp e voz</p>
        <h2 className="mt-2 text-center font-display text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          Um cérebro para todos os canais
        </h2>
        <div className="mt-10 grid gap-4 lg:grid-cols-2">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <MessageCircle className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-xl font-extrabold text-slate-900">WhatsApp com a equipe junta</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              {[
                "Caixa de entrada única, com histórico completo por contato",
                "IA responde, qualifica e registra a origem do anúncio",
                "Pedido de humano vira pendência para sua equipe assumir",
                "Opt-out respeitado automaticamente em todos os envios",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-3xl bg-[#0A1A3D] p-6 text-white shadow-sm sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-orange-300">
              <Headphones className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-xl font-extrabold">Telefone atendido pela IA</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-300">
              {[
                "Atende e liga com voz natural, no tom da sua empresa",
                "Navega em URA/menu eletrônico e busca o responsável certo",
                "Grava, transcreve e resume cada conversa no lead",
                "Agenda a apresentação direto na disponibilidade da equipe",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-orange-300" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Discador */}
        <div id="discador" className="mt-4 rounded-3xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-orange-50 p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-violet-600 shadow-sm">
              <RefreshCcw className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-xl font-extrabold text-slate-900">
                Discador power-assistido para recuperar quem não respondeu no chat
              </h3>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
                Selecione os leads, defina agente, janela de horário e tentativas.
                A Fluana disca em sequência, respeita opt-out e registra cada
                tentativa — sua equipe só entra nas conversas que valem a pena.
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-slate-600">
                <Badge variant="outline" className="bg-white">Campanhas pausáveis</Badge>
                <Badge variant="outline" className="bg-white">Retry com horário agendado</Badge>
                <Badge variant="outline" className="bg-white">Progresso em tempo real</Badge>
              </div>
            </div>
            <Button onClick={() => irParaDemo("discador")} className="bg-[#0A1A3D] text-white hover:bg-[#12294d]">
              Ver funcionando
              <PlayCircle className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </div>
      </section>

      {/* Agenda + humano no comando */}
      <section className="bg-slate-50 py-16">
        <div className="mx-auto grid max-w-6xl gap-4 px-4 sm:px-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
              <CalendarCheck className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-xl font-extrabold text-slate-900">Agenda e CRM juntos</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              A IA só oferece horários reais da sua disponibilidade. Confirmação,
              remarcação e registro de comparecimento alimentam o funil — sem
              conflito de horários e sem a equipe redigitar nada.
            </p>
          </div>
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-xl font-extrabold text-slate-900">Humano no comando, sempre</h3>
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
          IA nativa configurada pela Fluana, franquia de conversas de IA visível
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
                <Badge className="absolute -top-3 left-6 bg-gradient-to-r from-violet-600 via-pink-500 to-orange-400 text-[10px] text-white hover:bg-pink-500">
                  Mais escolhido
                </Badge>
              )}
              <h3 className="font-extrabold">{plano.nome}</h3>
              <p className={plano.principal ? "text-slate-300" : "text-slate-500"}>{plano.destaque}</p>
              <p className="mt-4">
                <span className="align-top text-sm font-bold">R$</span>{" "}
                <span className="font-display text-4xl font-semibold tracking-tight">
                  {plano.preco}
                </span>
                <span className={plano.principal ? "text-slate-300" : "text-slate-500"}>/mês</span>
              </p>
              <p className={`mt-1 text-xs ${plano.principal ? "text-slate-400" : "text-slate-500"}`}>
                {plano.implantacao}
              </p>
              <ul className="mt-4 flex-1 space-y-2 text-sm">
                {plano.itens.map((item) => (
                  <li key={item} className="flex gap-2">
                    <Check className={`mt-0.5 h-4 w-4 shrink-0 ${plano.principal ? "text-orange-300" : "text-emerald-600"}`} />
                    <span className={plano.principal ? "text-slate-200" : "text-slate-600"}>{item}</span>
                  </li>
                ))}
              </ul>
              <p className={`mt-4 rounded-xl px-3 py-2 text-xs leading-relaxed ${plano.principal ? "bg-white/10 text-slate-200" : "bg-slate-50 text-slate-500"}`}>
                {plano.anual}
              </p>
              <Button
                className={`mt-4 w-full ${plano.principal ? "bg-gradient-to-r from-violet-600 via-pink-500 to-orange-400 text-white hover:opacity-95" : "bg-[#0A1A3D] text-white hover:bg-[#12294d]"}`}
                onClick={() => irParaDemo(`plano_${plano.slug}`)}
              >
                Agendar demonstração
              </Button>
            </div>
          ))}
        </div>
        <p className="mx-auto mt-6 max-w-3xl text-center text-xs leading-relaxed text-slate-500">
          Precisa passar da franquia? Pacotes extras sob demanda (ex.: +500
          conversas de IA por R$ 99/mês, usuário ou número de WhatsApp
          adicional) — ativação manual pela Fluana, nada cobrado
          automaticamente. Plano mensal sem fidelidade; plano anual com
          fidelidade de 12 meses (multa proporcional em caso de cancelamento).
          Voz por telefone (SIP) e Cloud API oficial da Meta são configurados
          pela sua empresa, com custo do provedor por sua conta.
        </p>
      </section>

      {/* FAQ */}
      <section id="faq" className="bg-slate-50 py-16">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <p className="eyebrow text-center">Perguntas frequentes</p>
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
            <p className="eyebrow !text-orange-300">Demonstração guiada</p>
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
          <LandingForm inicioRef={inicioForm} />
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#071224] py-10 text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 sm:px-6">
          <Logo light />
          <p className="text-sm">AI Chat &amp; Voice CRM — atendimento com IA, humano no comando.</p>
          <p className="ml-auto flex items-center gap-1 text-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Conversas registradas · Opt-out respeitado · LGPD
          </p>
        </div>
        <p className="mx-auto mt-6 max-w-6xl px-4 text-xs text-slate-500 sm:px-6">
          © 2026 Fluana. Demonstração com dados fictícios. Recursos podem evoluir
          sem mudar os fluxos apresentados.
        </p>
      </footer>
    </div>
  )
}

function LandingForm({
  inicioRef,
}: {
  inicioRef: React.MutableRefObject<boolean>
}) {
  const [enviado, setEnviado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState("")

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setErro("")
    setEnviando(true)
    const dados = new FormData(evento.currentTarget)
    const utm = lerUtms()
    try {
      const resposta = await fetch("/api/landing/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: dados.get("nome"),
          empresa: dados.get("empresa"),
          whatsapp: dados.get("whatsapp"),
          email: dados.get("email") || undefined,
          canalPrincipal: dados.get("canalPrincipal"),
          volume: dados.get("volume"),
          mensagem: dados.get("mensagem") || undefined,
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
      <div className="rounded-3xl bg-white p-8 text-center text-slate-900 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <Check className="h-7 w-7" />
        </div>
        <h3 className="mt-4 text-xl font-extrabold">Pedido recebido!</h3>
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
      className="rounded-3xl bg-white p-6 text-slate-900 shadow-2xl sm:p-8"
    >
      <h3 className="flex items-center gap-2 text-lg font-extrabold">
        <UserRound className="h-5 w-5 text-pink-500" />
        Agendar demonstração
      </h3>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="landing-nome" className="text-xs">Seu nome *</Label>
          <Input id="landing-nome" name="nome" required autoComplete="name" placeholder="Ex.: Ana Silva" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="landing-empresa" className="text-xs">Empresa *</Label>
          <Input id="landing-empresa" name="empresa" required autoComplete="organization" placeholder="Nome da empresa" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="landing-whatsapp" className="text-xs">WhatsApp *</Label>
          <Input id="landing-whatsapp" name="whatsapp" required inputMode="tel" autoComplete="tel" placeholder="(11) 99999-9999" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="landing-email" className="text-xs">E-mail (opcional)</Label>
          <Input id="landing-email" name="email" type="email" autoComplete="email" placeholder="voce@empresa.com.br" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="landing-canal" className="text-xs">Canal principal hoje</Label>
          <select
            id="landing-canal"
            name="canalPrincipal"
            className="flex h-10 w-full rounded-lg border border-input bg-white px-3 text-sm"
            defaultValue="WhatsApp"
          >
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
            className="flex h-10 w-full rounded-lg border border-input bg-white px-3 text-sm"
            defaultValue="Até 300/mês"
          >
            <option>Até 300/mês</option>
            <option>300 a 1.000/mês</option>
            <option>1.000 a 5.000/mês</option>
            <option>+5.000/mês</option>
          </select>
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="landing-mensagem" className="text-xs">O que você quer melhorar? (opcional)</Label>
          <Input id="landing-mensagem" name="mensagem" placeholder="Ex.: perder menos contato fora do horário" />
        </div>
      </div>

      {/* Honeypot anti-spam (invisível) */}
      <div className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden>
        <label>
          Não preencha este campo
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <label className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-slate-600">
        <input type="checkbox" name="consentimento" required className="mt-0.5" />
        Autorizo a Fluana a me contatar pelo WhatsApp/e-mail sobre esta
        demonstração, conforme a LGPD. Posso pedir para parar a qualquer momento.
      </label>

      {erro && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          <X className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {erro}
        </p>
      )}

      <Button
        type="submit"
        disabled={enviando}
        className="mt-5 w-full bg-gradient-to-r from-violet-600 via-pink-500 to-orange-400 font-bold text-white hover:opacity-95"
      >
        {enviando ? "Enviando..." : "Quero ver a Fluana funcionando"}
        <ArrowRight className="ml-2 h-4 w-4" />
      </Button>
      <p className="mt-3 text-center text-[11px] text-slate-400">
        Sem custo para conhecer · Sem compromisso · Resposta em horário comercial
      </p>
    </form>
  )
}
