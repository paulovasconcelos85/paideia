'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, CheckCircle2, Circle, CreditCard, MoreHorizontal, Plus, Search, Trash2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  CATEGORIAS_DESPESA, formatBRL, formatDiaMes, hojeISO, nomeMes, parseBRL, somarMeses, vencimentoFatura,
  type Despesa, type Lancamento,
} from '@/lib/financas'
import type { Conta } from '@/lib/contas'

interface Props {
  familiaId: string
  userId: string
  conta: Conta // tipo 'fatura'
  onTrocar: (l: Lancamento) => void // linha criada ou alterada
  onRemover: (ids: string[]) => void
  onCadastro: (id: string, campos: Partial<Despesa>) => void // nome/categoria da parcela ou fixo, na hora
  onCadastroAlterado: () => void // e depois recarrega do servidor
  onDetalhes: (l: Lancamento) => void // parcelas, "todo mês", essencial: a janela completa
  onFixo: (d: Despesa) => void
  onAlternarPago: () => void
  onClose: () => void
}

type Campo = 'data' | 'descricao' | 'valor'

const texto = (v: number) => v.toFixed(2).replace('.', ',')
const celula = 'w-full rounded-md border border-transparent bg-transparent px-2 py-1.5 text-sm hover:border-border focus:border-primary focus:bg-background focus:outline-none'

/** Campo que se edita no lugar e salva ao sair (ou Enter). Esc desfaz. */
function Editavel({ valor, onSalvar, className = '', ...resto }: {
  valor: string
  onSalvar: (v: string) => void
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [v, setV] = useState(valor)
  useEffect(() => { setV(valor) }, [valor])
  const salvar = () => { if (v !== valor) onSalvar(v) }
  return (
    <input
      {...resto}
      value={v}
      onChange={e => setV(e.target.value)}
      onBlur={salvar}
      onKeyDown={e => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') { setV(valor); e.stopPropagation() }
      }}
      className={`${celula} ${className}`}
    />
  )
}

/** A fatura em tela cheia, como uma planilha: editar no lugar, ordenar, buscar, mover e apagar várias de uma vez. */
export default function FaturaEditor({
  familiaId, userId, conta, onTrocar, onRemover, onCadastro, onCadastroAlterado, onDetalhes, onFixo, onAlternarPago, onClose,
}: Props) {
  const supabase = createClient()
  const cartao = conta.cartao!
  const competencia = conta.competenciaFatura!
  const linhas = conta.linhas ?? []

  const [ordem, setOrdem] = useState<{ campo: Campo; asc: boolean }>({ campo: 'data', asc: true })
  const [busca, setBusca] = useState('')
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [nova, setNova] = useState({ descricao: '', valor: '', data: hojeISO(), categoria: 'outros' })
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = '' }
  }, [onClose])

  // Quem saiu da fatura (movida ou apagada) sai também da seleção
  useEffect(() => {
    const ids = new Set(linhas.map(l => l.id))
    setMarcadas(prev => (Array.from(prev).every(id => ids.has(id)) ? prev : new Set(Array.from(prev).filter(id => ids.has(id)))))
  }, [linhas])

  const visiveis = useMemo(() => {
    const b = busca.trim().toLowerCase()
    const lista = b
      ? linhas.filter(l => l.descricao.toLowerCase().includes(b) || (CATEGORIAS_DESPESA[l.categoria]?.label ?? '').toLowerCase().includes(b))
      : linhas
    const s = ordem.asc ? 1 : -1
    return [...lista].sort((a, b) =>
      ordem.campo === 'valor' ? (Number(a.valor) - Number(b.valor)) * s
      : ordem.campo === 'descricao' ? a.descricao.localeCompare(b.descricao, 'pt-BR') * s
      : a.data.localeCompare(b.data) * s || a.descricao.localeCompare(b.descricao, 'pt-BR'))
  }, [linhas, busca, ordem])

  const selecionadas = linhas.filter(l => marcadas.has(l.id))
  const somaSelecao = selecionadas.reduce((a, l) => a + Number(l.valor), 0)
  const todasMarcadas = visiveis.length > 0 && visiveis.every(l => marcadas.has(l.id))
  const vence = conta.vencimento ? formatDiaMes(conta.vencimento) : null
  const vizinhas = [-1, 1].map(d => {
    const c = somarMeses(competencia, d)
    const v = vencimentoFatura(cartao, c)
    return { competencia: c, rotulo: v ? `Fatura que vence ${formatDiaMes(v)}` : `Fatura de ${nomeMes(c).toLowerCase()}` }
  })

  function marcar(id: string) {
    setMarcadas(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  function ordenarPor(campo: Campo) {
    setOrdem(o => (o.campo === campo ? { campo, asc: !o.asc } : { campo, asc: campo !== 'valor' }))
  }

  async function salvar(l: Lancamento, campos: Partial<Lancamento>) {
    setErro(null)
    // Parcela ou fixo: nome e categoria vêm do cadastro, então a mudança vale lá também
    const cadastro = l.despesa_id && (campos.descricao || campos.categoria)
      ? { ...(campos.descricao ? { descricao: campos.descricao } : {}), ...(campos.categoria ? { categoria: campos.categoria } : {}) }
      : null
    onTrocar({ ...l, ...campos }) // na hora
    if (cadastro) onCadastro(l.despesa_id!, cadastro)
    const { error } = await supabase.from('fin_lancamentos').update(campos).eq('id', l.id)
    if (error) {
      onTrocar(l)
      if (cadastro) onCadastroAlterado()
      return setErro(`Não foi possível salvar. (${error.message})`)
    }
    if (cadastro) {
      const { error: e2 } = await supabase.from('fin_despesas')
        .update({ ...cadastro, updated_at: new Date().toISOString() }).eq('id', l.despesa_id!)
      if (e2) setErro(`A compra mudou, mas a conta que se repete não. (${e2.message})`)
      onCadastroAlterado()
    }
  }

  async function excluir(ids: string[]) {
    if (ids.length === 0) return
    if (!confirm(ids.length === 1 ? 'Excluir esta compra?' : `Excluir ${ids.length} compras?`)) return
    const { error } = await supabase.from('fin_lancamentos').delete().in('id', ids)
    if (error) return setErro('Não foi possível excluir. Tente de novo.')
    onRemover(ids)
  }

  async function mover(destino: string) {
    const ids = selecionadas.map(l => l.id)
    const { error } = await supabase.from('fin_lancamentos').update({ competencia: destino }).in('id', ids)
    if (error) return setErro('Não foi possível mover. Tente de novo.')
    selecionadas.forEach(l => onTrocar({ ...l, competencia: destino }))
  }

  async function categorizar(categoria: string) {
    const lista = selecionadas
    lista.forEach(l => onTrocar({ ...l, categoria }))
    const { error } = await supabase.from('fin_lancamentos').update({ categoria }).in('id', lista.map(l => l.id))
    if (error) { lista.forEach(onTrocar); return setErro('Não foi possível salvar. Tente de novo.') }
    const ligadas = Array.from(new Set(lista.map(l => l.despesa_id).filter(Boolean))) as string[]
    if (ligadas.length > 0) {
      ligadas.forEach(id => onCadastro(id, { categoria }))
      const { error: e2 } = await supabase.from('fin_despesas').update({ categoria, updated_at: new Date().toISOString() }).in('id', ligadas)
      if (e2) setErro(`As compras mudaram, mas as contas que se repetem não. (${e2.message})`)
      onCadastroAlterado()
    }
  }

  async function adicionar() {
    const valor = parseBRL(nova.valor)
    if (!valor) return setErro('Informe o valor da compra.')
    setErro(null)
    const { data, error } = await supabase.from('fin_lancamentos').insert({
      familia_id: familiaId, user_id: userId, data: nova.data || hojeISO(), competencia,
      descricao: nova.descricao.trim() || CATEGORIAS_DESPESA[nova.categoria].label, valor, categoria: nova.categoria,
      cartao_id: cartao.id, origem: 'manual', pago: true, vencimento: null,
    }).select().single()
    if (error || !data) return setErro('Não foi possível adicionar. Tente de novo.')
    onTrocar(data as Lancamento)
    setNova(p => ({ ...p, descricao: '', valor: '' }))
  }

  const Seta = ({ campo }: { campo: Campo }) =>
    ordem.campo === campo ? (ordem.asc ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : null
  const titulo = (campo: Campo, rotulo: string, extra = '') => (
    <button type="button" onClick={() => ordenarPor(campo)} className={`flex items-center gap-1 px-2 font-medium hover:text-foreground ${ordem.campo === campo ? 'text-foreground' : ''} ${extra}`}>
      {rotulo} <Seta campo={campo} />
    </button>
  )
  const categorias = Object.entries(CATEGORIAS_DESPESA)
  // Celular: duas linhas por compra; computador: uma linha, como planilha
  const grade = 'grid grid-cols-[2rem_1fr_7rem_2rem] items-center gap-x-1 sm:grid-cols-[2rem_8.5rem_1fr_11rem_8rem_4.5rem]'

  return (
    <div className="fixed inset-0 z-[55] flex bg-black/50 sm:p-4 lg:p-8" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden bg-background shadow-2xl sm:rounded-xl sm:border sm:border-border">
        {/* Cabeçalho: o cartão, quanto é e se já foi paga */}
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:pt-3">
          <CreditCard className="h-5 w-5 flex-shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold">Fatura {cartao.nome}</h2>
            <p className="text-xs text-muted-foreground">
              {vence ? `vence ${vence}` : nomeMes(competencia)} · {linhas.length} {linhas.length === 1 ? 'compra' : 'compras'}
            </p>
          </div>
          <div className="text-right">
            <p className={`text-xl font-semibold tabular-nums ${conta.pago ? 'text-green-700' : 'text-red-600'}`}>{formatBRL(conta.valor)}</p>
          </div>
          <button
            type="button"
            onClick={onAlternarPago}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${conta.pago ? 'border-green-300 bg-green-50 text-green-800' : 'border-border hover:bg-secondary'}`}
          >
            {conta.pago ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />} {conta.pago ? 'Paga' : 'Marcar paga'}
          </button>
          <button type="button" onClick={onClose} className="-mr-2 p-2 text-muted-foreground hover:text-foreground" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Busca ou, com compras marcadas, o que fazer com elas */}
        <div className="flex min-h-[3.25rem] flex-wrap items-center gap-2 border-b border-border bg-secondary/30 px-4 py-2">
          {selecionadas.length === 0 ? (
            <label className="flex flex-1 items-center gap-2">
              <Search className="h-4 w-4 text-muted-foreground" />
              <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nome ou categoria" className="w-full bg-transparent py-1 text-sm focus:outline-none" />
            </label>
          ) : (
            <>
              <span className="text-sm font-medium">
                {selecionadas.length} {selecionadas.length === 1 ? 'marcada' : 'marcadas'} · <span className="tabular-nums">{formatBRL(somaSelecao)}</span>
              </span>
              <div className="ml-auto flex flex-wrap gap-2">
                <select value="" onChange={e => e.target.value && categorizar(e.target.value)} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm">
                  <option value="">Categoria…</option>
                  {categorias.map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
                </select>
                <select value="" onChange={e => e.target.value && mover(e.target.value)} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm">
                  <option value="">Mover para…</option>
                  {vizinhas.map(v => <option key={v.competencia} value={v.competencia}>{v.rotulo}</option>)}
                </select>
                <button type="button" onClick={() => excluir(selecionadas.map(l => l.id))} className="flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-sm text-red-600 hover:bg-red-50">
                  <Trash2 className="h-4 w-4" /> Excluir
                </button>
                <button type="button" onClick={() => setMarcadas(new Set())} className="px-2 text-sm text-muted-foreground hover:text-foreground">Desmarcar</button>
              </div>
            </>
          )}
        </div>

        {erro && <p className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{erro}</p>}

        {/* Títulos das colunas: tocar ordena */}
        <div className={`${grade} border-b border-border px-2 py-1.5 text-xs text-muted-foreground sm:px-4`}>
          <button
            type="button"
            onClick={() => setMarcadas(todasMarcadas ? new Set() : new Set(visiveis.map(l => l.id)))}
            aria-label={todasMarcadas ? 'Desmarcar todas' : 'Marcar todas'}
            className="flex justify-center"
          >
            <input type="checkbox" readOnly checked={todasMarcadas} className="pointer-events-none h-4 w-4" />
          </button>
          <span className="hidden sm:block">{titulo('data', 'Data')}</span>
          <span className="flex gap-2">
            {titulo('descricao', 'Descrição')}
            <span className="sm:hidden">{titulo('data', 'Data')}</span>
          </span>
          <span className="hidden px-2 sm:block">Categoria</span>
          {titulo('valor', 'Valor', 'justify-end')}
          <span />
        </div>

        {/* As compras */}
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {visiveis.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">{busca ? 'Nada encontrado.' : 'Nenhuma compra nesta fatura ainda.'}</p>
          ) : (
            <ul className="divide-y divide-border">
              {visiveis.map(l => (
                <li key={l.id} className={`${grade} px-2 py-1 sm:px-4 ${marcadas.has(l.id) ? 'bg-primary/5' : ''}`}>
                  <div className="row-span-2 flex justify-center sm:row-span-1">
                    <input type="checkbox" checked={marcadas.has(l.id)} onChange={() => marcar(l.id)} className="h-4 w-4" aria-label={`Marcar ${l.descricao}`} />
                  </div>
                  <div className="order-3 col-start-2 flex items-center gap-1 sm:order-none sm:col-start-auto">
                    <Editavel type="date" valor={l.data} onSalvar={v => v && salvar(l, { data: v })} className="w-[8.5rem] text-xs text-muted-foreground sm:text-sm sm:text-foreground" />
                    <select
                      value={l.categoria}
                      onChange={e => salvar(l, { categoria: e.target.value })}
                      className={`${celula} w-auto text-xs text-muted-foreground sm:hidden`}
                    >
                      {categorias.map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
                    </select>
                  </div>
                  <div className="flex min-w-0 items-center gap-1">
                    <Editavel valor={l.descricao} onSalvar={v => v.trim() && salvar(l, { descricao: v.trim() })} className="min-w-0 flex-1" />
                    {l.parcelas_total ? (
                      <span className="flex-shrink-0 rounded bg-secondary px-1.5 text-[11px] text-muted-foreground">{l.parcela_atual}/{l.parcelas_total}</span>
                    ) : null}
                  </div>
                  <select
                    value={l.categoria}
                    onChange={e => salvar(l, { categoria: e.target.value })}
                    className={`${celula} hidden sm:block`}
                  >
                    {categorias.map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
                  </select>
                  <Editavel
                    inputMode="decimal"
                    valor={texto(Number(l.valor))}
                    onSalvar={v => { const n = parseBRL(v); if (n !== null) salvar(l, { valor: n }) }}
                    className={`text-right font-medium tabular-nums ${Number(l.valor) < 0 ? 'text-green-700' : ''}`}
                  />
                  <div className="row-span-2 flex flex-col items-center sm:row-span-1 sm:flex-row sm:justify-end">
                    <button type="button" onClick={() => onDetalhes(l)} className="p-1.5 text-muted-foreground hover:text-foreground" title="Mais opções (parcelas, todo mês)" aria-label="Mais opções">
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => excluir([l.id])} className="p-1.5 text-muted-foreground hover:text-red-600" title="Excluir" aria-label="Excluir">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* Contas que se repetem neste cartão e não estão nas compras acima */}
          {(conta.previstos ?? []).length > 0 && (
            <div className="border-t border-border">
              <p className="bg-amber-50/70 px-4 py-2 text-xs text-amber-900">
                {conta.importada
                  ? 'Se repetem neste cartão, mas não vieram na fatura importada · fora do total'
                  : 'Se repetem neste cartão e entram sozinhas · somam no total'}
              </p>
              <ul className="divide-y divide-border">
                {conta.previstos!.map(p => (
                  <li key={p.despesa.id}>
                    <button type="button" onClick={() => onFixo(p.despesa)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-secondary/50">
                      <span className="min-w-0 flex-1 truncate">{p.descricao} <span className="text-xs text-muted-foreground">· {p.parcela ?? 'todo mês'}</span></span>
                      <span className={`tabular-nums ${conta.importada ? 'text-muted-foreground line-through' : ''}`}>{formatBRL(p.valor)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Compra nova, direto na fatura */}
        <form
          onSubmit={e => { e.preventDefault(); adicionar() }}
          className="grid grid-cols-[1fr_6.5rem_auto] gap-2 border-t border-border bg-secondary/30 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:grid-cols-[8.5rem_1fr_11rem_8rem_auto] sm:pb-3"
        >
          <input type="date" value={nova.data} onChange={e => setNova(p => ({ ...p, data: e.target.value }))} className="hidden rounded-md border border-border bg-background px-2 py-1.5 text-sm sm:block" />
          <input value={nova.descricao} onChange={e => setNova(p => ({ ...p, descricao: e.target.value }))} placeholder="Nova compra" className="min-w-0 rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
          <select value={nova.categoria} onChange={e => setNova(p => ({ ...p, categoria: e.target.value }))} className="hidden rounded-md border border-border bg-background px-2 py-1.5 text-sm sm:block">
            {categorias.map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
          </select>
          <input inputMode="decimal" value={nova.valor} onChange={e => setNova(p => ({ ...p, valor: e.target.value }))} placeholder="0,00" className="rounded-md border border-border bg-background px-2 py-1.5 text-right text-sm tabular-nums" />
          <button type="submit" className="flex items-center justify-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Adicionar</span>
          </button>
        </form>
      </div>
    </div>
  )
}
