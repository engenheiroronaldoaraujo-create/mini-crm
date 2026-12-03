"use client"

import { UserProfile } from "./user-profile"
import { MobileNav } from "./mobile-nav"

export function Topbar() {
  return (
    <header className="h-16 shrink-0 bg-white border-b border-slate-200 flex items-center gap-1 px-3 sm:gap-2 sm:px-6">
      <MobileNav />
      <h2 className="min-w-0 flex-1 truncate text-base sm:text-lg font-semibold text-slate-900">Leads</h2>
      <UserProfile />
    </header>
  )
}

