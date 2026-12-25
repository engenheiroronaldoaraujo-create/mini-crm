import Link from "next/link"
import { Logo } from "@/components/brand/logo"

export const metadata = {
  title: "Termos de Uso — Fluana",
  description: "Termos de uso do site e da demonstração da Fluana.",
}

export default function TermosPage() {
  return (
    <main className="min-h-screen bg-white text-slate-800">
      <header className="border-b border-slate-200">
        <div className="mx-auto flex h-16 max-w-3xl items-center px-4 sm:px-6">
          <Link href="/" aria-label="Fluana — início">
            <Logo className="h-10" />
          </Link>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
          Termos de Uso
        </h1>
        <p className="mt-3 text-sm text-slate-500">
          [Preencher: razão social, CNPJ e endereço da empresa antes da
          publicação.]
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-600">
          <section>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Objeto
            </h2>
            <p className="mt-2">
              Este site apresenta a Fluana (AI Chat &amp; Voice CRM) e permite
              agendar uma demonstração guiada, sem custo e sem compromisso. A
              demonstração usa dados fictícios de exemplo e não constitui
              proposta comercial vinculante.
            </p>
          </section>
          <section>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Planos e implantação
            </h2>
            <p className="mt-2">
              Preços, franquias, limites e condições de implantação exibidos
              nesta página correspondem aos planos vigentes na data da
              publicação e são detalhados na proposta apresentada na
              demonstração. Recursos podem ser alterados ou descontinuados com
              comunicação aos clientes contratantes, conforme o contrato
              aplicável.
            </p>
          </section>
          <section>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Uso aceitável
            </h2>
            <p className="mt-2">
              O formulário deve ser usado apenas para solicitação legítima de
              demonstração. Envios automatizados ou em massa destinados a
              abuso do serviço poderão ser bloqueados.
            </p>
          </section>
          <section>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Privacidade
            </h2>
            <p className="mt-2">
              O tratamento dos dados informados no formulário segue a nossa{" "}
              <Link href="/privacidade" className="font-semibold underline underline-offset-2">
                Política de Privacidade
              </Link>
              .
            </p>
          </section>
          <section>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Contato
            </h2>
            <p className="mt-2">
              [Preencher: e-mail de contato da empresa antes da publicação.]
            </p>
          </section>
        </div>

        <Link href="/" className="mt-10 inline-block text-sm font-semibold text-[#0A1A3D] underline underline-offset-2">
          Voltar para a página inicial
        </Link>
      </div>
    </main>
  )
}
