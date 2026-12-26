import { cn } from "@/lib/utils"

/** Indicador de estado semântico: dot + texto, sem pills coloridas. */
export function StatusDot({
  tone = "neutral",
  className,
}: {
  tone?: "neutral" | "success" | "ia" | "warning" | "destructive"
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block h-1.5 w-1.5 shrink-0 rounded-full",
        tone === "success" && "bg-success",
        tone === "ia" && "bg-ia",
        tone === "warning" && "bg-warning",
        tone === "destructive" && "bg-destructive",
        tone === "neutral" && "bg-muted-foreground/40",
        className
      )}
    />
  )
}

export function StatusLabel({
  tone = "neutral",
  children,
  className,
}: {
  tone?: "neutral" | "success" | "ia" | "warning" | "destructive"
  children: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[11px] font-medium",
        tone === "success" && "text-success",
        tone === "ia" && "text-ia",
        tone === "warning" && "text-warning",
        tone === "destructive" && "text-destructive",
        tone === "neutral" && "text-muted-foreground",
        className
      )}
    >
      <StatusDot tone={tone} />
      {children}
    </span>
  )
}
