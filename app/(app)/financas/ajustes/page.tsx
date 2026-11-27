import Link from 'next/link'
import { ChevronRight, CreditCard, Sparkles, Users, Wallet } from 'lucide-react'

// O que se cadastra uma vez e quase não muda. O dia a dia fica na aba Mês.
const ITENS = [
  {
    href: '/financas/rendas', icone: Wallet, titulo: 'Salário e rendas',
    texto: 'Quanto entra, em que dia. O dia do salário define o mês na aba Mês.',
  },
  {
    href: '/financas/gastos', icone: CreditCard, titulo: 'Cartões e contas que se repetem',
    texto: 'Os cartões (fechamento e vencimento) e a lista de tudo que se repete ou está parcelado. Também dá para mudar direto no Mês.',
  },
  {
    href: '/financas/conselheiro', icone: Sparkles, titulo: 'Conselheiro (IA)',
    texto: 'Como a IA deve pensar e aconselhar, e o que ela precisa saber de vocês.',
  },
  {
    href: '/financas/familia', icone: Users, titulo: 'Família',
    texto: 'Quem divide as finanças com você e os lembretes.',
  },
]

export default function AjustesPage() {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {ITENS.map(({ href, icone: Icone, titulo, texto }) => (
        <li key={href}>
          <Link href={href} className="flex items-center gap-3 px-4 py-3.5 hover:bg-secondary/50">
            <Icone className="h-5 w-5 flex-shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{titulo}</span>
              <span className="block text-xs text-muted-foreground">{texto}</span>
            </span>
            <ChevronRight className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  )
}
