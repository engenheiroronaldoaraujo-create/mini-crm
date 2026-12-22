"use client"

import { useState } from "react"
import { useEquipe, ROTULOS_PAPEL, type Papel, type PapelConvite } from "@/hooks/use-equipe"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"

export default function EquipePage() {
  const { toast } = useToast()
  const {
    workspace,
    membros,
    papel,
    podeGerenciar,
    convidar,
    alterarPapel,
    desativar,
  } = useEquipe()
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<PapelConvite>("vendedor")
  const [link, setLink] = useState("")

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">GESTÃO</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Equipe</h1>
        <p className="mt-1 text-sm text-slate-600">
          {workspace?.nome ?? "Carregando..."} · seu papel:{" "}
          {papel ? ROTULOS_PAPEL[papel] : "—"}
        </p>
      </div>

      {podeGerenciar && (
        <Card>
          <CardHeader>
            <CardTitle>Convidar colaborador</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={email}
                onChange={(evento) => setEmail(evento.target.value)}
                placeholder="email@empresa.com (opcional)"
                className="flex-1"
              />
              <Select value={role} onValueChange={(valor) => setRole(valor as PapelConvite)}>
                <SelectTrigger className="sm:w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Administrador</SelectItem>
                  <SelectItem value="vendedor">Vendedor</SelectItem>
                  <SelectItem value="visualizador">Visualizador</SelectItem>
                </SelectContent>
              </Select>
              <Button
                onClick={() =>
                  convidar.mutate(
                    { email, role },
                    {
                      onSuccess: (url) => {
                        setLink(url)
                        setEmail("")
                        toast({ title: "Convite criado." })
                      },
                      onError: (erro: any) =>
                        toast({
                          title: "Erro ao convidar",
                          description: erro.message,
                          variant: "destructive",
                        }),
                    }
                  )
                }
                disabled={convidar.isPending}
              >
                Gerar convite
              </Button>
            </div>

            {link && (
              <div className="rounded-md border border-primary/30 bg-primary/5 p-3">
                <p className="text-xs font-medium text-slate-600">
                  Link de convite (quem souber o link entra):
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <code className="min-w-0 flex-1 break-all text-xs">{link}</code>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(link)
                      toast({ title: "Link copiado." })
                    }}
                  >
                    Copiar
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Membros ({membros.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {membros.map((membro) => (
              <div
                key={`${membro.workspace_id}-${membro.user_id}`}
                className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {membro.email || "Sem e-mail"}
                  </p>
                  <p className="text-xs text-slate-500">
                    {membro.active ? "Ativo" : "Desativado"}
                  </p>
                </div>
                {podeGerenciar && membro.role !== "owner" && membro.active && (
                  <>
                    <Select
                      value={membro.role}
                      onValueChange={(valor) =>
                        alterarPapel.mutate({
                          userId: membro.user_id,
                          role: valor as Papel,
                        })
                      }
                    >
                      <SelectTrigger className="w-[170px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="admin">Administrador</SelectItem>
                        <SelectItem value="vendedor">Vendedor</SelectItem>
                        <SelectItem value="visualizador">Visualizador</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => desativar.mutate(membro.user_id)}
                    >
                      Desativar
                    </Button>
                  </>
                )}
                {!podeGerenciar && (
                  <span className="text-xs text-slate-500">
                    {ROTULOS_PAPEL[membro.role]}
                  </span>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
