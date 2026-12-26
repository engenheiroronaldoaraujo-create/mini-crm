import { Logo } from "@/components/brand/logo"

interface AuthShellProps {
  titulo: string
  subtitulo: string
  children: React.ReactNode
}

export function AuthShell({ titulo, subtitulo, children }: AuthShellProps) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <section className="hidden flex-col justify-between border-r border-slate-200 bg-white p-12 lg:flex">
        <Logo withTagline />
        <div className="max-w-lg">
          <p className="eyebrow">AI CHAT &amp; VOICE CRM</p>
          <h1 className="mt-4 text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900">
            Do primeiro lead ao negócio fechado.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-slate-500">
            Pipeline visual, follow-ups, etiquetas e relatórios em um único
            lugar. Organize a operação comercial da sua empresa com clareza.
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            {["Funil de vendas", "Relatórios", "Equipe"].map((item) => (
              <span
                key={item}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600"
              >
                {item}
              </span>
            ))}
          </div>
        </div>
        <p className="text-xs text-slate-400">© 2026 Fluana. Todos os direitos reservados.</p>
      </section>

      <section className="flex items-center justify-center bg-background p-4 sm:p-8">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Logo withTagline />
          </div>
          <div className="mb-6">
            <p className="eyebrow">ACESSO</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
              {titulo}
            </h2>
            <p className="mt-1 text-sm text-slate-500">{subtitulo}</p>
          </div>
          <div className="surface border-0 p-6 shadow-xl shadow-slate-900/5">
            {children}
          </div>
          <p className="mt-6 text-center text-xs text-slate-400">
            Acesso restrito à sua equipe
          </p>
        </div>
      </section>
    </main>
  )
}
