import { redirect } from 'next/navigation'

// Finanças abre direto na planilha do mês
export default function FinancasPage() {
  redirect('/financas/mes')
}
