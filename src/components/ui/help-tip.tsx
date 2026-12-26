import { HelpCircle } from "lucide-react"

/** Dica contextual leve, sem dependência de tooltip e acessível por teclado. */
export function HelpTip({ texto }: { texto: string }) {
  return (
    <span
      tabIndex={0}
      role="note"
      aria-label={texto}
      title={texto}
      className="inline-flex cursor-help align-middle text-slate-400 hover:text-primary focus:text-primary focus:outline-none"
    >
      <HelpCircle className="h-3.5 w-3.5" />
    </span>
  )
}
