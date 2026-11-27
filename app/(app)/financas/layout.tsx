import Link from 'next/link'
import { BookOpen, Settings } from 'lucide-react'
import FinancasTabs from './financas-tabs'

const botao = 'flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground'

export default function FinancasLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Finanças</h1>
        <div className="flex gap-2">
          <Link href="/financas/resumo" className={botao}>
            <BookOpen className="h-3.5 w-3.5" /> Resumo
          </Link>
          <Link href="/financas/ajustes" className={botao}>
            <Settings className="h-3.5 w-3.5" /> Ajustes
          </Link>
        </div>
      </div>
      <FinancasTabs />
      {children}
    </div>
  )
}
