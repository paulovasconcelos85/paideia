'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { href: '/financas/mes', label: 'Mês' },
  { href: '/financas/ano', label: 'Ano' },
  { href: '/financas/patrimonio', label: 'Patrimônio' },
  { href: '/financas/planos', label: 'Planos' },
]

// Telas de cadastro: ficam dentro de Ajustes, com caminho de volta em vez das abas
const DE_AJUSTES = ['/financas/gastos', '/financas/rendas', '/financas/conselheiro']

export default function FinancasTabs() {
  const pathname = usePathname()

  if (pathname.startsWith('/financas/familia')) return null

  if (DE_AJUSTES.some(p => pathname.startsWith(p))) {
    return (
      <Link href="/financas/ajustes" className="inline-block text-sm text-muted-foreground hover:text-foreground">
        ← Ajustes
      </Link>
    )
  }

  return (
    <div className="-mx-4 flex gap-1 overflow-x-auto border-b border-border px-4 sm:mx-0 sm:px-0">
      {TABS.map(({ href, label }) => {
        const active = pathname.startsWith(href)
        return (
          <Link
            key={href}
            href={href}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors ${
              active
                ? 'border-primary font-medium text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {label}
          </Link>
        )
      })}
    </div>
  )
}
