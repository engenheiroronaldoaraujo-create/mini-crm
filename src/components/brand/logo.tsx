import Link from "next/link"
import { cn } from "@/lib/utils"

interface LogoProps {
  className?: string
  compact?: boolean
  href?: string | null
  /** Fundo escuro: wordmark em branco (ícone continua navy). */
  light?: boolean
}

function IconTile({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={cn("h-10 w-10 shrink-0", className)}
      role="img"
      aria-label="Fluana"
    >
      <defs>
        <linearGradient id="fluana-tile-grad" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="55%" stopColor="#EC4899" />
          <stop offset="100%" stopColor="#FB923C" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="46" height="46" rx="11" fill="#0A1B33" />
      <text
        x="24"
        y="35"
        textAnchor="middle"
        fontSize="30"
        fontWeight={800}
        fill="#FFFFFF"
        style={{ fontFamily: "Inter, system-ui, sans-serif" }}
      >
        a
      </text>
      <path
        d="M8 31 C18 18, 30 19, 40 27"
        fill="none"
        stroke="url(#fluana-tile-grad)"
        strokeWidth="4.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

function Wordmark({ light = false }: { light?: boolean }) {
  return (
    <svg
      viewBox="0 0 176 46"
      className="h-8 w-auto shrink-0"
      role="img"
      aria-label="Fluana"
    >
      <defs>
        <linearGradient id="fluana-word-grad" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="55%" stopColor="#EC4899" />
          <stop offset="100%" stopColor="#FB923C" />
        </linearGradient>
      </defs>
      <text
        x="0"
        y="35"
        fontSize="37"
        fontWeight={800}
        letterSpacing="-1.5"
        fill={light ? "#FFFFFF" : "#0A1B33"}
        style={{ fontFamily: "Inter, system-ui, sans-serif" }}
      >
        fluana
      </text>
      <path
        d="M74 31 C86 18, 98 18, 108 27"
        fill="none"
        stroke="url(#fluana-word-grad)"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M122 31 C136 18, 150 18, 162 27"
        fill="none"
        stroke="url(#fluana-word-grad)"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function Logo({
  className,
  compact = false,
  href = null,
  light = false,
}: LogoProps) {
  const conteudo = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <IconTile />
      {!compact && <Wordmark light={light} />}
    </span>
  )

  if (href) {
    return (
      <Link
        href={href}
        className="inline-flex rounded-lg focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        {conteudo}
      </Link>
    )
  }

  return conteudo
}
