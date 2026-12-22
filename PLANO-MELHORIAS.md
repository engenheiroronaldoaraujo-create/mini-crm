# Plano — mini-crm: funções básicas (sem automações)

> Última atualização: 2026-12-03
> Premissa: aproximar o board do padrão "pipeline de vendas" (totais, valores,
> criação rápida) sem automações, sem WhatsApp, sem VPS. Deploy segue na Vercel.

## Onde estamos

✅ Auth, kanban arrastável, detalhe + timeline de interações, import CSV,
export Excel, responsivo mobile, build estável na Vercel.

## Fases

### F1 — Negócio com valor + totais por coluna
- Migration SQL: `alter table leads add column value numeric(12,2) default 0`
  (+ RLS continua igual — mesma tabela, sem policy nova)
- Campo "Valor (R$)" no Novo Lead (máscara BRL) e edição
- Card mostra **empresa + valor** (troca cargo+tempo por valor+tempo)
- Cabeçalho da coluna: **Total R$ X + Negócios: N** (soma otimista no client)
- Formato pt-BR (`Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`)

### F2 — Criação rápida no contexto
- Botão **"+" no cabeçalho de cada coluna** → abre o Novo Lead já com aquele estágio
- **CTA "Criar Negócio"** em coluna vazia (tracejado, como na referência)
- Cor por estágio (bolinha colorida no header da coluna)
- Breadcrumb simples (`Pipeline de Vendas > Board`) no topo do dashboard

### F3 — Gestão do lead (editar/excluir)
- Editar lead (mesmo dialog, modo edição)
- Excluir lead (confirmação; cascata apaga interações pela FK)
- Validação: sem valor negativo; nome/empresa obrigatórios (já são)

### F4 — Busca e filtro no funil
- Busca por nome/empresa (client-side sobre os leads carregados)
- Filtro por origem (select com origens existentes)
- Contador "X de Y leads" quando filtrado; limpar filtro em 1 clique

### F5 — Etiquetas
- Tabelas `tags` (`id, user_id, nome unique por usuário, cor`) + `lead_tags`
  (`lead_id, tag_id`) + RLS por `user_id`
- Criar/renomear/excluir etiqueta (excluir não apaga leads, só o vínculo)
- Atribuir no Novo Lead e no detalhe (multi-select com as existentes + criar nova)
- Etiqueta aparece no **card** (bolinha + nome, máx. 2 + "+N")
- Filtro por etiqueta no funil (combina com a busca da F4)

### F6 — Dashboard de números
- Cards: valor total em aberto, ganhos no mês, taxa de conversão, ticket médio
- Tudo derivado dos leads (sem tabela nova, sem cron)
- Regra "ganho/perdido no mês" usa `created_at` + `status` (sem histórico de
  estágio — documentar a limitação; histórico real fica pra v2)

### F7 (opcional) — Follow-ups simples
- Tabela `follow_ups` (`lead_id, descricao, due_date, done`) + RLS por `user_id`
- Aba no detalhe do lead + lista "para hoje / atrasados" no topo do dashboard
- **Sem** lembrete automático, sem e-mail, sem cron — só registro e visualização

## Fora do escopo (decisão)
Automações, IA, anexos, e-mail integrado, WhatsApp/templates, campos
personalizados, API pública, 2FA, billing.

## Regras de execução
1. Cada fase = 1 commit pequeno → push → Vercel faz o deploy
2. Mudança de banco = 1 bloco SQL em `supabase/migrations-manual/` (numerado),
   rodado no SQL Editor antes do código que depende dele, espelhado no mesmo
   commit em `supabase/migrations/` (timestamp, formato do CLI Supabase).
   `migrations-manual/00-TODAS.sql` é gerado a partir de `migrations/` — não editar à mão
3. `npm run build` local passou antes de todo push
4. pt-BR em toda string visível; nenhuma dependência nova sem motivo

## Estado — roadmap completo concluído

- [x] M1 — busca global (nome, empresa, e-mail, telefone, cidade, segmento, obs.)
- [x] M2 — filtros salvos na URL (origem, segmento, contato, etiqueta, pipeline)
- [x] M3 — card rico (cor do estágio, cidade, telefone, notas, etiquetas)
- [x] M4 — detalhe editável (editar, excluir, duplicar, tel/mailto/site)
- [x] M4b — criação rápida por estágio (+ na coluna, CTA em coluna vazia)
- [x] M5 — KPIs no topo (em aberto, ganhos, conversão, parados 7+ dias)
- [x] M6 — skeleton, estado vazio, "Salvando...", toast de erro
- [x] F5 — etiquetas (CRUD, card, detalhe, filtro)
- [x] F7 — follow-ups com data (hoje/atrasados no topo)
- [x] F8 — motivo de perda + previsão de fechamento
- [x] F9 — histórico de estágio ("há X dias", alerta >21 dias)
- [x] F10 — seleção em lote, ordenação e duplicar
- [x] F11 — importar com mapeamento de colunas e deduplicação
- [x] F12 — relatórios (ganhos por mês, conversão, motivos de perda)
- [x] F13 — múltiplos pipelines
- [x] F14 — workspaces, papéis e convites
- [x] F15 — responsável por lead e filtro "só meus"

SQLs em `supabase/migrations-manual/`: `001` cidade/segmento · `002` site ·
`003` etiquetas · `004` follow-ups/qualificação/histórico · `005` pipelines ·
`006` equipe/workspaces/responsável (**fazer backup antes — mexe em RLS**).
