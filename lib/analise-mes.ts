import type { SupabaseClient } from '@supabase/supabase-js'
import {
  CATEGORIAS_DESPESA, cicloDoMes, espelharLancamento, formatBRL, nomeMes, parcelasRestantes, rendaDoMes, somarMeses,
  type Aporte, type Cartao, type Despesa, type DizimoDevolvido, type FaturaPaga, type Lancamento, type Plano, type Receita, type Renda,
} from './financas'
import { montarCiclo, type Conta } from './contas'

/** Uma saída do mês, já aberta: cada compra da fatura vira um item com a sua categoria. */
interface Item {
  descricao: string
  categoria: string // 'dizimo' e 'guardar' ficam à parte das categorias de gasto
  valor: number
}

export interface Variacao { nome: string; atual: number; anterior: number; media: number }

export interface MesResumo {
  mes: string
  rotulo: string
  contas: number // tudo o que sai no mês (contas, faturas, dízimo, guardar)
  gasto: number // contas menos dízimo e guardar
  renda: number
  sobra: number
}

export interface NumerosAnalise {
  mes: string
  meses: MesResumo[] // 3 anteriores, o mês, os 2 seguintes
  categorias: Variacao[] // maiores mudanças por categoria, do mês contra o anterior
  subiram: Variacao[] // itens que subiram ou apareceram
  baixaram: Variacao[] // itens que baixaram ou sumiram
  acabando: { descricao: string; valor: number; ultima: string }[] // parcelas cuja última é no mês ou nos 2 seguintes
}

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\d+\s*\/\s*\d+/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

const labelCategoria = (c: string) =>
  c === 'dizimo' ? 'Dízimo' : c === 'guardar' ? 'Guardar para os planos' : CATEGORIAS_DESPESA[c]?.label ?? c

function itensDe(contas: Conta[]): Item[] {
  return contas.flatMap((c): Item[] => {
    if (c.tipo === 'dizimo') return [{ descricao: 'Dízimo', categoria: 'dizimo', valor: c.valor }]
    if (c.tipo === 'aporte') return [{ descricao: c.descricao, categoria: 'guardar', valor: c.valor }]
    if (c.tipo === 'fatura') {
      const linhas = (c.linhas ?? []).map(l => ({ descricao: l.descricao, categoria: l.categoria, valor: Number(l.valor) }))
      // Fatura importada não soma o que se repete e não veio nela (mesma regra da aba Mês)
      const previstos = c.importada ? [] : (c.previstos ?? []).map(p => ({ descricao: p.descricao, categoria: p.despesa.categoria, valor: p.valor }))
      return [...linhas, ...previstos]
    }
    return [{ descricao: c.descricao, categoria: c.categoria ?? 'contas', valor: c.valor }]
  })
}

function somarPor(itens: Item[], chave: (i: Item) => string) {
  const m = new Map<string, { nome: string; valor: number }>()
  for (const i of itens) {
    const k = chave(i)
    const atual = m.get(k) ?? { nome: i.descricao, valor: 0 }
    atual.valor += i.valor
    m.set(k, atual)
  }
  return m
}

function variacoes(atual: Map<string, { nome: string; valor: number }>, anteriores: Map<string, { nome: string; valor: number }>[], rotulo: (k: string, nome: string) => string): Variacao[] {
  const chaves = new Set([...atual.keys(), ...anteriores.flatMap(m => [...m.keys()])])
  return [...chaves].map(k => {
    const nome = atual.get(k)?.nome ?? anteriores.find(m => m.has(k))!.get(k)!.nome
    const media = anteriores.reduce((a, m) => a + (m.get(k)?.valor ?? 0), 0) / Math.max(anteriores.length, 1)
    return { nome: rotulo(k, nome), atual: atual.get(k)?.valor ?? 0, anterior: anteriores[anteriores.length - 1]?.get(k)?.valor ?? 0, media }
  })
}

const r2 = (v: number) => Math.round(v * 100) / 100

/** Os números da análise do mês: o que mudou, o que vem pela frente. Tudo calculado aqui; a IA só interpreta. */
export async function calcularAnalise(supabase: SupabaseClient, familiaId: string, mes: string): Promise<NumerosAnalise> {
  // Cada ciclo precisa do mês, do anterior e de dois antes (faturas); vai de 3 meses antes até 2 depois
  const de = somarMeses(mes, -5)
  const ate = somarMeses(mes, 2)
  const [
    { data: lanc }, { data: desp }, { data: cart }, { data: rend }, { data: rec }, { data: fat },
    { data: fam }, { data: diz }, { data: plan }, { data: apor },
  ] = await Promise.all([
    supabase.from('fin_lancamentos').select('*').eq('familia_id', familiaId).gte('competencia', de).lte('competencia', ate),
    supabase.from('fin_despesas').select('*').eq('familia_id', familiaId),
    supabase.from('fin_cartoes').select('*').eq('familia_id', familiaId).order('created_at'),
    supabase.from('fin_rendas').select('*').eq('familia_id', familiaId),
    supabase.from('fin_receitas').select('*').eq('familia_id', familiaId).gte('competencia', de).lte('competencia', ate),
    supabase.from('fin_faturas').select('cartao_id, competencia').eq('familia_id', familiaId).gte('competencia', de).lte('competencia', ate),
    supabase.from('fin_familias').select('dizimo_desde').eq('id', familiaId).maybeSingle(),
    supabase.from('fin_dizimos').select('competencia, valor, devolvido_em').eq('familia_id', familiaId).lte('competencia', ate),
    supabase.from('fin_planos').select('*').eq('familia_id', familiaId),
    supabase.from('fin_aportes').select('*').eq('familia_id', familiaId).gte('competencia', de).lte('competencia', ate),
  ])
  const despesas = (desp ?? []) as Despesa[]
  const rendas = (rend ?? []) as Renda[]
  const receitas = (rec ?? []) as Receita[]
  const lancamentos = ((lanc ?? []) as Lancamento[]).map(l => espelharLancamento({ ...l, competencia: l.competencia.slice(0, 10) }, despesas))

  const contasDo = (m: string) => montarCiclo({
    ciclo: cicloDoMes(rendas, m),
    lancamentos: lancamentos.filter(l => l.competencia === m || l.competencia === somarMeses(m, -1)),
    atrasados: [],
    cartoes: (cart ?? []) as Cartao[],
    despesas,
    faturasPagas: (fat ?? []) as FaturaPaga[],
    faturaRetrasada: lancamentos.filter(l => l.competencia === somarMeses(m, -2) && l.cartao_id),
    rendas,
    receitas,
    planos: (plan ?? []) as Plano[],
    aportes: (apor ?? []) as Aporte[],
    dizimos: (diz ?? []) as DizimoDevolvido[],
    dizimoDesde: (fam?.dizimo_desde as string | undefined) ?? null,
    verAtrasos: false,
  })

  const lista = [-3, -2, -1, 0, 1, 2].map(d => somarMeses(mes, d))
  const itens = new Map(lista.map(m => [m, itensDe(contasDo(m))]))
  const meses = lista.map((m): MesResumo => {
    const its = itens.get(m)!
    const contas = its.reduce((a, i) => a + i.valor, 0)
    const gasto = its.filter(i => i.categoria !== 'dizimo' && i.categoria !== 'guardar').reduce((a, i) => a + i.valor, 0)
    const renda = rendaDoMes(rendas, m, receitas)
    return { mes: m, rotulo: nomeMes(m), contas: r2(contas), gasto: r2(gasto), renda: r2(renda), sobra: r2(renda - contas) }
  })

  const doMes = itens.get(mes)!
  const anteriores = [-3, -2, -1].map(d => itens.get(somarMeses(mes, d))!)
  const ordenar = (v: Variacao[]) => v.map(x => ({ ...x, atual: r2(x.atual), anterior: r2(x.anterior), media: r2(x.media) }))

  const categorias = ordenar(variacoes(
    somarPor(doMes, i => i.categoria), anteriores.map(a => somarPor(a, i => i.categoria)), k => labelCategoria(k),
  )).filter(v => Math.abs(v.atual - v.anterior) >= 1).sort((a, b) => Math.abs(b.atual - b.anterior) - Math.abs(a.atual - a.anterior))

  const porItem = ordenar(variacoes(
    somarPor(doMes, i => normalizar(i.descricao)), anteriores.map(a => somarPor(a, i => normalizar(i.descricao))), (_, nome) => nome,
  ))
  const delta = (v: Variacao) => v.atual - v.anterior
  const subiram = porItem.filter(v => delta(v) >= 20).sort((a, b) => delta(b) - delta(a)).slice(0, 15)
  const baixaram = porItem.filter(v => delta(v) <= -20).sort((a, b) => delta(a) - delta(b)).slice(0, 15)

  // Parcelas que terminam logo: o dinheiro que sobra quando acabarem
  const acabando = despesas.filter(d => d.ativo && d.frequencia === 'parcelada').flatMap(d => {
    const ultima = lista.slice(3).find(m => parcelasRestantes(d, new Date(`${m}T12:00:00`)) === 1)
    return ultima ? [{ descricao: d.descricao, valor: Number(d.valor), ultima: nomeMes(ultima) }] : []
  })

  return { mes, meses, categorias, subiram, baixaram, acabando }
}

/** Os números em texto, para a IA. */
export function numerosEmTexto(n: NumerosAnalise): string {
  const linha = (v: Variacao) =>
    `- ${v.nome}: ${formatBRL(v.atual)} (mês anterior ${formatBRL(v.anterior)}, média dos 3 anteriores ${formatBRL(v.media)}; diferença ${v.atual >= v.anterior ? '+' : ''}${formatBRL(v.atual - v.anterior)})`
  const atual = n.meses.find(m => m.mes === n.mes)!
  return [
    `# Análise de ${nomeMes(n.mes)} (valores já calculados pelo app; use-os como estão)`,
    `## Mês a mês (tudo o que sai: contas, faturas, dízimo e o guardado para os planos)\n` +
      n.meses.map(m => `- ${m.rotulo}${m.mes === n.mes ? ' (o mês analisado)' : m.mes > n.mes ? ' (previsão)' : ''}: saídas ${formatBRL(m.contas)}, das quais gasto ${formatBRL(m.gasto)}; renda ${formatBRL(m.renda)}; ${m.sobra >= 0 ? 'sobra' : 'falta'} ${formatBRL(Math.abs(m.sobra))}`).join('\n'),
    `## Por categoria em ${atual.rotulo}, contra o mês anterior\n${n.categorias.map(linha).join('\n') || '- sem mudanças'}`,
    `## O que subiu ou apareceu\n${n.subiram.map(linha).join('\n') || '- nada relevante'}`,
    `## O que baixou ou sumiu\n${n.baixaram.map(linha).join('\n') || '- nada relevante'}`,
    `## Parcelas que terminam logo\n${n.acabando.map(a => `- ${a.descricao}: ${formatBRL(a.valor)}/mês, última em ${a.ultima}`).join('\n') || '- nenhuma nos próximos meses'}`,
    `Observação: previsões dos meses seguintes contam só o que já se sabe (contas que se repetem, parcelas, faturas já lançadas). Compras novas do dia a dia ainda não estão nelas.`,
  ].join('\n\n')
}
