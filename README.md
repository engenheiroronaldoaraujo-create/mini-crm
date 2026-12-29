# Fluana

Sistema de gerenciamento de leads desenvolvido com Next.js 14+, TypeScript, Supabase e TanStack Query. Além do CRM web, o repositório inclui dois serviços Node na VPS: `servico-voz/` (ligações com IA via Asterisk + Gemini Live) e `servico-mcp/` (MCP para ChatGPT/agentes externos). Detalhes de integração em `docs/integracoes/`.

## 🚀 Stack Tecnológica

- **Framework:** Next.js 14+ (App Router, TypeScript)
- **Styling:** Tailwind CSS + Shadcn/UI
- **Icons:** Lucide React
- **Backend/Auth:** Supabase (Auth com RLS + Database)
- **State/Async:** TanStack Query (v5) para cache e atualizações otimistas
- **Drag & Drop:** @dnd-kit/core + @dnd-kit/sortable
- **Forms:** React Hook Form + Zod (Validação estrita)
- **Utils:** papaparse (CSV Import), xlsx (Excel Export), date-fns

## 📋 Pré-requisitos

- Node.js 18+ instalado
- Conta no Supabase (gratuita)
- npm ou yarn

## 🛠️ Instalação

1. **Clone o repositório e instale as dependências:**

```bash
npm install
```

2. **Configure as variáveis de ambiente:**

Copie o arquivo `env.example` para `.env.local` (o arquivo lista também as variáveis dos serviços de voz e MCP — copie só o bloco do componente que você vai rodar):

```bash
cp env.example .env.local
```

Edite o `.env.local` com suas credenciais do Supabase:

```env
NEXT_PUBLIC_SUPABASE_URL=sua_url_do_supabase
NEXT_PUBLIC_SUPABASE_ANON_KEY=sua_chave_anonima_do_supabase
```

3. **Configure o banco de dados no Supabase:**

Execute o arquivo **`supabase/migrations-manual/00-TODAS.sql`** completo no SQL Editor do
Supabase (é gerado a partir de `supabase/migrations/` e contém o schema atual,
políticas RLS, triggers e tabelas de planos/implantação). Faça backup antes em
ambientes com dados. Para integrações de webhook, voz e MCP, configure também
`SUPABASE_SERVICE_KEY` e as demais variáveis listadas em `env.example`.

> O SQL abaixo é o esquema histórico do Mini CRM e **não** substitui as migrations.

<details>
<summary>SQL original (histórico)</summary>

Execute os seguintes SQL no SQL Editor do Supabase:

```sql
-- Criar tabela de leads
CREATE TABLE leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  company TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'negotiation', 'closed', 'lost')),
  source TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Criar tabela de interações
CREATE TABLE interactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('call', 'email', 'meeting', 'note')),
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Habilitar RLS (Row Level Security)
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE interactions ENABLE ROW LEVEL SECURITY;

-- Políticas RLS para leads
CREATE POLICY "Users can view their own leads"
  ON leads FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own leads"
  ON leads FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own leads"
  ON leads FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own leads"
  ON leads FOR DELETE
  USING (auth.uid() = user_id);

-- Políticas RLS para interactions
CREATE POLICY "Users can view interactions of their leads"
  ON interactions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM leads
      WHERE leads.id = interactions.lead_id
      AND leads.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert interactions for their leads"
  ON interactions FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM leads
      WHERE leads.id = interactions.lead_id
      AND leads.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update interactions of their leads"
  ON interactions FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM leads
      WHERE leads.id = interactions.lead_id
      AND leads.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete interactions of their leads"
  ON interactions FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM leads
      WHERE leads.id = interactions.lead_id
      AND leads.user_id = auth.uid()
    )
  );
```

</details>

4. **Execute o projeto:**

```bash
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000) no seu navegador.

## ✨ Funcionalidades

- ✅ **Autenticação:** Login e registro com Supabase Auth
- ✅ **Kanban Board:** Pipeline visual com drag & drop entre colunas
- ✅ **UI Otimista:** Atualizações instantâneas com rollback automático em caso de erro
- ✅ **Criação de Leads:** Modal com validação completa e máscara de telefone
- ✅ **Detalhes do Lead:** Sheet lateral com informações e histórico de interações
- ✅ **Timeline de Interações:** Visualização cronológica de todas as interações
- ✅ **Adicionar Interações:** Formulário para registrar ligações, emails, reuniões e notas
- ✅ **Importação CSV:** Validação de cabeçalhos e importação em lote
- ✅ **Exportação Excel:** Download de todos os leads filtrados
- ✅ **Design Responsivo:** Funciona perfeitamente em mobile e desktop
- ✅ **Proteção de Rotas:** Middleware protegendo rotas autenticadas
- ✅ **Pipelines, etiquetas e follow-ups:** múltiplos funis, tags coloridas e lembretes de acompanhamento
- ✅ **Equipe e workspaces:** papéis (owner/admin/vendedor/visualizador), convites por link e responsável por lead
- ✅ **Conversão de campanhas:** atribuição estruturada de anúncio, investimento manual, custo por reunião, ROAS, fila de speed-to-lead e handoffs pendentes
- ✅ **Calendário comercial:** agendamento manual e pela IA, responsável por especialista, confirmação, realizado, no-show, reagendamento e link de reunião
- ✅ **Implantação e saúde:** checklist do piloto, vínculo de instâncias WhatsApp por workspace, diagnóstico de integrações, franquias de IA/voz/mensagens e política de gravação
- ✅ **Resumo inteligente:** resumo, próxima ação e dados de qualificação extraídos das conversas
- ✅ **WhatsApp (Evolution):** central de conversas com realtime, status de entrega, handoff para humano, opt-out centralizado e sincronização do histórico existente da instância (sem disparar IA)
- ✅ **Ligações com IA:** agente de voz (Asterisk + Gemini Live) com gravação, transcrição, qualificação do lead e base de conhecimento do agente
- ✅ **Agentes de IA configuráveis** pela tela `/agentes`, com versões e auditoria das alterações; o prompt manual do agente é a única fonte de regras do atendimento e os prompts auxiliares (resumo, áudio e copiloto) também são editáveis no painel
- ✅ **IA nativa da plataforma:** proprietário configura provedor, chave criptografada, modelos e teto global em `/plataforma`; workspaces configuram apenas comportamento, canais, agenda e franquias em `/configuracoes`

## 📱 Responsividade

O Kanban Board se adapta automaticamente:
- **Desktop:** Colunas horizontais com scroll horizontal
- **Mobile:** Scroll horizontal com snap para melhor UX

## 🎨 Design

- Tema "Modern SaaS" com cores Indigo/Violet
- Background `bg-slate-50`
- Cards brancos com sombras sutis
- Feedback visual com toasts (Sonner)

## 📦 Estrutura do Projeto

```
src/
  app/                    # Rotas Next.js (App Router)
    auth/                 # Páginas de autenticação
    dashboard/            # Dashboard principal
  components/
    ui/                   # Componentes Shadcn/UI
    crm/                  # Componentes específicos do CRM
    dashboard/            # Componentes do dashboard
  lib/
    supabase/            # Clientes Supabase
    validations/          # Schemas Zod
    utils.ts              # Utilitários
  types/                  # Tipos TypeScript
  hooks/                  # Custom hooks
  middleware.ts           # Middleware de autenticação
servico-voz/              # Serviço de voz (Asterisk/AudioSocket + Gemini Live)
servico-mcp/              # Serviço MCP (ChatGPT/agentes externos)
supabase/migrations/      # Migrations SQL versionadas (fonte do schema)
docs/integracoes/         # Evolution/n8n, voz Gemini e MCP
```

## 🚢 Deploy

O projeto está pronto para deploy na Vercel:

1. Conecte seu repositório à Vercel
2. Configure as variáveis de ambiente
3. Deploy automático!

## 📝 Notas

- O sistema usa **RLS (Row Level Security)** do Supabase: cada registro é isolado por `workspace_id` e papel ativo (`owner`, `admin`, `vendedor`, `visualizador`)
- O histórico de estágio, os timestamps do funil e os eventos de conversão são gravados por triggers no banco, garantindo consistência entre kanban, edição, webhook e voz
- A migração `018-confianca-conversao.sql` (espelhada em `supabase/migrations/`) deve ser aplicada antes do deploy desta versão
- Opt-out, limites de consumo e autorização são aplicados no servidor; campanhas em massa permanecem fora do escopo do piloto
- **Importante:** o modo `controlled` com Evolution não é apresentado como API oficial do WhatsApp. A central `/implantacao` registra o modo de cada instância e a migração para Cloud API deve ser feita em paralelo

## 🤝 Contribuindo

Este é um projeto de teste técnico. Sinta-se livre para sugerir melhorias!

## 📄 Licença

MIT

