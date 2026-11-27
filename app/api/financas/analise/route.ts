import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { obterFamilia } from '@/lib/familia'
import { carregarAiConfig, gerarTexto } from '@/lib/ai'
import { buscarPtax } from '@/lib/cambio'
import { competenciaISO } from '@/lib/financas'
import { montarContextoFinanceiro } from '@/lib/financas-contexto'
import { carregarConselheiro, perfilConselheiro } from '@/lib/conselheiro'

// Quem é o conselheiro está em lib/conselheiro; aqui, a tarefa e o formato
const TAREFA = `Agora você faz uma análise geral das finanças, a partir do cadastro: rendas, contas que se repetem, patrimônio, dívidas e planos. Compare os cenários de planos cadastrados (custo total, tempo para juntar o dinheiro, viabilidade). Se um plano tiver custos zerados, aponte quais valores pesquisar primeiro.

Formato da resposta (siga à risca, em português brasileiro):
## Diagnóstico
Dois ou três parágrafos curtos sobre a situação real.
## Onde ajustar
Lista com "- " das alavancas grandes (renda, custos estruturais, juros, poupar primeiro), cada uma com o item e o efeito mensal estimado em R$.
## Plano dos próximos 90 dias
Lista com "- " de passos, mês a mês.
## Seus planos
Quanto ele consegue juntar por mês depois dos ajustes, comparação realista entre os cenários cadastrados e o que ele precisa pesquisar ou decidir a seguir.
## Uma palavra
Uma ou duas frases de encorajamento.

Use **negrito** só para valores e ações-chave. Não use tabelas nem outros cabeçalhos.`

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  const aiConfig = await carregarAiConfig(supabase, user.id)
  if ('error' in aiConfig) {
    return NextResponse.json({ error: aiConfig.error }, { status: 400 })
  }

  const familiaId = await obterFamilia(supabase)
  const body = await request.json().catch(() => ({}))
  const contexto = typeof body.contexto === 'string' ? body.contexto.trim().slice(0, 2000) : ''

  const [ptax, conselheiro] = await Promise.all([buscarPtax(), carregarConselheiro(supabase, familiaId)])
  const { texto, temDados } = await montarContextoFinanceiro(supabase, familiaId, {
    aiPerfil: aiConfig.aiPerfil,
    ptaxVenda: ptax?.venda ?? null,
    competenciaReal: competenciaISO(),
  })

  if (!temDados) {
    return NextResponse.json({ error: 'Cadastre seus gastos e rendas antes de pedir a análise.' }, { status: 400 })
  }

  const userMessage = contexto ? `${texto}\n\n## Contexto adicional que eu quero que você considere\n${contexto}` : texto

  try {
    const analise = await gerarTexto(aiConfig, `${perfilConselheiro(conselheiro)}

${TAREFA}`, userMessage, 3000)
    return NextResponse.json({ analise: analise.trim() })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
