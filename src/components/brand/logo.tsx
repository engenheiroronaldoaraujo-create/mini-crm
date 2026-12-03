import Link from "next/link"
import { cn } from "@/lib/utils"

interface LogoProps {
  className?: string
  compact?: boolean
  href?: string | null
}

export function Logo({ className, compact = false, href = null }: LogoProps) {
  const conteudo = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg
        viewBox="0 0 44 44"
        className="h-9 w-9 shrink-0"
        role="img"
        aria-label="AtendaTop"
      >
        <rect
          x="9"
          y="8"
          width="26"
          height="32"
          rx="5"
          fill="none"
          stroke="#2563EB"
          strokeWidth="3.2"
        />
        <rect x="16" y="4.5" width="12" height="7" rx="3" fill="#2563EB" />
        <circle cx="22" cy="7.5" r="1.7" fill="#FFFFFF" />
        <path
          d="M14 25.5l6.5 6.5L33 18"
          fill="none"
          stroke="#F97316"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span className="text-[19px] font-extrabold leading-none tracking-tight">
          <span className="text-[#16233B]">Atenda</span>
          <span className="text-[#F97316]">Top</span>
        </span>
      )}
    </span>
  )

  if (href) {
    return (
      <Link href={href} className="inline-flex rounded-lg focus-visible:ring-2 focus-visible:ring-primary/40">
        {conteudo}
      </Link>
    )
  }

  return conteudo
}
