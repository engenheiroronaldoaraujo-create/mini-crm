"use client"

import { useRef } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Upload, Download } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import Papa from "papaparse"
import { leadSchema } from "@/lib/validations/lead"
import { chaveEmail, chaveTelefone } from "@/lib/utils"

const SEM_INFO = "Não identificado publicamente"

// Extrai todos os emails válidos do texto ("a@x.com / b@y.com" -> [a@x.com, b@y.com]).
// Textos como "Não publicado", "(contato via site)" ou URLs retornam [].
function extrairEmails(texto: string): string[] {
  return texto.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? []
}

// Extrai todos os telefones com 10+ dígitos (separadores "/", ";" ou "|).
function extrairTelefones(texto: string): string[] {
  const telefones: string[] = []
  for (const parte of texto.split(/[/;|]/)) {
    const digitos = parte.replace(/\D/g, "")
    if (digitos.length >= 10 && !telefones.includes(digitos)) {
      telefones.push(digitos)
    }
  }
  return telefones
}

// Mapeia uma linha do CSV de prospecção (AtendaTop Sul / Master) para o formato do lead.
// Telefone: usa o primeiro da lista ("a / b" -> a). Pessoa/cargo: quando não
// identificados, usa a empresa como nome e "Não identificado" como cargo.
// Campos extras (segmento, cidade, site, aderência, verificação) vão para observação.
function mapearProspectSul(row: any) {
  const texto = (v: any) => (v ?? "").toString().trim()
  const semInfo = (v: string) => !v || v === SEM_INFO
  const listaPessoas = texto(row.pessoas_chave)
  const listaCargos = texto(row.cargos_publicos)
  // O lead é uma pessoa; as demais pessoas-chave ficam na observação.
  const pessoa = listaPessoas.split(/[;|]/)[0].trim() || listaPessoas
  const cargo = listaCargos.split(/[;|]/)[0].trim() || listaCargos
  const emails = extrairEmails(texto(row.email_publico))
  const telefones = extrairTelefones(texto(row.telefone_publico))
  const partes = [
    texto(row.prioridade) && `Prioridade: ${texto(row.prioridade)}`,
    texto(row.qtd_pessoas) && `Qtd. pessoas-chave: ${texto(row.qtd_pessoas)}`,
    listaPessoas && `Pessoas-chave: ${listaPessoas}`,
    listaCargos && `Cargos: ${listaCargos}`,
    texto(row.confianca_pessoa) &&
      `Confiança do contato: ${texto(row.confianca_pessoa)}`,
    texto(row.status_pessoa) && `Status do contato: ${texto(row.status_pessoa)}`,
    texto(row.evidencia_pessoa) &&
      `Evidência: ${texto(row.evidencia_pessoa)}`,
    texto(row.estado) && `Estado: ${texto(row.estado)}`,
    texto(row.segmento) && `Segmento: ${texto(row.segmento)}`,
    texto(row.cidade_uf) && `Local: ${texto(row.cidade_uf)}`,
    texto(row.site) && `Site: ${texto(row.site)}`,
    texto(row.sinal_de_aderencia) && `Aderência: ${texto(row.sinal_de_aderencia)}`,
    texto(row.fonte) && `Fonte: ${texto(row.fonte)}`,
    texto(row.nota_verificacao) && `Verificação: ${texto(row.nota_verificacao)}`,
    texto(row.fontes_pessoas_chave) &&
      texto(row.fontes_pessoas_chave) !== SEM_INFO &&
      `Fontes (pessoas): ${texto(row.fontes_pessoas_chave)}`,
    telefones.length > 1 && `Outros telefones: ${telefones.slice(1).join("; ")}`,
    emails.length > 1 && `Outros e-mails: ${emails.slice(1).join("; ")}`,
  ].filter(Boolean)
  return {
    name: semInfo(pessoa) ? texto(row.empresa) : pessoa,
    email: emails[0] ?? "",
    phone: telefones[0] ?? "",
    company: texto(row.empresa),
    role: semInfo(cargo) ? "Não identificado" : cargo,
    source: texto(row.fonte) || "Prospecção CSV",
    status: "new",
    cidade: texto(row.cidade_uf) || null,
    segmento: texto(row.segmento) || null,
    site: texto(row.site) || null,
    observacao: partes.join("\n").slice(0, 2000),
  }
}

export function ImportExportActions() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const supabase = createClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const importMutation = useMutation({
    mutationFn: async (leads: any[]) => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")

      const { data: existentes } = await (supabase
        .from("leads") as any)
        .select("email, phone")

      const emails = new Set(
        (existentes ?? []).map((item: any) => chaveEmail(item.email)).filter(Boolean)
      )
      const telefones = new Set(
        (existentes ?? []).map((item: any) => chaveTelefone(item.phone)).filter(Boolean)
      )

      const novos: any[] = []
      for (const lead of leads) {
        const email = chaveEmail(lead.email)
        const telefone = chaveTelefone(lead.phone)
        if ((email && emails.has(email)) || (telefone && telefones.has(telefone))) {
          continue
        }
        if (email) emails.add(email)
        if (telefone) telefones.add(telefone)
        novos.push({
          ...lead,
          user_id: user.id,
          status: lead.status || "new",
        })
      }

      if (!novos.length) throw new Error("Todos os leads deste arquivo já existem")

      // Lotes de 200 para não estourar o limite de payload em arquivos grandes
      const TAMANHO_LOTE = 200
      for (let i = 0; i < novos.length; i += TAMANHO_LOTE) {
        const lote = novos.slice(i, i + TAMANHO_LOTE)
        const { error } = await supabase.from("leads").insert(lote as any)
        if (error) throw error
      }
      return novos.length
    },
    onSuccess: (quantidade: number) => {
      toast({
        title: "Sucesso!",
        description: `${quantidade} lead(s) importado(s). Duplicatas foram ignoradas.`,
      })
      queryClient.invalidateQueries({ queryKey: ["leads"] })
    },
    onError: (error: any) => {
      toast({
        title: "Erro",
        description: error.message || "Erro ao importar leads",
        variant: "destructive",
      })
    },
  })

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        try {
          const parsedData = results.data as any[]
          
          const headers = Object.keys(parsedData[0] || {})
          const ehProspect = headers.includes("empresa") && headers.includes("email_publico")

          if (!ehProspect) {
            // Validate headers
            const requiredHeaders = ["name", "email", "phone", "company", "role", "source"]
            const missingHeaders = requiredHeaders.filter(
              (h) => !headers.includes(h)
            )

            if (missingHeaders.length > 0) {
              toast({
                title: "Erro",
                description: `Cabeçalhos faltando: ${missingHeaders.join(", ")}`,
                variant: "destructive",
              })
              return
            }
          }

          // Validate each row
          const validLeads = []
          let ignorados = 0
          for (const row of parsedData) {
            try {
              const dados = ehProspect
                ? mapearProspectSul(row)
                : {
                    name: row.name,
                    email: row.email,
                    phone: row.phone,
                    company: row.company,
                    role: row.role,
                    source: row.source,
                    status: row.status || "new",
                  }
              leadSchema.parse(dados)
              validLeads.push(dados)
            } catch (error) {
              ignorados++
              console.error("Linha ignorada:", row, error)
            }
          }

          if (validLeads.length === 0) {
            toast({
              title: "Erro",
              description: "Nenhum lead válido encontrado no arquivo",
              variant: "destructive",
            })
            return
          }

          if (ignorados > 0) {
            toast({
              title: "Atenção",
              description: `${ignorados} linha(s) ignorada(s) por dados inválidos.`,
            })
          }

          importMutation.mutate(validLeads)
        } catch (error: any) {
          toast({
            title: "Erro",
            description: error.message || "Erro ao processar arquivo",
            variant: "destructive",
          })
        }
      },
      error: (error) => {
        toast({
          title: "Erro",
          description: `Erro ao ler arquivo: ${error.message}`,
          variant: "destructive",
        })
      },
    })

    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
  }

  const handleExport = async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")

      const { data: leads, error } = await (supabase
        .from("leads") as any)
        .select("*")

      if (error) throw error

      if (!leads || leads.length === 0) {
        toast({
          title: "Aviso",
          description: "Nenhum lead para exportar",
        })
        return
      }

      const XLSX = await import("xlsx")

      // Prepare data for Excel
      const worksheet = XLSX.utils.json_to_sheet(leads)
      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, worksheet, "Leads")

      // Generate filename with timestamp
      const filename = `leads_${new Date().toISOString().split("T")[0]}.xlsx`

      // Download
      XLSX.writeFile(workbook, filename)

      toast({
        title: "Sucesso!",
        description: "Leads exportados com sucesso.",
      })
    } catch (error: any) {
      toast({
        title: "Erro",
        description: error.message || "Erro ao exportar leads",
        variant: "destructive",
      })
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv"
        onChange={handleFileUpload}
        className="hidden"
        id="csv-upload"
      />
      <Button
        variant="outline"
        onClick={() => fileInputRef.current?.click()}
        disabled={importMutation.isPending}
      >
        <Upload className="h-4 w-4 sm:mr-2" />
        <span className="hidden sm:inline">Importar CSV</span>
      </Button>
      <Button variant="outline" onClick={handleExport}>
        <Download className="h-4 w-4 sm:mr-2" />
        <span className="hidden sm:inline">Exportar Excel</span>
      </Button>
    </div>
  )
}

