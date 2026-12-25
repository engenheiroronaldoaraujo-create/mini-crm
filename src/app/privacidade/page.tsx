import Link from "next/link"
import { Logo } from "@/components/brand/logo"

export const metadata = {
  title: "Política de Privacidade — Fluana",
  description:
    "Como a Fluana trata os dados informados no formulário de demonstração.",
}

export default function PrivacidadePage() {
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
          Política de Privacidade
        </h1>
        <p className="mt-3 text-sm text-slate-500">
          [Preencher: razão social, CNPJ, endereço e canal do encarregado de
          dados (DPO) antes da publicação.]
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-600">
          <section>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Quais dados coletamos no formulário de demonstração
            </h2>
            <p className="mt-2">
              Nome, empresa e WhatsApp são obrigatórios para agendarmos a
              demonstração. E-mail, canal principal de atendimento, volume de
              mensagens e uma mensagem livre são opcionais e só são enviados se
              você preencher os campos correspondentes.
            </p>
          </section>
          <section>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Para que usamos
            </h2>
            <p className="mt-2">
              Usamos os dados apenas para entrar em contato sobre a
              demonstração solicitada, pelo WhatsApp e/ou e-mail informados, e
              para registrar o pedido no nosso CRM. Não vendemos dados pessoais
              nem os usamos para fins diferentes do atendimento ao seu pedido.
            </p>
          </section>
          <section>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Consentimento e revogação
            </h2>
            <p className="mt-2">
              O envio depende da sua autorização expressa no formulário. Você
              pode pedir para parar de receber mensagens a qualquer momento —
              inclusive respondendo “parar”, o que registra o opt-out e encerra
              o contato.
            </p>
          </section>
          <section>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Seus direitos (LGPD)
            </h2>
            <p className="mt-2">
              Você pode solicitar acesso, correção ou exclusão dos seus dados
              pessoais pelo canal de contato identificado no rodapé do site.
              [Preencher: e-mail do encarregado antes da publicação.]
            </p>
          </section>
          <section>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Retenção
            </h2>
            <p className="mt-2">
              Mantemos os registros do formulário enquanto forem necessários
              para atendimento e obrigações legais, com acesso restrito à
              equipe responsável pelo contato comercial.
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
