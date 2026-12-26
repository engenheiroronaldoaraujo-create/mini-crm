# Fluana — Design System

> Fonte de verdade para a interface do app. Deriva de `docs/marca-fluana.md`,
> mas reduz a paleta a **um único sistema** para evitar o visual genérico de
> templates de SaaS.

## 1. Paleta

Definida em `src/app/globals.css` e exposta em `tailwind.config.ts` com
`hsl(var(--token) / <alpha-value>)` (sempre usar modificadores de opacidade, nunca hex).

| Token | Valor | Uso |
|---|---|---|
| `primary` / `ink` / `foreground` | `#0A1A3D` | Marca, CTAs primários, títulos, texto principal |
| `ink-deep` | `#141F38` | Rodapé e fundos escuros profundos |
| `background` | `#F8F9FB` | Canvas do app |
| `card` | `#FFFFFF` | Superfícies |
| `secondary` / `muted` | `#F2F4F7` | Fundos tonais, estados inativos, divisores suaves |
| `muted-foreground` | `#5B667A` | Textos secundários e meta |
| `border` / `input` / `line` | `hsl(221 32% 89%)` | Bordas hairline |
| `ia` / `ia-soft` | `#0E6B60` / `#E9F6F3` | **Somente** estado "IA ativa/online" |
| `success` / `warning` / `destructive` | verde / âmbar / vermelho contidos | Semântica de status, nunca decoração |
| `coral` | `#FF7A59` | Acento reservado da onda na landing |

**Regra da onda:** o gradiente violeta → rosa → coral existe **apenas nos
arquivos da logo** (`public/brand/*`). Não usar gradientes em barras de progresso,
cards, banners ou botões.

## 2. Tipografia

- **Poppins** (`font-display`): logo e títulos de página/seção, peso `semibold`, tracking tight.
- **Inter**: interface, formulários e texto corrido, `text-[13px]`/`text-sm`.
- **`:root .num`** (`font-variant-numeric: tabular-nums`): obrigatório em valores,
  contagens, percentuais e datas tabulares.
- Hierarquia: página `26–30px` · seção `15–18px` · corpo `13–14px` · meta `11px`.
  Reservar `font-semibold` para o que organiza a leitura; evitar `font-extrabold` e
  `uppercase` em todo rótulo.

## 3. Primitivos (`src/components/ui/`)

| Componente | Regra |
|---|---|
| `Card` | `variant="flat"` (padrão: hairline, sem sombra), `"inset"` (bloco tonal interno), `"elevated"` (somente dialogs/overlays) |
| `Button` | primary navy sem sombra colorida nem `active:scale`; `outline` hairline; `ghost` sem borda; `sm=32px`, `default=40px`, `lg=44px` |
| `Badge` / `StatusDot` / `StatusLabel` | borda fina + fundo neutro ou dot + texto; sem pills coloridas saturadas |
| `Progress` | barra sólida de 1 cor (`primary` ou `ia`), 6px, percentual `.num` ao lado |
| `Input` / `Textarea` / `SelectTrigger` | borda `input`, foco `ring-primary/15`, sem `shadow-sm` |
| `PageHeader` | título + descrição curta + 1 grupo de ações; `eyebrow` é opcional |

## 4. Don'ts (o que gera "cara de app gerado")

- Sem gradiente fora da logo — inclusive barras de progresso `violet → pink → orange`.
- Sem card dentro de card: usar `Card variant="inset"` ou divisor hairline.
- Sem `eyebrow` uppercase em toda seção.
- Sem ícone em quadrado/círculo colorido como decoração, nem 4 KPIs idênticos com ícones de cores diferentes.
- Sem hex hardcoded (`#0A1A3D`, `#12294d`, `#FF7A59`) em componentes — usar tokens.
- Sem `shadow-sm` em tudo nem `hover:-translate-y` / `hover:shadow-md` em cards de lista.

## 5. Padrões de tela

- **Shell:** sidebar branca com item ativo em fundo tonal + régua navy de 3px; topbar de 56px com título único e busca `⌘K` (não repetir breadcrumb + H2).
- **Métricas:** faixa única com divisores finos e números `.num`, em vez de grade de cards.
- **Filtros:** toolbar compacta + chips removíveis dos filtros ativos + "Limpar".
- **Listas densas:** divisores hairline e ações inline; cards só onde o item tem hierarquia própria (ex.: lead do Kanban).
- **Configurações:** abas (`Visão geral`, `Canais`, `Agentes e agenda`, `Limites e privacidade`), progresso único no topo.
- **Acessibilidade:** contraste AA, alvos ≥ 40px no mobile, foco visível, `prefers-reduced-motion`.

## 6. Checklist de migração

- [x] Tokens, primitivos e shell (`globals.css`, `tailwind.config.ts`, `ui/*`, `sidebar`, `topbar`, `mobile-nav`)
- [x] Pipeline (`/dashboard`, `kanban-board`, `kanban-column`, `kanban-card`)
- [x] Configurações (`/implantacao`, `onboarding-card`, `connections-test-card`)
- [x] Landing (`landing-page.tsx`)
- [ ] Agentes (`/agentes`: lista densa + dialog com navegação lateral)
- [ ] Conversas, Ligações, Calendário
- [ ] Conversão, Relatórios, Uso, Equipe, Plataforma
- [ ] Substituir bordas `emerald-200`/`amber-200` residuais por `border-success/25`/`border-warning/30`
