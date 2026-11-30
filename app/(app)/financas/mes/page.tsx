import { createClient, getUser } from '@/lib/supabase/server'
import { obterFamilia } from '@/lib/familia'
import {
  cicloDoMes, hojeISO, mesDoCicloAtual, planoPrincipal, rendaMensal, somarMeses,
  type Aporte, type Cartao, type Despesa, type DizimoDevolvido, type FaturaPaga, type Lancamento, type Plano, type Receita, type Renda,
} from '@/lib/financas'
import MesClient from './mes-client'

export default async function MesPage(props: { searchParams: Promise<{ mes?: string; cartao?: string }> }) {
  const searchParams = await props.searchParams
  const supabase = await createClient()
  const [user, familiaId] = await Promise.all([getUser(), obterFamilia(supabase)])

  // O dia do salário define o ciclo: depois dele, a aba já abre no mês que ele paga
  // (ou o salário do mês seguinte já registrado como recebido)
  const [{ data: rendas }, { data: salarios }] = await Promise.all([
    supabase.from('fin_rendas').select('*').eq('familia_id', familiaId),
    supabase.from('fin_receitas').select('tipo, data, competencia').eq('familia_id', familiaId).eq('tipo', 'salario')
      .gte('competencia', `${hojeISO().slice(0, 7)}-01`),
  ])
  const cicloAtual = mesDoCicloAtual((rendas ?? []) as Renda[], hojeISO(), (salarios ?? []) as Receita[])
  const competencia = /^\d{4}-\d{2}$/.test(searchParams.mes ?? '') ? `${searchParams.mes}-01` : cicloAtual

  const anterior = somarMeses(competencia, -1)
  const retrasado = somarMeses(competencia, -2)
  const ehMesAtual = competencia === cicloAtual

  const [
    { data: familia }, { data: lancamentos }, { data: cartoes }, { data: despesas }, { data: planos },
    { data: faturasPagas }, { data: faturaRetrasada }, { data: atrasados }, { data: dizimoConfig }, { data: dizimos }, { data: receitas }, { data: aportes },
  ] =
    await Promise.all([
      supabase.from('fin_familias').select('tetos').eq('id', familiaId).single(),
      // O ciclo pega o fim do mês anterior (contas que vencem depois do salário que o abre)
      supabase.from('fin_lancamentos').select('*').eq('familia_id', familiaId).in('competencia', [anterior, competencia])
        .order('data', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('fin_cartoes').select('*').eq('familia_id', familiaId).order('created_at'),
      supabase.from('fin_despesas').select('*').eq('familia_id', familiaId),
      supabase.from('fin_planos').select('*').eq('familia_id', familiaId),
      // Saídas do ciclo: faturas já pagas, a de dois meses antes (pode vencer no fim do mês anterior) e contas atrasadas
      supabase.from('fin_faturas').select('cartao_id, competencia').eq('familia_id', familiaId).in('competencia', [retrasado, anterior, competencia]),
      supabase.from('fin_lancamentos').select('*').eq('familia_id', familiaId).eq('competencia', retrasado).not('cartao_id', 'is', null)
        .order('data', { ascending: false }),
      ehMesAtual
        ? supabase.from('fin_lancamentos').select('*').eq('familia_id', familiaId).lt('competencia', anterior)
            .is('cartao_id', null).eq('pago', false).order('vencimento')
        : Promise.resolve({ data: [] }),
      // Dízimo: desde quando é acompanhado e o que já foi devolvido (consulta à parte: sem a migração, só some)
      supabase.from('fin_familias').select('dizimo_desde').eq('id', familiaId).maybeSingle(),
      supabase.from('fin_dizimos').select('competencia, valor, devolvido_em').eq('familia_id', familiaId).lte('competencia', competencia),
      // Entradas: só as que pagam este mês, mais as de meses anteriores ao dízimo em aberto (para o cálculo dele)
      supabase.from('fin_receitas').select('*').eq('familia_id', familiaId).lte('competencia', competencia).gte('competencia', somarMeses(competencia, -12)),
      supabase.from('fin_aportes').select('*').eq('familia_id', familiaId).eq('competencia', competencia),
    ])

  return (
    <MesClient
      key={competencia}
      familiaId={familiaId}
      userId={user!.id}
      competencia={competencia}
      ciclo={cicloDoMes((rendas ?? []) as Renda[], competencia)}
      cartaoInicial={searchParams.cartao ?? null}
      tetos={(familia?.tetos ?? {}) as Record<string, number>}
      lancamentos={(lancamentos ?? []) as Lancamento[]}
      cartoes={(cartoes ?? []) as Cartao[]}
      despesas={(despesas ?? []) as Despesa[]}
      plano={planoPrincipal((planos ?? []) as Plano[])}
      planos={(planos ?? []) as Plano[]}
      aportes={(aportes ?? []) as Aporte[]}
      renda={((rendas ?? []) as Renda[]).reduce((a, r) => a + rendaMensal(r), 0)}
      faturasPagas={(faturasPagas ?? []) as FaturaPaga[]}
      faturaRetrasada={(faturaRetrasada ?? []) as Lancamento[]}
      atrasados={(atrasados ?? []) as Lancamento[]}
      rendas={(rendas ?? []) as Renda[]}
      receitas={(receitas ?? []) as Receita[]}
      dizimoDesde={(dizimoConfig?.dizimo_desde as string | undefined) ?? null}
      dizimos={(dizimos ?? []) as DizimoDevolvido[]}
      verAtrasos={ehMesAtual}
    />
  )
}
