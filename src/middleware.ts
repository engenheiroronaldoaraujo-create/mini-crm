import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

export async function middleware(request: NextRequest) {
  // Se as variáveis não estão configuradas, permitir acesso apenas à página de configuração
  if (
    !supabaseUrl ||
    supabaseUrl === 'your_supabase_project_url' ||
    !supabaseAnonKey ||
    supabaseAnonKey === 'your_supabase_anon_key'
  ) {
    if (request.nextUrl.pathname === '/setup') {
      return NextResponse.next()
    }
    return NextResponse.redirect(new URL('/setup', request.url))
  }

  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    supabaseUrl!,
    supabaseAnonKey!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set({ name, value, ...options })
          })
          supabaseResponse = NextResponse.next({
            request: {
              headers: request.headers,
            },
          })
          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set({ name, value, ...options })
          })
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const ehConvite = request.nextUrl.pathname.startsWith("/convite")
  const ehLanding =
    request.nextUrl.pathname === "/" ||
    request.nextUrl.pathname.startsWith("/api/landing/") ||
    request.nextUrl.pathname === "/privacidade" ||
    request.nextUrl.pathname === "/termos"
  // O webhook da Evolution não tem sessão: autentica pelo segredo compartilhado na rota.
  const ehWebhook = request.nextUrl.pathname.startsWith("/api/whatsapp/webhook")
  // O cron de retenção não tem sessão: autentica pelo CRON_SECRET na rota (fechado sem ele).
  const ehCron = request.nextUrl.pathname === "/api/cron/audio-retention"
  // O webhook do Asaas não tem sessão: autentica pelo token na rota.
  const ehAsaasWebhook = request.nextUrl.pathname === "/api/billing/asaas/webhook"
  // Eventos do agente (serviço de voz) autenticam por VOICE_API_TOKEN na rota.
  const ehAgenteEventos = request.nextUrl.pathname === "/api/agent/events"

  if (!user && !ehLanding && !request.nextUrl.pathname.startsWith("/auth") && !ehConvite && !ehWebhook && !ehCron && !ehAsaasWebhook && !ehAgenteEventos) {
    return NextResponse.redirect(new URL("/auth/login", request.url))
  }

  if (user && request.nextUrl.pathname.startsWith('/auth')) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|setup|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}

