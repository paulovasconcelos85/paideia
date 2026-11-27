'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { CATEGORIAS_DESPESA, formatBRL, parseBRL, type Despesa } from '@/lib/financas'
import Sheet from '../_components/sheet'

interface Props {
  despesa: Despesa
  parcela: string | null // "3/10" no mês aberto
  onSaved: () => void
  onClose: () => void
}

/** Fixo ou parcela do cartão que entra sozinho na fatura: muda nome e valor daqui em diante, ou para de repetir. */
export default function FixoSheet({ despesa: d, parcela, onSaved, onClose }: Props) {
  const supabase = createClient()
  const [descricao, setDescricao] = useState(d.descricao)
  const [valor, setValor] = useState(Number(d.valor).toFixed(2).replace('.', ','))
  const [categoria, setCategoria] = useState(d.categoria)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function salvar() {
    const v = parseBRL(valor)
    if (!v) return setErro('Informe o valor.')
    setSaving(true)
    const { error } = await supabase.from('fin_despesas').update({
      descricao: descricao.trim() || d.descricao, valor: v, categoria, updated_at: new Date().toISOString(),
    }).eq('id', d.id)
    setSaving(false)
    if (error) return setErro(`Não foi possível salvar. (${error.code}: ${error.message})`)
    onSaved()
  }

  async function parar() {
    const pergunta = d.frequencia === 'parcelada'
      ? `"${d.descricao}" já terminou? Ela sai deste mês e dos próximos.`
      : `Parar de repetir "${d.descricao}"? Ela sai deste mês e dos próximos.`
    if (!confirm(pergunta)) return
    const { error } = await supabase.from('fin_despesas').update({ ativo: false, updated_at: new Date().toISOString() }).eq('id', d.id)
    if (error) return setErro(`Não foi possível salvar. (${error.code}: ${error.message})`)
    onSaved()
  }

  const inputClass = 'w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring'

  return (
    <Sheet titulo={d.descricao} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-xs text-muted-foreground">
          {d.frequencia === 'parcelada' ? `Parcelada${parcela ? `, parcela ${parcela}` : ''}` : `Todo mês, ${formatBRL(Number(d.valor))}`}.
          {' '}Entra sozinha na fatura. Quando a compra vier na fatura importada, ela toma o lugar desta linha.
        </p>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Nome</span>
          <input value={descricao} onChange={e => setDescricao(e.target.value)} className={inputClass} />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Valor (daqui em diante)</span>
            <input inputMode="decimal" value={valor} onChange={e => { setValor(e.target.value); setErro(null) }} className={inputClass} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Categoria</span>
            <select value={categoria} onChange={e => setCategoria(e.target.value)} className={inputClass}>
              {Object.entries(CATEGORIAS_DESPESA).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
            </select>
          </label>
        </div>

        {erro && <p className="text-sm text-red-600">{erro}</p>}

        <button
          type="button"
          onClick={salvar}
          disabled={saving}
          className="w-full rounded-lg bg-primary py-3 text-base font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {saving ? 'Salvando...' : 'Salvar'}
        </button>

        <button type="button" onClick={parar} className="w-full text-sm text-muted-foreground hover:text-red-600">
          {d.frequencia === 'parcelada' ? 'Já terminou' : 'Parar de repetir'}
        </button>
      </div>
    </Sheet>
  )
}
