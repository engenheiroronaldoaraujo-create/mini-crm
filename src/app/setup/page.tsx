import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { AlertCircle, CheckCircle2, ExternalLink } from "lucide-react"
import { Logo } from "@/components/brand/logo"

export default function SetupPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <Logo className="mb-3" />
          <div className="flex items-center gap-2">
            <AlertCircle className="h-6 w-6 text-destructive" />
            <CardTitle className="text-2xl font-bold">Configuração Necessária</CardTitle>
          </div>
          <CardDescription>
            As credenciais do Supabase não foram encontradas neste ambiente.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="bg-slate-100 p-4 rounded-lg space-y-2">
            <h3 className="font-semibold">Para rodar localmente:</h3>
            <ol className="list-decimal list-inside space-y-2 text-sm">
              <li>
                Crie ou abra um projeto em{" "}
                <a
                  href="https://app.supabase.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-primary hover:underline"
                >
                  app.supabase.com <ExternalLink className="h-3 w-3" />
                </a>
              </li>
              <li>Em <strong>Settings → API</strong>, copie a <strong>Project URL</strong> e a chave <strong>anon/public</strong>.</li>
              <li>
                Copie <code className="bg-white px-1 rounded">env.example</code> para{" "}
                <code className="bg-white px-1 rounded">.env.local</code> e preencha as variáveis do bloco do app web.
              </li>
              <li>
                No <strong>SQL Editor</strong> do Supabase, execute o arquivo{" "}
                <code className="bg-white px-1 rounded">supabase/migrations-manual/00-TODAS.sql</code>{" "}
                (schema, RLS, triggers e planos).
              </li>
              <li>Reinicie o servidor (<code className="bg-white px-1 rounded">npm run dev</code>) e recarregue esta página.</li>
            </ol>
          </div>

          <div className="bg-blue-50 border border-blue-200 p-4 rounded-lg space-y-2">
            <h4 className="flex items-center gap-1.5 font-semibold text-blue-900">
              <CheckCircle2 className="h-4 w-4" /> Guia completo
            </h4>
            <p className="text-sm text-blue-800">
              Veja <code className="bg-white px-1 rounded">SUPABASE_SETUP.md</code>,{" "}
              <code className="bg-white px-1 rounded">env.example</code> e{" "}
              <code className="bg-white px-1 rounded">DEPLOY.md</code> para a lista de variáveis
              de webhook, voz, IA e MCP. Nunca exponha <code>SUPABASE_SERVICE_KEY</code> no navegador.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
