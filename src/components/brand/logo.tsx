import Image from "next/image"
import Link from "next/link"
import { cn } from "@/lib/utils"

interface LogoProps {
  className?: string
  compact?: boolean
  href?: string | null
  /** Fundo escuro: usa a versão branca da marca. */
  light?: boolean
  /** Inclui a tagline "AI CHAT & VOICE CRM" (embaixo do wordmark). */
  withTagline?: boolean
}

/**
 * Marca oficial Fluana (kit em public/brand, guia em docs/marca-fluana.md).
 * Nunca escrever "Fluana" com F maiúsculo na logo — os arquivos já estão em
 * caixa baixa, com a onda violeta → rosa → coral sobre os dois "a".
 */
export function Logo({
  className,
  compact = false,
  href = null,
  light = false,
  withTagline = false,
}: LogoProps) {
  const conteudo = compact ? (
    <Image
      src="/brand/fluana-icone.png"
      alt="Fluana"
      width={256}
      height={256}
      className={cn("h-10 w-10 shrink-0 self-start rounded-[22%]", className)}
      priority
    />
  ) : light ? (
    <Image
      src={
        withTagline
          ? "/brand/fluana-logo-branca-tagline.png"
          : "/brand/fluana-logo-branca.png"
      }
      alt="Fluana — AI Chat & Voice CRM"
      width={withTagline ? 548 : 529}
      height={withTagline ? 253 : 147}
      className={cn(
        withTagline ? "h-12 w-auto shrink-0 self-start" : "h-9 w-auto shrink-0 self-start",
        className
      )}
      priority
    />
  ) : (
    <Image
      src={
        withTagline ? "/brand/fluana-logo-tagline.png" : "/brand/fluana-logo.png"
      }
      alt="Fluana — AI Chat & Voice CRM"
      width={withTagline ? 548 : 529}
      height={withTagline ? 253 : 147}
      className={cn(
        withTagline ? "h-12 w-auto shrink-0 self-start" : "h-9 w-auto shrink-0 self-start",
        className
      )}
      priority
    />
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
