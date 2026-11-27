import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { obterFamilia } from '@/lib/familia'
import { carregarAiConfig, gerarTexto } from '@/lib/ai'
import { buscarPtax } from '@/lib/cambio'
import { nomeMes, somarMeses } from '@/lib/financas'
import { montarContextoFinanceiro } from '@/lib/financas-contexto'
import { calcularAnalise, numerosEmTexto } from '@/lib/analise-mes'
import { carregarConselheiro, perfilConselheiro } from '@/lib/conselheiro'

// A análise da IA pode levar mais de 10 s
export const maxDuration = 60

// O que esta análise faz e o formato; quem é o conselheiro está em lib/conselheiro
const TAREFA = `Agora você analisa um mês.

Você recebe:
1. Os números do mês, já calculados pelo app (o que subiu, o que baixou, mês a mês, previsão, parcelas acabando). Use esses valores exatamente como estão: não refaça somas nem invente números.
2. O retrato geral: rendas, contas que se repetem, patrimônio, dívidas com saldo e juros, planos.

Como analisar:
- Explique as variações com os itens reais e os valores. Diga se cada mudança é pontual (uma compra, uma viagem, uma conta anual) ou tendência. Gasto pontual não é pecado: o que importa é se ele cabe no plano.
- Na previsão, deixe claro que as compras do dia a dia ainda não estão nos meses seguintes e estime quanto costuma entrar por elas e por imprevistos, pela média dos meses anteriores.
- Use as parcelas que acabam: o dinheiro liberado vai para a próxima prioridade (dívida, reserva), não para consumo novo.

Formato (siga à risca, em português brasileiro, sem tabelas):
## O que subiu
Lista com "- ".
## O que baixou
Lista com "- ".
## Previsão para {PROXIMO}
Um parágrafo e, se ajudar, uma lista curta, já com a linha de imprevistos.
## Diagnóstico
Dois parágrafos curtos.
## Prognóstico
Como ficam os próximos 3 a 6 meses se nada mudar, e como ficam seguindo o plano, considerando o que se sabe da família (nascimentos, mudanças).
## O plano
Lista numerada de passos concretos, na ordem das prioridades da família, com valores e datas. Inclua quanto poupar no dia do salário e quanto reservar para imprevistos.
## Uma palavra
Uma ou duas frases.

Use **negrito** só para valores e ações-chave.`

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const mes = typeof body.mes === 'string' && /^\d{4}-\d{2}$/.test(body.mes) ? `${body.mes}-01` : null
  if (!mes) return NextResponse.json({ error: 'Mês inválido.' }, { status: 400 })
  const comIA = body.ia === true
  const contexto = typeof body.contexto === 'string' ? body.contexto.trim().slice(0, 2000) : ''

  const familiaId = await obterFamilia(supabase)
  const numeros = await calcularAnalise(supabase, familiaId, mes)
  if (!comIA) return NextResponse.json({ numeros })

  const aiConfig = await carregarAiConfig(supabase, user.id)
  if ('error' in aiConfig) return NextResponse.json({ numeros, error: aiConfig.error }, { status: 400 })

  const [ptax, conselheiro] = await Promise.all([buscarPtax(), carregarConselheiro(supabase, familiaId)])
  const { texto: retrato } = await montarContextoFinanceiro(supabase, familiaId, {
    aiPerfil: aiConfig.aiPerfil,
    ptaxVenda: ptax?.venda ?? null,
    competenciaReal: mes,
  })

  const mensagem = [
    numerosEmTexto(numeros),
    `# Retrato geral das finanças\n${retrato}`,
    contexto ? `# O que eu quero que você saiba (não está no app)\n${contexto}` : '',
  ].filter(Boolean).join('\n\n')
  const system = `${perfilConselheiro(conselheiro)}

${TAREFA.replace('{PROXIMO}', nomeMes(somarMeses(mes, 1)).toLowerCase())}`

  try {
    const analise = await gerarTexto(aiConfig, system, mensagem, 4000)
    return NextResponse.json({ numeros, analise: analise.trim() })
  } catch (e) {
    return NextResponse.json({ numeros, error: (e as Error).message }, { status: 500 })
  }
}
