import { OperatorChat } from "@/components/agent/operator-chat"

export const dynamic = "force-dynamic"

export default function OperadorPage({
  searchParams,
}: {
  searchParams?: { leadId?: string | string[] }
}) {
  const bruto = searchParams?.leadId
  const leadId = Array.isArray(bruto) ? bruto[0] : bruto
  return <OperatorChat leadIdInicial={leadId ?? null} />
}
