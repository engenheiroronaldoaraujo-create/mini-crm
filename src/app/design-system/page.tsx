import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { StatusDot, StatusLabel } from "@/components/ui/status-dot"
import { PageHeader } from "@/components/ui/page-header"
import { Sidebar } from "@/components/dashboard/sidebar"
import { Topbar } from "@/components/dashboard/topbar"

export const dynamic = "force-dynamic"

const TOKENS = [
  ["primary / ink", "hsl(var(--primary))"],
  ["background", "hsl(var(--background))"],
  ["card", "hsl(var(--card))"],
  ["secondary", "hsl(var(--secondary))"],
  ["border", "hsl(var(--border))"],
  ["ia", "hsl(var(--ia))"],
  ["success", "hsl(var(--success))"],
  ["warning", "hsl(var(--warning))"],
  ["destructive", "hsl(var(--destructive))"],
  ["coral (onda)", "hsl(var(--wave-coral))"],
]

export default function DesignSystemPage() {
  return (
    <div className="flex h-screen bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-4xl space-y-6">
            <PageHeader
              title="Design System"
              description="Referência visual dos tokens e primitivos. Regras completas em docs/design-system.md."
            />

            <Card>
              <CardHeader>
                <CardTitle>Tokens</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {TOKENS.map(([nome, cor]) => (
                  <div key={nome} className="min-w-0">
                    <div className="h-12 rounded-lg border border-border" style={{ background: cor }} />
                    <p className="mt-1.5 truncate text-[11px] font-medium text-foreground">{nome}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <div className="grid gap-4 sm:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Botões</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  <Button>Primário</Button>
                  <Button variant="outline">Outline</Button>
                  <Button variant="secondary">Secundário</Button>
                  <Button variant="ghost">Ghost</Button>
                  <Button variant="destructive">Excluir</Button>
                  <Button size="sm">Compacto</Button>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Estados e progresso</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <Badge>Default</Badge>
                    <Badge variant="outline">Outline</Badge>
                    <StatusLabel tone="ia">IA ativa</StatusLabel>
                    <StatusLabel tone="success">Concluído</StatusLabel>
                    <StatusLabel tone="warning">Pendente</StatusLabel>
                    <StatusDot tone="destructive" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] text-muted-foreground">Implantação <span className="num">67%</span></p>
                    <Progress value={67} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] text-muted-foreground">IA nativa <span className="num">40%</span></p>
                    <Progress value={40} tone="ia" />
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Faixa de métricas</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 divide-y divide-border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                {[
                  ["Em aberto", "R$ 42.800,00"],
                  ["Ganhos", "R$ 18.500,00"],
                  ["Conversão", "24%"],
                  ["Parados 7+ dias", "3"],
                ].map(([titulo, valor]) => (
                  <div key={titulo} className="px-4 py-3 first:pl-0">
                    <p className="text-[11px] text-muted-foreground">{titulo}</p>
                    <p className="num mt-1 text-2xl font-semibold tracking-tight text-foreground">{valor}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card variant="inset">
              <CardHeader>
                <CardTitle>Superfície inset</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Usada para blocos internos, sem card dentro de card.
              </CardContent>
            </Card>
          </div>
        </main>
      </div>
    </div>
  )
}
