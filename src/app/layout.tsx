import type { Metadata } from "next"
import { Inter, Poppins } from "next/font/google"
import "./globals.css"
import { Toaster } from "@/components/ui/toaster"
import { Providers } from "./providers"

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" })

export const poppins = Poppins({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-poppins",
})

export const metadata: Metadata = {
  ...(process.env.NEXT_PUBLIC_APP_URL
    ? { metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL) }
    : {}),
  title: "Fluana — AI Chat & Voice CRM",
  description:
    "Atendimento com IA no WhatsApp e no telefone: CRM, agentes, agenda e conversão de campanhas em um só lugar.",
  openGraph: {
    title: "Fluana — AI Chat & Voice CRM",
    description:
      "Sua empresa responde em segundos, no WhatsApp e no telefone — mesmo fora do horário comercial.",
    type: "website",
    locale: "pt_BR",
  },
  twitter: {
    card: "summary_large_image",
    title: "Fluana — AI Chat & Voice CRM",
    description:
      "Atendimento com IA no WhatsApp e no telefone, com humano no comando.",
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="pt-BR">
      <body className={`${inter.variable} ${poppins.variable} ${inter.className}`}>
        <Providers>
          {children}
          <Toaster />
        </Providers>
      </body>
    </html>
  )
}

