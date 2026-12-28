import {
  BarChart3,
  Bot,
  CalendarDays,
  FileBarChart,
  Gauge,
  LayoutDashboard,
  MessagesSquare,
  PhoneCall,
  Settings2,
  ShieldCheck,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react"

export interface ItemNavegacao {
  href: string
  rotulo: string
  descricao: string
  icone: LucideIcon
  grupo: "Operação" | "Inteligência" | "Gestão" | "Plataforma"
  /** Exibido apenas para o proprietário da plataforma. */
  plataforma?: boolean
}

export const NAVEGACAO: ItemNavegacao[] = [
  {
    href: "/dashboard",
    rotulo: "Pipeline",
    descricao: "Funil de vendas, leads e follow-ups",
    icone: LayoutDashboard,
    grupo: "Operação",
  },
  {
    href: "/conversas",
    rotulo: "Conversas",
    descricao: "Caixa de entrada do WhatsApp",
    icone: MessagesSquare,
    grupo: "Operação",
  },
  {
    href: "/ligacoes",
    rotulo: "Ligações",
    descricao: "Histórico e gravações de voz",
    icone: PhoneCall,
    grupo: "Operação",
  },
  {
    href: "/calendario",
    rotulo: "Calendário",
    descricao: "Agenda e reuniões",
    icone: CalendarDays,
    grupo: "Operação",
  },
  {
    href: "/agentes",
    rotulo: "Agentes IA",
    descricao: "Prompts, base de conhecimento e simulação",
    icone: Bot,
    grupo: "Inteligência",
  },
  {
    href: "/operador",
    rotulo: "Copiloto IA",
    descricao: "Chat do operador com o agente para consultar e agir nos leads",
    icone: Sparkles,
    grupo: "Inteligência",
  },
  {
    href: "/conversao",
    rotulo: "Conversão",
    descricao: "Campanhas de anúncio e ROAS",
    icone: BarChart3,
    grupo: "Inteligência",
  },
  {
    href: "/relatorios",
    rotulo: "Relatórios",
    descricao: "Ganhos, conversão e perdas",
    icone: FileBarChart,
    grupo: "Gestão",
  },
  {
    href: "/equipe",
    rotulo: "Equipe",
    descricao: "Membros, papéis e convites",
    icone: Users,
    grupo: "Gestão",
  },
  {
    href: "/uso",
    rotulo: "Uso e auditoria",
    descricao: "Consumo, franquias e histórico",
    icone: Gauge,
    grupo: "Gestão",
  },
  {
    href: "/configuracoes",
    rotulo: "Configurações",
    descricao: "Implantação, WhatsApp, SIP e limites",
    icone: Settings2,
    grupo: "Gestão",
  },
  {
    href: "/plataforma",
    rotulo: "Plataforma",
    descricao: "Clientes, IA nativa e auditoria global",
    icone: ShieldCheck,
    grupo: "Plataforma",
    plataforma: true,
  },
]

export const GRUPOS_NAVEGACAO = [
  "Operação",
  "Inteligência",
  "Gestão",
  "Plataforma",
] as const

export function itensVisiveis(isPlatformOwner: boolean): ItemNavegacao[] {
  return NAVEGACAO.filter((item) => !item.plataforma || isPlatformOwner)
}
