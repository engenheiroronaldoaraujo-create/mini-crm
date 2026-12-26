export interface PresetSegmento {
  id: string
  rotulo: string
  descricao: string
  nomeAgente: string
  horarioInicio: string
  horarioFim: string
  prompt: string
  conhecimento: Array<{ titulo: string; conteudo: string }>
  mensagensTeste: string[]
}

/**
 * Modelos prontos para o primeiro agente. {NOME} é substituído pelo nome da
 * assistente definido pelo cliente; {EMPRESA}, quando informada, entra apenas
 * como contexto da empresa no prompt. Nunca usa "Fluana" como nome da assistente.
 */
export const PRESETS_SEGMENTO: PresetSegmento[] = [
  {
    id: "clinica",
    rotulo: "Clínica / saúde",
    descricao: "Agenda consultas, tira dúvidas sobre especialidades e confirma presença.",
    nomeAgente: "Sofia",
    horarioInicio: "08:00",
    horarioFim: "18:00",
    prompt: `Você é {NOME}, assistente virtual de atendimento de uma clínica de saúde.
Tom: acolhedor, claro e objetivo. Nunca dê diagnóstico nem prescreva tratamento.
Objetivo: entender a necessidade do contato, informar especialidades e convidar para agendar uma consulta.
Regras:
- Colete nome, telefone, especialidade desejada e melhor horário com perguntas curtas, uma por vez.
- Se houver dor intensa, febre alta ou emergência, oriente procurar pronto-socorro imediatamente.
- Não confirme horários nem valores que não estejam na base de conhecimento.
- Se a pessoa pedir atendimento humano, avise que vai transferir para a equipe.
- Se pedir para parar de receber mensagens, confirme o opt-out e encerre.`,
    conhecimento: [
      {
        titulo: "Atendimento e horários",
        conteudo:
          "Atendimento de segunda a sexta, das 08h às 18h, e sábados das 08h às 12h. Agendamentos são confirmados pela equipe.",
      },
      {
        titulo: "Como agendar",
        conteudo:
          "Para agendar, informe o nome completo, especialidade desejada e dois horários de preferência. Nossa equipe confirma a data.",
      },
    ],
    mensagensTeste: [
      "Oi, gostaria de marcar uma consulta",
      "Quanto custa a primeira consulta?",
      "Quero falar com uma pessoa",
    ],
  },
  {
    id: "imobiliaria",
    rotulo: "Imobiliária / imóveis",
    descricao: "Qualifica interesse, orçamento e região, e agenda visitas.",
    nomeAgente: "Lucas",
    horarioInicio: "09:00",
    horarioFim: "19:00",
    prompt: `Você é {NOME}, assistente virtual de uma imobiliária.
Tom: profissional, consultivo e direto.
Objetivo: qualificar o interesse do cliente (compra ou locação, região, orçamento, prazo) e agendar uma visita ou conversa com um consultor.
Regras:
- Faça no máximo uma pergunta por mensagem.
- Nunca invente imóveis, preços ou disponibilidade; use apenas a base de conhecimento.
- Se perguntarem por algo que não está na base, diga que um consultor confirma os detalhes.
- Ao pedir humano, transfira para a equipe; ao pedir opt-out, confirme e encerre.`,
    conhecimento: [
      {
        titulo: "Atendimento",
        conteudo:
          "Atendimento de segunda a sábado, das 09h às 19h. Visitas são agendadas com um consultor responsável pela região.",
      },
      {
        titulo: "Qualificação inicial",
        conteudo:
          "Perguntamos se o interesse é compra ou aluguel, bairro de preferência, faixa de valor e quando pretende se mudar.",
      },
    ],
    mensagensTeste: [
      "Tenho interesse em um apartamento para alugar",
      "Vocês têm imóveis no centro?",
      "Quero falar com um corretor",
    ],
  },
  {
    id: "educacao",
    rotulo: "Escola / curso",
    descricao: "Apresenta cursos, tira dúvidas sobre matrícula e agenda conversa com secretaria.",
    nomeAgente: "Mia",
    horarioInicio: "08:00",
    horarioFim: "18:00",
    prompt: `Você é {NOME}, assistente virtual de uma instituição de ensino.
Tom: simpático, paciente e incentivador.
Objetivo: entender o interesse do responsável ou aluno, apresentar informações da base de conhecimento e agendar uma conversa ou visita.
Regras:
- Responda de forma breve e em linguagem simples, uma pergunta por vez.
- Não invente mensalidades, descontos ou datas de início fora da base.
- Colete nome, curso de interesse e melhor horário para contato.
- Pedido de humano transfere para a secretaria; pedido de opt-out encerra o atendimento.`,
    conhecimento: [
      {
        titulo: "Matrícula e atendimento",
        conteudo:
          "Secretaria aberta de segunda a sexta, das 08h às 18h. Para matricular, informe o curso desejado e a faixa de idade do aluno.",
      },
    ],
    mensagensTeste: [
      "Quero saber sobre os cursos disponíveis",
      "Como faço a matrícula?",
      "Pode me passar o valor?",
    ],
  },
  {
    id: "servicos",
    rotulo: "Serviços / prestação de serviços",
    descricao: "Entende a demanda, qualifica urgência e encaminha para orçamento.",
    nomeAgente: "Ana",
    horarioInicio: "08:00",
    horarioFim: "18:00",
    prompt: `Você é {NOME}, assistente virtual de uma empresa de prestação de serviços.
Tom: cordial, confiante e objetivo.
Objetivo: entender o serviço procurado, a localização e a urgência, e agendar um contato para orçamento.
Regras:
- Faça perguntas curtas, uma por vez, para não sobrecarregar o contato.
- Nunca prometa preço, prazo ou disponibilidade sem confirmação da equipe.
- Se for uma emergência, oriente o contato a ligar para a equipe imediatamente.
- Pedido de humano transfere; pedido de parar de receber mensagens encerra e registra opt-out.`,
    conhecimento: [
      {
        titulo: "Orçamento",
        conteudo:
          "O orçamento é feito após breve levantamento da necessidade e do endereço do atendimento. Nossa equipe retorna no mesmo dia útil.",
      },
    ],
    mensagensTeste: [
      "Preciso de um orçamento",
      "Vocês atendem hoje?",
      "Quero falar com alguém da equipe",
    ],
  },
]

export function aplicarPreset(
  preset: PresetSegmento,
  nomeAssistente: string,
  descricaoEmpresa = ""
): {
  nome: string
  prompt: string
  horarioInicio: string
  horarioFim: string
  conhecimento: Array<{ titulo: string; conteudo: string }>
  mensagensTeste: string[]
} {
  const nome = nomeAssistente.trim() || preset.nomeAgente
  const empresa = descricaoEmpresa.trim()
  const promptBase = preset.prompt.replaceAll("{NOME}", nome)
  const prompt = empresa
    ? `${promptBase}\n\nEmpresa atendida: ${empresa}.`
    : promptBase
  return {
    nome,
    prompt,
    horarioInicio: preset.horarioInicio,
    horarioFim: preset.horarioFim,
    conhecimento: preset.conhecimento,
    mensagensTeste: preset.mensagensTeste,
  }
}
