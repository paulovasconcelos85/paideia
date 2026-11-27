'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, CreditCard, PauseCircle, Plus, Settings2, Wallet } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  CATEGORIAS_DESPESA, CATEGORIAS_SUPERFLUAS, competenciaISO, despesaMensal, fimParcelas, formatBRL, formatMesAno,
  parcelaNoMes, parcelasRestantes, parseBRL, valorRestante,
  type Cartao, type Despesa, type FrequenciaDespesa,
} from '@/lib/financas'
import CartoesModal from './cartoes-modal'
import Sheet from '../_components/sheet'
import { ULTIMO_PAGAMENTO_KEY } from '../_components/lancamento-sheet'

interface Props {
  userId: string
  familiaId: string
  despesas: Despesa[]
  cartoes: Cartao[]
}

const FORM_VAZIO = {
  cartao_id: '',
  descricao: '',
  categoria: 'contas',
  valor: '',
  frequencia: 'mensal' as FrequenciaDespesa,
  parcela_atual: '1',
  parcelas_total: '',
  dia_vencimento: '',
}

const REPETICAO: { id: FrequenciaDespesa; label: string }[] = [
  { id: 'mensal', label: 'Todo mês' },
  { id: 'parcelada', label: 'Parcelada' },
  { id: 'anual', label: 'Uma vez por ano' },
]

const inputClass = 'w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring'

// Financiamento (mais de 5 anos) fica de fora do "quanto falta": a soma das parcelas inclui os juros futuros
const longa = (d: Despesa) => (parcelasRestantes(d) ?? 0) > 60
const encerrada = (d: Despesa) => d.frequencia === 'parcelada' && parcelasRestantes(d) === 0

/** Cartões e tudo o que se repete (todo mês, parcelado, anual): uma lista por onde é pago. */
export default function GastosClient({ userId, familiaId, despesas: initialDespesas, cartoes: initialCartoes }: Props) {
  const router = useRouter()
  const supabase = createClient()
  const [, startTransition] = useTransition()
  const refresh = () => startTransition(() => router.refresh())

  const [despesas, setDespesas] = useState(initialDespesas)
  useEffect(() => { setDespesas(initialDespesas) }, [initialDespesas])
  const [cartoes, setCartoes] = useState(initialCartoes)
  const [cartoesOpen, setCartoesOpen] = useState(false)
  const [aberto, setAberto] = useState<{ id: string | null } | null>(null) // null: fechado; id null: nova
  const [form, setForm] = useState(FORM_VAZIO)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvos, setSalvos] = useState<{ ultimo: string; total: number } | null>(null)

  const correndo = despesas.filter(d => d.ativo && !encerrada(d))
  const paradas = despesas.filter(d => !d.ativo || encerrada(d))
  const porMes = correndo.reduce((a, d) => a + despesaMensal(d), 0)
  const falta = correndo.filter(d => !longa(d)).reduce((a, d) => a + valorRestante(d), 0)

  const blocos = [
    ...cartoes.map(c => ({ id: c.id, nome: c.nome, cartao: c, itens: correndo.filter(d => d.cartao_id === c.id) })),
    { id: '', nome: 'Boleto, débito ou Pix', cartao: null, itens: correndo.filter(d => !d.cartao_id || !cartoes.some(c => c.id === d.cartao_id)) },
  ].filter(b => b.cartao || b.itens.length > 0)

  function abrirNova(cartaoId?: string) {
    let padrao = cartaoId
    if (padrao === undefined) {
      try {
        const ultimo = localStorage.getItem(ULTIMO_PAGAMENTO_KEY)
        padrao = ultimo === '' || cartoes.some(c => c.id === ultimo) ? ultimo! : cartoes[0]?.id ?? ''
      } catch { padrao = cartoes[0]?.id ?? '' }
    }
    setForm({ ...FORM_VAZIO, cartao_id: padrao })
    setErro(null)
    setSalvos(null)
    setAberto({ id: null })
  }

  function abrirEdicao(d: Despesa) {
    const restantes = parcelasRestantes(d)
    const total = d.parcelas_total ?? restantes
    setForm({
      cartao_id: d.cartao_id ?? '',
      descricao: d.descricao,
      categoria: d.categoria,
      valor: Number(d.valor).toFixed(2).replace('.', ','),
      frequencia: d.frequencia,
      parcela_atual: total && restantes !== null ? String(Math.max(total - restantes + 1, 1)) : '1',
      parcelas_total: total?.toString() ?? '',
      dia_vencimento: d.dia_vencimento?.toString() ?? '',
    })
    setErro(null)
    setAberto({ id: d.id })
  }

  const editandoId = aberto?.id ?? null
  const editando = editandoId ? despesas.find(d => d.id === editandoId) ?? null : null
  const previaTotal = Number(form.parcelas_total) || 0
  const previaAtual = Number(form.parcela_atual) || 1
  const previaRestantes = Math.max(previaTotal - previaAtual + 1, 0)
  const previaValor = parseBRL(form.valor) ?? 0

  async function salvar() {
    const valor = parseBRL(form.valor)
    if (!form.descricao.trim()) return setErro('Informe o nome.')
    if (valor === null) return setErro('Informe o valor. Ex.: 1.234,56')
    const parcelada = form.frequencia === 'parcelada'
    if (parcelada && (!previaTotal || previaAtual > previaTotal)) return setErro('Confira as parcelas: ex. parcela 3 de 10.')

    setSaving(true)
    const payload = {
      user_id: userId,
      familia_id: familiaId,
      cartao_id: form.cartao_id || null,
      descricao: form.descricao.trim(),
      categoria: form.categoria,
      valor,
      frequencia: form.frequencia,
      parcelas_total: parcelada ? previaTotal : null,
      parcelas_restantes: parcelada ? previaRestantes : null,
      parcelas_ref: parcelada ? competenciaISO() : null,
      dia_vencimento: !form.cartao_id && form.dia_vencimento ? Number(form.dia_vencimento) : null,
      // Essencial segue a categoria na conta nova; na editada, fica o que já era
      ...(editando ? {} : { essencial: !CATEGORIAS_SUPERFLUAS.has(form.categoria) }),
    }
    const query = editandoId
      ? supabase.from('fin_despesas').update({ ...payload, updated_at: new Date().toISOString() }).eq('id', editandoId)
      : supabase.from('fin_despesas').insert(payload)
    const { data, error } = await query.select().single()
    setSaving(false)
    if (error || !data) return setErro(`Não foi possível salvar.${error ? ` (${error.code}: ${error.message})` : ''}`)

    try { localStorage.setItem(ULTIMO_PAGAMENTO_KEY, form.cartao_id) } catch { /* ignorado */ }
    const salvo = data as Despesa
    setDespesas(prev => (editandoId ? prev.map(d => (d.id === editandoId ? salvo : d)) : [salvo, ...prev]))

    if (editandoId) {
      // Leva a correção para o registro deste mês ligado a esta conta (nome, categoria, parcela)
      const competencia = competenciaISO()
      const n = parcelaNoMes(salvo, competencia)
      await supabase.from('fin_lancamentos').update({
        descricao: salvo.descricao,
        categoria: salvo.categoria,
        ...(salvo.frequencia === 'parcelada' && n ? { parcela_atual: n, parcelas_total: salvo.parcelas_total } : {}),
      }).eq('despesa_id', editandoId).eq('competencia', competencia)
      setAberto(null)
      refresh()
      return
    }
    // Nova: a janela fica pronta para a próxima, no mesmo cartão e categoria
    setSalvos(prev => ({ ultimo: salvo.descricao, total: (prev?.total ?? 0) + 1 }))
    setForm(p => ({ ...FORM_VAZIO, cartao_id: p.cartao_id, categoria: p.categoria }))
    setErro(null)
    refresh()
  }

  async function alternarAtivo(d: Despesa) {
    const novo = !d.ativo
    setDespesas(prev => prev.map(x => (x.id === d.id ? { ...x, ativo: novo } : x)))
    setAberto(null)
    const { error } = await supabase.from('fin_despesas').update({ ativo: novo, updated_at: new Date().toISOString() }).eq('id', d.id)
    if (error) {
      setDespesas(prev => prev.map(x => (x.id === d.id ? { ...x, ativo: !novo } : x)))
      return alert('Não foi possível salvar. Tente de novo.')
    }
    refresh()
  }

  async function excluir(d: Despesa) {
    if (!confirm(`Excluir "${d.descricao}" de vez? Os meses já registrados continuam.`)) return
    const antes = despesas
    setDespesas(prev => prev.filter(x => x.id !== d.id))
    setAberto(null)
    const { error } = await supabase.from('fin_despesas').delete().eq('id', d.id)
    if (error) { setDespesas(antes); return alert('Não foi possível excluir. Tente de novo.') }
    refresh()
  }

  function atualizarCartoes(novos: Cartao[]) {
    // Cartão excluído: as contas dele ficam sem cartão (on delete set null no banco)
    const ids = new Set(novos.map(c => c.id))
    setDespesas(prev => prev.map(d => (d.cartao_id && !ids.has(d.cartao_id) ? { ...d, cartao_id: null } : d)))
    setCartoes(novos)
    refresh()
  }

  /** "Todo mês · dia 10", "Parcela 3/10 · até mar/2027", "Uma vez por ano" */
  function comoSeRepete(d: Despesa) {
    if (d.frequencia === 'anual') return 'Uma vez por ano'
    if (d.frequencia === 'mensal') return `Todo mês${d.dia_vencimento && !d.cartao_id ? ` · dia ${d.dia_vencimento}` : ''}`
    const restantes = parcelasRestantes(d)
    if (restantes === 0) return 'Parcelas quitadas'
    const n = parcelaNoMes(d, competenciaISO())
    const fim = fimParcelas(d)
    const parcela = n && d.parcelas_total ? `Parcela ${n}/${d.parcelas_total}` : restantes ? `Faltam ${restantes}` : 'Parcelada'
    return `${parcela}${fim ? ` · até ${formatMesAno(fim).toLowerCase()}` : ''}`
  }

  const linha = (d: Despesa) => (
    <li key={d.id}>
      <button type="button" onClick={() => abrirEdicao(d)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-secondary/40">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{d.descricao}</span>
          <span className="block text-xs text-muted-foreground">{comoSeRepete(d)}</span>
        </span>
        <span className="text-sm font-medium tabular-nums">{formatBRL(Number(d.valor))}</span>
      </button>
    </li>
  )

  const chip = (ativo: boolean) =>
    `rounded-full border px-3 py-1.5 text-sm transition-colors ${ativo ? 'border-primary bg-primary/10 font-medium text-primary' : 'border-border hover:bg-secondary'}`

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">Tudo que se repete, por mês</p>
          <p className="text-2xl font-semibold tabular-nums">{formatBRL(porMes)}</p>
          {falta > 0 && <p className="text-xs text-amber-700">Parcelas: faltam {formatBRL(falta)}</p>}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setCartoesOpen(true)} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm hover:bg-secondary">
            <Settings2 className="h-4 w-4" /> Cartões
          </button>
          <button type="button" onClick={() => abrirNova()} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            <Plus className="h-4 w-4" /> Nova
          </button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Estas contas aparecem sozinhas em cada mês. Aqui fica o valor de sempre; para mudar só um mês, toque no valor na aba Mês.
      </p>

      {blocos.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-border p-8 text-center">
          <p className="text-sm text-muted-foreground">Cadastre os cartões e as contas que se repetem (aluguel, escola, assinaturas, parcelas).</p>
          <button type="button" onClick={() => setCartoesOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            <CreditCard className="h-4 w-4" /> Cadastrar cartão
          </button>
        </div>
      ) : blocos.map(b => {
        const total = b.itens.reduce((a, d) => a + despesaMensal(d), 0)
        return (
          <div key={b.id || 'fora'} className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between gap-3 border-b border-border bg-secondary/40 px-4 py-2.5">
              <span className="flex min-w-0 items-center gap-2">
                {b.cartao ? <CreditCard className="h-4 w-4 flex-shrink-0 text-primary" /> : <Wallet className="h-4 w-4 flex-shrink-0 text-muted-foreground" />}
                <span className="truncate text-sm font-medium">{b.nome}</span>
                {b.cartao?.dia_vencimento && <span className="text-xs text-muted-foreground">vence dia {b.cartao.dia_vencimento}</span>}
              </span>
              <span className="text-sm font-semibold tabular-nums">{formatBRL(total)}</span>
            </div>
            {b.itens.length > 0 && <ul className="divide-y divide-border">{b.itens.map(linha)}</ul>}
            <button
              type="button"
              onClick={() => abrirNova(b.id)}
              className="flex w-full items-center gap-2 border-t border-border px-4 py-2.5 text-sm text-primary hover:bg-secondary/50"
            >
              <Plus className="h-4 w-4" /> Nova {b.cartao ? `no ${b.nome}` : 'fora do cartão'}
            </button>
          </div>
        )
      })}

      {paradas.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border">
          <p className="flex items-center gap-1.5 border-b border-border px-4 py-2 text-xs text-muted-foreground">
            <PauseCircle className="h-3.5 w-3.5" /> Paradas ou terminadas · não aparecem nos meses
          </p>
          <ul className="divide-y divide-border opacity-60">{paradas.map(linha)}</ul>
        </div>
      )}

      {cartoesOpen && (
        <CartoesModal userId={userId} familiaId={familiaId} cartoes={cartoes} onChange={atualizarCartoes} onClose={() => setCartoesOpen(false)} />
      )}

      {aberto && (
        <Sheet titulo={editando ? editando.descricao : 'Nova conta que se repete'} onClose={() => setAberto(null)}>
          <div className="space-y-4">
            {salvos && !editando && (
              <div className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
                <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                <span className="min-w-0 flex-1 truncate">{salvos.ultimo} salva</span>
                <span className="whitespace-nowrap text-xs">{salvos.total} agora</span>
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Nome</span>
              <input autoFocus={!editando} value={form.descricao} onChange={e => setForm(p => ({ ...p, descricao: e.target.value }))} placeholder="Ex.: Aluguel, Escola, Netflix" className={inputClass} />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Pago com</span>
              <div className="flex flex-wrap gap-2">
                {cartoes.map(c => (
                  <button key={c.id} type="button" onClick={() => setForm(p => ({ ...p, cartao_id: c.id }))} className={`flex items-center gap-1.5 ${chip(form.cartao_id === c.id)}`}>
                    <CreditCard className="h-3.5 w-3.5" /> {c.nome}
                  </button>
                ))}
                <button type="button" onClick={() => setForm(p => ({ ...p, cartao_id: '' }))} className={chip(form.cartao_id === '')}>
                  Boleto / Pix
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {REPETICAO.map(r => (
                <button key={r.id} type="button" onClick={() => setForm(p => ({ ...p, frequencia: r.id }))} className={chip(form.frequencia === r.id)}>
                  {r.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">{form.frequencia === 'parcelada' ? 'Valor da parcela' : 'Valor'}</span>
                <input inputMode="decimal" value={form.valor} onChange={e => { setForm(p => ({ ...p, valor: e.target.value })); setErro(null) }} placeholder="0,00" className={inputClass} />
              </label>
              {!form.cartao_id && form.frequencia === 'mensal' && (
                <label className="space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Vence no dia</span>
                  <input type="number" min={1} max={31} value={form.dia_vencimento} onChange={e => setForm(p => ({ ...p, dia_vencimento: e.target.value }))} placeholder="10" className={inputClass} />
                </label>
              )}
            </div>

            {form.frequencia === 'parcelada' && (
              <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-gray-900">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span>Este mês é a parcela</span>
                  <input type="number" min={1} value={form.parcela_atual} onChange={e => setForm(p => ({ ...p, parcela_atual: e.target.value }))} className="w-16 rounded-md border border-border bg-background px-2 py-1 text-center" />
                  <span>de</span>
                  <input type="number" min={1} value={form.parcelas_total} onChange={e => setForm(p => ({ ...p, parcelas_total: e.target.value }))} placeholder="10" className="w-16 rounded-md border border-border bg-background px-2 py-1 text-center" />
                </div>
                {previaTotal > 0 && previaValor > 0 && previaAtual <= previaTotal && (
                  <p className="text-xs text-amber-900">
                    Faltam {previaRestantes} = {formatBRL(previaRestantes * previaValor)}
                    {previaRestantes > 1 && `, a última em ${formatMesAno(new Date(new Date().getFullYear(), new Date().getMonth() + previaRestantes - 1, 1)).toLowerCase()}`}.
                    {' '}A contagem avança sozinha.
                  </p>
                )}
              </div>
            )}

            {form.frequencia === 'anual' && (
              <p className="text-xs text-muted-foreground">Não aparece nos meses sozinha: quando chegar (IPVA, IPTU, seguro), lance no mês.</p>
            )}

            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Categoria</span>
              <select value={form.categoria} onChange={e => setForm(p => ({ ...p, categoria: e.target.value }))} className={inputClass}>
                {Object.entries(CATEGORIAS_DESPESA).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </label>

            {erro && <p className="text-sm text-red-600">{erro}</p>}

            <button
              type="button"
              onClick={salvar}
              disabled={saving}
              className="w-full rounded-lg bg-primary py-3 text-base font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {saving ? 'Salvando...' : editando ? 'Salvar' : salvos ? 'Salvar outra' : 'Salvar'}
            </button>

            {salvos && !editando && (
              <button type="button" onClick={() => setAberto(null)} className="w-full rounded-lg border border-primary py-3 text-base font-medium text-primary">
                Concluir
              </button>
            )}

            {editando && (
              <div className="flex justify-between text-sm">
                <button type="button" onClick={() => excluir(editando)} className="text-muted-foreground hover:text-red-600">Excluir</button>
                {!encerrada(editando) && (
                  <button type="button" onClick={() => alternarAtivo(editando)} className="text-muted-foreground hover:text-foreground">
                    {editando.ativo ? 'Parar de repetir' : 'Voltar a repetir'}
                  </button>
                )}
              </div>
            )}
          </div>
        </Sheet>
      )}
    </div>
  )
}
