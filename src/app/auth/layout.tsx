// As telas de auth criam o client Supabase em tempo de execução,
// então não podem ser pré-renderizadas no build — isso também permite
// build na Vercel sem as variáveis de ambiente presentes.
export const dynamic = "force-dynamic"

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <>{children}</>
}
