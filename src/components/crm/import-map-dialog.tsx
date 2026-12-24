"use client"

import { useState } from "react"
import Papa from "papaparse"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Upload } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { brlMaskToNumber, chaveEmail, chaveTelefone } from "@/lib/utils"
import type { Database } from "@/lib/supabase/database.types"

type Campo =
  | "name"
  | "email"
  | "phone"
  | "company"
  | "role"
  | "source"
  | "value"
  | "cidade"
  | "segmento"
  | "site"
  | "observacao"

const CAMPOS: { chave: Campo; rotulo: string; obrigatorio?: boolean }[] = [
  { chave: "name", rotulo: "Nome", obrigatorio: true },
  { chave: "company", rotulo: "Empresa", obrigatorio: true },
  { chave: "email", rotulo: "E-mail" },
  { chave: "phone", rotulo: "Telefone" },
  { chave: "role", rotulo: "Cargo" },
  { chave: "source", rotulo: "Origem" },
  { chave: "value", rotulo: "Valor (R$)" },
  { chave: "cidade", rotulo: "Cidade/UF" },
  { chave: "segmento", rotulo: "Segmento" },
  { chave: "site", rotulo: "Site" },
  { chave: "observacao", rotulo: "Observação" },
]

const SINONIMOS: Record<Campo, string[]> = {
  name: ["name", "nome", "pessoas_chave", "contato"],
  company: ["company", "empresa", "razao_social"],
  email: ["email", "email_publico", "e-mail"],
  phone: ["phone", "telefone", "telefone_publico", "celular"],
  role: ["role", "cargo", "cargos_publicos"],
  source: ["source", "fonte", "origem"],
  value: ["value", "valor", "amount"],
  cidade: ["cidade", "cidade_uf", "local"],
  segmento: ["segmento", "segment"],
  site: ["site", "website", "url"],
  observacao: ["observacao", "observação", "nota_verificacao", "notes"],
}

function texto(v: unknown): string {
  return (v ?? "").toString().trim()
}

function extrairEmail(v: string): string {
  return v.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? ""
}

function extrairTelefone(v: string): string {
  for (const parte of v.split(/[/;|]/)) {
    const digitos = parte.replace(/\D/g, "")
    if (digitos.length >= 10) return digitos
  }
  return ""
}

function parseValor(v: string): number {
  if (!v) return 0
  if (/[,.]\d{1,2}$/.test(v)) return brlMaskToNumber(v)
  return parseFloat(v.replace(/[^\d.-]/g, "")) || 0
}

function normalizado(v: string): string {
  return v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
}

export function ImportMapButton() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()

  const [aberto, setAberto] = useState(false)
  const [linhas, setLinhas] = useState<Record<string, unknown>[]>([])
  const [cabecalhos, setCabecalhos] = useState<string[]>([])
  const [mapeamento, setMapeamento] = useState<Partial<Record<Campo, string>>>({})
  const [dedupe, setDedupe] = useState(true)

  const importar = useMutation({
    mutationFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")

      let existentes: { email: string | null; phone: string | null }[] = []
      if (dedupe) {
        const { data } = await supabase.from("leads")
          .select("email, phone")
        existentes = data ?? []
      }

      const emails = new Set(
        existentes.map((item) => chaveEmail(item.email)).filter(Boolean)
      )
      const telefones = new Set(
        existentes.map((item) => chaveTelefone(item.phone)).filter(Boolean)
      )

      const colunasMapeadas = new Set(
        Object.values(mapeamento).filter(Boolean) as string[]
      )
      const registros: Record<string, unknown>[] = []
      for (const linha of linhas) {
        const registro: Record<string, unknown> = { user_id: user.id, status: "new" }
        for (const { chave } of CAMPOS) {
          const coluna = mapeamento[chave]
          if (!coluna) continue
          const bruto = texto(linha[coluna])
          if (chave === "email") registro.email = extrairEmail(bruto)
          else if (chave === "phone") registro.phone = extrairTelefone(bruto)
          else if (chave === "value") registro.value = parseValor(bruto)
          else registro[chave] = bruto || null
        }

        // Preserva colunas do modelo que não têm campo próprio (prioridade,
        // quantidade de pessoas, confiança, evidência, fontes etc.).
        const extras: string[] = []
        for (const cabecalho of cabecalhos) {
          if (colunasMapeadas.has(cabecalho)) continue
          const valor = texto(linha[cabecalho])
          if (valor) extras.push(`${cabecalho}: ${valor}`)
        }
        const observacaoAtual = texto(registro.observacao)
        if (extras.length) {
          registro.observacao = [observacaoAtual, ...extras]
            .filter(Boolean)
            .join("\n")
            .slice(0, 2000)
        }
        registro.source = registro.source || "Importação CSV"

        if (!registro.name || !registro.company) continue

        if (dedupe) {
          const email = chaveEmail(texto(registro.email))
          const telefone = chaveTelefone(texto(registro.phone))
          if ((email && emails.has(email)) || (telefone && telefones.has(telefone))) {
            continue
          }
          if (email) emails.add(email)
          if (telefone) telefones.add(telefone)
        }

        registros.push(registro)
      }

      if (!registros.length) throw new Error("Nenhum lead novo para importar")

      const TAMANHO_LOTE = 200
      for (let i = 0; i < registros.length; i += TAMANHO_LOTE) {
        const { error } = await supabase.from("leads")
          .insert(
            registros.slice(i, i + TAMANHO_LOTE) as unknown as Database["public"]["Tables"]["leads"]["Insert"][]
          )
        if (error) throw error
      }
      return registros.length
    },
    onSuccess: (quantidade) => {
      toast({ title: `${quantidade} lead(s) importado(s).` })
      queryClient.invalidateQueries({ queryKey: ["leads"] })
      setAberto(false)
      setLinhas([])
      setCabecalhos([])
      setMapeamento({})
    },
    onError: (error: any) =>
      toast({
        title: "Erro na importação",
        description: error.message || "Tente novamente.",
        variant: "destructive",
      }),
  })

  function aoEscolherArquivo(evento: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0]
    if (!arquivo) return

    Papa.parse<Record<string, unknown>>(arquivo, {
      header: true,
      skipEmptyLines: true,
      complete: (resultado) => {
        const dados = resultado.data ?? []
        const colunas = Object.keys(dados[0] ?? {}).map((coluna) =>
          coluna.replace(/^\uFEFF/, "")
        )
        setCabecalhos(colunas)
        setLinhas(dados.map((linha) => {
          const limpa: Record<string, unknown> = {}
          Object.entries(linha).forEach(([chave, valor]) => {
            limpa[chave.replace(/^\uFEFF/, "")] = valor
          })
          return limpa
        }))

        const provisorio: Partial<Record<Campo, string>> = {}
        const usadas = new Set<string>()
        CAMPOS.forEach(({ chave }) => {
          const sinonimos = SINONIMOS[chave].map(normalizado).filter(Boolean)
          const encontrada = colunas.find((coluna) => {
            if (usadas.has(coluna)) return false
            const atual = normalizado(coluna)
            return (
              sinonimos.some((sinonimo) => atual === sinonimo) ||
              sinonimos.some(
                (sinonimo) => sinonimo.length >= 4 && atual.includes(sinonimo)
              )
            )
          })
          if (encontrada) {
            provisorio[chave] = encontrada
            usadas.add(encontrada)
          }
        })
        setMapeamento(provisorio)
      },
    })
    evento.target.value = ""
  }

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Upload className="mr-2 h-4 w-4" />
          Importar com mapa
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Importar com mapeamento</DialogTitle>
          <DialogDescription>
            Escolha o CSV e confira para onde vai cada coluna. Nada é descartado:
            as colunas não mapeadas você pode jogar em Observação.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Input type="file" accept=".csv,.txt" onChange={aoEscolherArquivo} />

          {linhas.length > 0 && (
            <>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      {cabecalhos.slice(0, 6).map((coluna) => (
                        <th key={coluna} className="p-2 text-left font-medium">
                          {coluna}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.slice(0, 5).map((linha, indice) => (
                      <tr key={indice} className="border-t">
                        {cabecalhos.slice(0, 6).map((coluna) => (
                          <td key={coluna} className="max-w-[180px] truncate p-2">
                            {texto(linha[coluna])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="border-t p-2 text-xs text-slate-500">
                  Primeiras 5 de {linhas.length} linhas
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {CAMPOS.map(({ chave, rotulo, obrigatorio }) => (
                  <div key={chave} className="space-y-1">
                    <Label className="text-xs">
                      {rotulo}
                      {obrigatorio && " *"}
                    </Label>
                    <Select
                      value={mapeamento[chave] ?? "nenhum"}
                      onValueChange={(valor) =>
                        setMapeamento((atual) => ({
                          ...atual,
                          [chave]: valor === "nenhum" ? undefined : valor,
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Não importar" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="nenhum">Não importar</SelectItem>
                        {cabecalhos.map((coluna) => (
                          <SelectItem key={coluna} value={coluna}>
                            {coluna}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={dedupe}
                  onChange={(evento) => setDedupe(evento.target.checked)}
                  className="h-4 w-4"
                />
                Ignorar duplicatas por e-mail ou telefone
              </label>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAberto(false)}>
            Cancelar
          </Button>
          <Button
            onClick={() => importar.mutate()}
            disabled={!linhas.length || importar.isPending}
          >
            {importar.isPending ? "Importando..." : `Importar ${linhas.length} linha(s)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
