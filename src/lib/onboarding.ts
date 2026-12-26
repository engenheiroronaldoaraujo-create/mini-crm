export const ETAPAS_ONBOARDING = [
  "empresa",
  "whatsapp",
  "agente",
  "agenda",
  "funil",
  "equipe",
] as const

export type EtapaOnboarding = (typeof ETAPAS_ONBOARDING)[number]
export type AceiteOnboarding = "em_andamento" | "concluido"

export interface EtapaStatus {
  chave: EtapaOnboarding
  rotulo: string
  detalhe: string
  concluida: boolean
  /** Link para a tela que resolve a etapa; nulo quando já concluída ou sem destino único. */
  href: string | null
  /** Ação inline opcional (ex.: criar lead de teste). */
  acao?: "lead_teste"
}

export interface StatusOnboarding {
  etapas: EtapaStatus[]
  concluidas: number
  total: number
  percentual: number
  status: AceiteOnboarding
  proximaEtapa: EtapaOnboarding | null
  companySegment: string | null
  assistido: boolean
  responsavelNome: string | null
  startedAt: string | null
}

export interface DadosProntidao {
  companySegment: string | null
  assistido: boolean
  responsavelNome: string | null
  startedAt: string | null
  whatsappAtivo: boolean
  agentePronto: boolean
  conhecimentos: number
  agendaConfigurada: boolean
  funis: number
  leads: number
  membrosAtivos: number
}

/**
 * Fonte única de verdade do progresso de implantação.
 * Nenhuma etapa pode ser marcada manualmente: todos os critérios vêm do estado real.
 */
export function calcularStatusOnboarding(
  d: DadosProntidao
): StatusOnboarding {
  const etapas: EtapaStatus[] = [
    {
      chave: "empresa",
      rotulo: "Dados da empresa e segmento",
      detalhe: "Conte o que sua empresa faz para a IA falar certo.",
      concluida: Boolean(d.companySegment?.trim()),
      href: "/configuracoes",
    },
    {
      chave: "whatsapp",
      rotulo: "Conectar o WhatsApp",
      detalhe: "Vincule a instância e valide a conexão com o número.",
      concluida: d.whatsappAtivo,
      href: "/configuracoes",
    },
    {
      chave: "agente",
      rotulo: "Criar e treinar o agente de IA",
      detalhe: `Agente ativo com base de conhecimento (${d.conhecimentos} item(ns) cadastrado(s)).`,
      concluida: d.agentePronto && d.conhecimentos > 0,
      href: "/agentes",
    },
    {
      chave: "agenda",
      rotulo: "Agenda e especialista",
      detalhe: "Disponibilidade semanal para a IA agendar sem conflito.",
      concluida: d.agendaConfigurada,
      href: "/calendario",
    },
    {
      chave: "funil",
      rotulo: "Funil padrão e primeiro lead",
      detalhe: "Crie um lead de teste para ver o fluxo funcionando.",
      concluida: d.funis > 0 && d.leads > 0,
      href: "/dashboard",
      acao: "lead_teste",
    },
    {
      chave: "equipe",
      rotulo: "Convidar a equipe",
      detalhe: "Respeitando o limite de usuários do seu plano.",
      concluida: d.membrosAtivos > 1,
      href: "/equipe",
    },
  ]

  const concluidas = etapas.filter((item) => item.concluida).length
  const proxima = etapas.find((item) => !item.concluida)?.chave ?? null

  return {
    etapas,
    concluidas,
    total: etapas.length,
    percentual: Math.round((concluidas / etapas.length) * 100),
    status: concluidas === etapas.length ? "concluido" : "em_andamento",
    proximaEtapa: proxima,
    companySegment: d.companySegment,
    assistido: d.assistido,
    responsavelNome: d.responsavelNome,
    startedAt: d.startedAt,
  }
}
