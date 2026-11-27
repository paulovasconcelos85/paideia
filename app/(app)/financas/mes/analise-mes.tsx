'use client'

import { useEffect, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Loader2, Sparkles, X } from 'lucide-react'
import { formatBRL, nomeMes } from '@/lib/financas'
import type { NumerosAnalise, Variacao } from '@/lib/analise-mes'
import { Analise } from '../consultor-ia'

interface Props {
  competencia: string // YYYY-MM-01
  onClose: () => void
}

const CONTEXTO_KEY = 'ekos:contexto' // o mesmo "sobre você" do consultor
const chaveAnalise = (mes: string) => `ekos:analise-mes:${mes.slice(0, 7)}`

function Lista({ itens, sobe }: { itens: Variacao[]; sobe: boolean }) {
  if (itens.length === 0) return <p className="px-4 py-3 text-sm text-muted-foreground">Nada relevante.</p>
  return (
    <ul className="divide-y divide-border">
      {itens.map(v => {
        const d = v.atual - v.anterior
        return (
          <li key={v.nome} className="flex items-center gap-3 px-4 py-2 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate">{v.nome}</span>
              <span className="block text-xs text-muted-foreground">
                {formatBRL(v.anterior)} → {formatBRL(v.atual)} · média {formatBRL(v.media)}
              </span>
            </span>
            <span className={`whitespace-nowrap font-medium tabular-nums ${sobe ? 'text-red-600' : 'text-green-700'}`}>
              {d > 0 ? '+' : ''}{formatBRL(d)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** O mês em números (calculados pelo app) e, se pedir, a leitura da IA: diagnóstico, prognóstico e conselho. */
export default function AnaliseMes({ competencia, onClose }: Props) {
  const [numeros, setNumeros] = useState<NumerosAnalise | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [contexto, setContexto] = useState('')
  const [analise, setAnalise] = useState<{ texto: string; data: string } | null>(null)
  const [pensando, setPensando] = useState(false)

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = '' }
  }, [onClose])

  useEffect(() => {
    try {
      setContexto(localStorage.getItem(CONTEXTO_KEY) ?? '')
      const salva = localStorage.getItem(chaveAnalise(competencia))
      if (salva) setAnalise(JSON.parse(salva))
    } catch { /* sem armazenamento local */ }

    fetch('/api/financas/analise-mes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mes: competencia.slice(0, 7) }),
    })
      .then(async res => {
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? 'Não foi possível calcular.')
        setNumeros(data.numeros)
      })
      .catch(e => setErro((e as Error).message))
  }, [competencia])

  async function pedirIA() {
    setPensando(true)
    setErro(null)
    try {
      const res = await fetch('/api/financas/analise-mes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mes: competencia.slice(0, 7), ia: true, contexto }),
      })
      const data = await res.json()
      if (data.numeros) setNumeros(data.numeros)
      if (!res.ok) throw new Error(data.error ?? 'Não foi possível gerar a análise.')
      const nova = { texto: data.analise as string, data: new Date().toISOString() }
      setAnalise(nova)
      try { localStorage.setItem(chaveAnalise(competencia), JSON.stringify(nova)) } catch { /* ignorado */ }
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setPensando(false)
    }
  }

  const atual = numeros?.meses.find(m => m.mes === numeros.mes)
  const maior = numeros ? Math.max(...numeros.meses.flatMap(m => [m.contas, m.renda]), 1) : 1
  const caixa = 'overflow-hidden rounded-xl border border-border bg-card'
  const tituloCaixa = 'border-b border-border bg-secondary/40 px-4 py-2 text-sm font-medium'

  return (
    <div className="fixed inset-0 z-[55] flex bg-black/50 sm:p-4 lg:p-8" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden bg-background shadow-2xl sm:rounded-xl sm:border sm:border-border">
        <div className="flex items-center gap-3 border-b border-border px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:pt-3">
          <Sparkles className="h-5 w-5 flex-shrink-0 text-primary" />
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">Análise de {nomeMes(competencia).toLowerCase()}</h2>
          <button type="button" onClick={onClose} className="-mr-2 p-2 text-muted-foreground hover:text-foreground" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {erro && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

          {!numeros ? (
            !erro && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Calculando…</p>
          ) : (
            <>
              {atual && (
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-card p-4 text-center">
                  <div>
                    <p className="text-[11px] text-muted-foreground">Saídas</p>
                    <p className="font-semibold tabular-nums">{formatBRL(atual.contas)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Renda</p>
                    <p className="font-semibold tabular-nums text-blue-700">{formatBRL(atual.renda)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">{atual.sobra >= 0 ? 'Sobra' : 'Falta'}</p>
                    <p className={`font-semibold tabular-nums ${atual.sobra >= 0 ? 'text-green-700' : 'text-red-600'}`}>{formatBRL(Math.abs(atual.sobra))}</p>
                  </div>
                </div>
              )}

              {/* A leitura da IA */}
          <div className={`${caixa} space-y-3 p-4`}>
            <div>
              <p className="flex items-center gap-1.5 text-sm font-medium"><Sparkles className="h-4 w-4 text-primary" /> Diagnóstico, prognóstico e conselho</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                A IA lê os números acima, suas rendas, dívidas e planos, e monta um plano para sair das dívidas. Usa a chave configurada em Configurações.
              </p>
            </div>
            <p className="-mb-2 text-xs text-muted-foreground">
              Opcional. Só o que o app não sabe (uma dívida fora do app, um gasto extra, um bônus a caminho). Fica salvo para as próximas análises.
              Família, metas e jeito de pensar vão no texto do conselheiro, em Ajustes.
            </p>
            <textarea
              rows={3}
              value={contexto}
              onChange={e => {
                setContexto(e.target.value)
                try { localStorage.setItem(CONTEXTO_KEY, e.target.value) } catch { /* ignorado */ }
              }}
              placeholder="Ex.: R$ 8.000 no rotativo a 14% a.m.; conserto do carro este mês; bônus em março"
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              type="button"
              onClick={pedirIA}
              disabled={pensando || !numeros}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 sm:w-auto sm:px-5"
            >
              {pensando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {pensando ? 'Analisando… (pode levar meio minuto)' : analise ? 'Gerar de novo' : 'Pedir análise da IA'}
            </button>
            {analise && !pensando && (
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs text-muted-foreground">
                  Gerada em {new Date(analise.data).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' })}
                </p>
                <Analise texto={analise.texto} />
              </div>
            )}
          </div>
              {/* Mês a mês: barras de saída contra a renda */}
              <div className={caixa}>
                <p className={tituloCaixa}>Mês a mês</p>
                <ul className="space-y-2.5 p-4">
                  {numeros.meses.map(m => {
                    const futuro = m.mes > numeros.mes
                    return (
                      <li key={m.mes} className="space-y-1">
                        <div className="flex justify-between gap-2 text-xs">
                          <span className={m.mes === numeros.mes ? 'font-semibold' : 'text-muted-foreground'}>
                            {m.rotulo}{futuro ? ' · previsão' : ''}
                          </span>
                          <span className="tabular-nums">
                            {formatBRL(m.contas)}{' '}
                            <span className={m.sobra >= 0 ? 'text-green-700' : 'text-red-600'}>({m.sobra >= 0 ? 'sobra' : 'falta'} {formatBRL(Math.abs(m.sobra))})</span>
                          </span>
                        </div>
                        <div className="relative h-2.5 overflow-hidden rounded-full bg-secondary">
                          <div className={`h-full rounded-full ${m.contas > m.renda ? 'bg-red-500' : 'bg-primary'} ${futuro ? 'opacity-50' : ''}`} style={{ width: `${(m.contas / maior) * 100}%` }} />
                          {m.renda > 0 && <div className="absolute top-0 h-full w-0.5 bg-blue-700" style={{ left: `${Math.min((m.renda / maior) * 100, 99.5)}%` }} title={`Renda ${formatBRL(m.renda)}`} />}
                        </div>
                      </li>
                    )
                  })}
                </ul>
                <p className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
                  A risca azul é a renda. Nos meses de previsão só entra o que já se sabe (contas que se repetem, parcelas, faturas lançadas).
                </p>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className={caixa}>
                  <p className={`${tituloCaixa} flex items-center gap-1.5`}><ArrowUpRight className="h-4 w-4 text-red-600" /> O que subiu</p>
                  <Lista itens={numeros.subiram.slice(0, 8)} sobe />
                </div>
                <div className={caixa}>
                  <p className={`${tituloCaixa} flex items-center gap-1.5`}><ArrowDownRight className="h-4 w-4 text-green-700" /> O que baixou</p>
                  <Lista itens={numeros.baixaram.slice(0, 8)} sobe={false} />
                </div>
              </div>

              {numeros.categorias.length > 0 && (
                <div className={caixa}>
                  <p className={tituloCaixa}>Por categoria, contra o mês anterior</p>
                  <ul className="divide-y divide-border">
                    {numeros.categorias.map(v => {
                      const d = v.atual - v.anterior
                      return (
                        <li key={v.nome} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                          <span className="truncate">{v.nome}</span>
                          <span className="whitespace-nowrap tabular-nums">
                            {formatBRL(v.atual)} <span className={`text-xs ${d > 0 ? 'text-red-600' : 'text-green-700'}`}>{d > 0 ? '+' : ''}{formatBRL(d)}</span>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {numeros.acabando.length > 0 && (
                <div className={caixa}>
                  <p className={tituloCaixa}>Parcelas que acabam · dinheiro que fica livre</p>
                  <ul className="divide-y divide-border">
                    {numeros.acabando.map(a => (
                      <li key={a.descricao} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                        <span className="truncate">{a.descricao} <span className="text-xs text-muted-foreground">· última em {a.ultima.toLowerCase()}</span></span>
                        <span className="tabular-nums text-green-700">{formatBRL(a.valor)}/mês</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

        </div>
      </div>
    </div>
  )
}
