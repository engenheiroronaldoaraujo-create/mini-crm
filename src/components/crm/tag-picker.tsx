"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tags, X, Plus, Pencil } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import {
  useTags,
  CORES_ETIQUETA,
  type Tag,
} from "@/hooks/use-tags"
import { estiloTag } from "@/lib/tag-color"

interface TagPickerProps {
  value: string[]
  onChange: (ids: string[]) => void
  readOnly?: boolean
}

export function TagPicker({ value, onChange, readOnly = false }: TagPickerProps) {
  const { toast } = useToast()
  const { tags, criar, renomear, excluir } = useTags()
  const [aberto, setAberto] = useState(false)
  const [novoNome, setNovoNome] = useState("")
  const [novaCor, setNovaCor] = useState(CORES_ETIQUETA[0])
  const [renomeandoId, setRenomeandoId] = useState<string | null>(null)
  const [nomeEditado, setNomeEditado] = useState("")

  const selecionadas = tags.filter((tag) => value.includes(tag.id))

  function alternar(id: string) {
    onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id])
  }

  function criarTag() {
    if (!novoNome.trim()) return
    criar.mutate(
      { nome: novoNome, cor: novaCor },
      {
        onSuccess: (tag) => {
          onChange([...value, tag.id])
          setNovoNome("")
          toast({ title: `Etiqueta "${tag.nome}" criada.` })
        },
        onError: (error: any) => {
          toast({
            title: "Erro ao criar etiqueta",
            description: error.message || "Tente novamente.",
            variant: "destructive",
          })
        },
      }
    )
  }

  return (
    <div className="space-y-2">
      {selecionadas.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selecionadas.map((tag) => (
            readOnly ? (
              <span
                key={tag.id}
                className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                style={estiloTag(tag.cor)}
              >
                {tag.nome}
              </span>
            ) : (
              <button
                key={tag.id}
                type="button"
                onClick={() => alternar(tag.id)}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                style={estiloTag(tag.cor)}
                title="Remover etiqueta"
              >
                {tag.nome}
                <X className="h-3 w-3" />
              </button>
            )
          ))}
        </div>
      )}

      {!readOnly && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setAberto((valor) => !valor)}
        >
          <Tags className="mr-1 h-4 w-4" />
          {aberto ? "Fechar etiquetas" : "Etiquetas"}
        </Button>
      )}

      {!readOnly && aberto && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div>
            <p className="mb-2 text-xs font-medium text-slate-500">Disponíveis</p>
            {tags.length === 0 && (
              <p className="text-xs text-slate-500">Nenhuma etiqueta criada ainda.</p>
            )}
            <div className="flex flex-wrap gap-2">
              {tags.map((tag: Tag) => (
                <div key={tag.id} className="flex items-center gap-1">
                  {renomeandoId === tag.id ? (
                    <Input
                      autoFocus
                      value={nomeEditado}
                      onChange={(event) => setNomeEditado(event.target.value)}
                      onBlur={() => {
                        if (nomeEditado.trim() && nomeEditado.trim() !== tag.nome) {
                          renomear.mutate({ id: tag.id, nome: nomeEditado })
                        }
                        setRenomeandoId(null)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          if (nomeEditado.trim() && nomeEditado.trim() !== tag.nome) {
                            renomear.mutate({ id: tag.id, nome: nomeEditado })
                          }
                          setRenomeandoId(null)
                        }
                      }}
                      className="h-7 w-32 text-xs"
                    />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => alternar(tag.id)}
                        className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                        style={{
                          ...estiloTag(tag.cor),
                          opacity: value.includes(tag.id) ? 1 : 0.55,
                        }}
                      >
                        {tag.nome}
                      </button>
                      <button
                        type="button"
                        className="rounded p-1 text-slate-400 hover:text-slate-700"
                        title="Renomear"
                        onClick={() => {
                          setRenomeandoId(tag.id)
                          setNomeEditado(tag.nome)
                        }}
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        className="rounded p-1 text-slate-400 hover:text-destructive"
                        title="Excluir etiqueta"
                        onClick={() => {
                          excluir.mutate(tag.id)
                          onChange(value.filter((id) => id !== tag.id))
                        }}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
            <Input
              value={novoNome}
              onChange={(event) => setNovoNome(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  criarTag()
                }
              }}
              placeholder="Nova etiqueta"
              className="h-8 min-w-[140px] flex-1 bg-white"
            />
            <select
              value={novaCor}
              onChange={(event) => setNovaCor(event.target.value)}
              className="h-8 w-10 rounded-md border border-input bg-white p-1"
              aria-label="Cor da etiqueta"
            >
              {CORES_ETIQUETA.map((cor) => (
                <option key={cor} value={cor} style={{ color: cor }}>
                  {cor}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              onClick={criarTag}
              disabled={criar.isPending || !novoNome.trim()}
            >
              <Plus className="mr-1 h-3 w-3" />
              Criar
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
