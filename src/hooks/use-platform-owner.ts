"use client"

import { useQuery } from "@tanstack/react-query"

export function usePlatformOwner() {
  return useQuery({
    queryKey: ["platform-owner"],
    queryFn: async () => {
      const resposta = await fetch("/api/platform/me", { cache: "no-store" })
      if (!resposta.ok) return false
      const dados = await resposta.json().catch(() => null)
      return Boolean(dados?.platformOwner)
    },
    staleTime: 60000,
    retry: false,
  })
}
