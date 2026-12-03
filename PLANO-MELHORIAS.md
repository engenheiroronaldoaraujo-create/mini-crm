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

## Fora do escopo (não entra)
Automações, WhatsApp/Meta, disparos, pagamentos, anexos, multiusuário/papéis,
múltiplos pipelines, API pública, 2FA, campos customizados.

## Regras de execução
1. Cada fase = 1 PR/commit pequeno → push → Vercel faz o deploy
2. Mudança de banco = 1 bloco SQL testado local (SQL Editor) antes de codar
   em cima; o SQL vai commitado em `supabase/migrations-manual/`
3. `npm run build` local tem que passar antes de todo push
4. pt-BR em toda string visível; nenhuma dependência nova sem motivo

## Estado
- [x] F0 — base no ar (Vercel + Supabase)
- [ ] F1 — valor + totais
- [ ] F2 — criação rápida
- [ ] F3 — editar/excluir
- [ ] F4 — busca e filtro
- [ ] F5 — etiquetas
- [ ] F6 — números
- [ ] F7 — follow-ups (opcional)
