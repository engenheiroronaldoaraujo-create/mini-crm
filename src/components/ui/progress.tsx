import { cn } from "@/lib/utils"

/** Barra de progresso sólida e discreta, sem gradientes decorativos. */
export function Progress({
  value,
  className,
  tone = "primary",
}: {
  value: number
  className?: string
  tone?: "primary" | "ia"
}) {
  const pct = Math.max(0, Math.min(100, value))
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-secondary", className)}
    >
      <div
        className={cn(
          "h-full rounded-full transition-all duration-300",
          tone === "ia" ? "bg-ia" : "bg-primary"
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}
