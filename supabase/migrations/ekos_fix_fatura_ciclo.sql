-- Paideia Ekos — correção única: fatura do Nubank importada no mês errado (27/11/2026)
-- Com a aba Mês no ciclo do salário, em 27/nov ela já mostra dezembro, e a importação gravou as
-- compras na fatura de dezembro (que vence em janeiro). No cartão que fecha num mês e vence no
-- seguinte, a fatura que vence em dezembro é a de novembro. Volta para novembro as linhas
-- importadas nos últimos dias e as parcelas que a importação passou a acompanhar.

-- 1) Conferir antes: deve somar o total da fatura (R$ 7.956,51)
select c.nome, l.competencia, count(*) as linhas, sum(l.valor) as total
from public.fin_lancamentos l
join public.fin_cartoes c on c.id = l.cartao_id
where l.origem = 'fatura'
  and l.competencia = '2026-12-01'
  and l.created_at > now() - interval '3 days'
  and c.nome ilike '%nubank%'
  and c.dia_vencimento <= c.dia_fechamento
group by c.nome, l.competencia;

-- 2) Corrigir
begin;

update public.fin_lancamentos l
set competencia = '2026-11-01'
from public.fin_cartoes c
where c.id = l.cartao_id
  and l.origem = 'fatura'
  and l.competencia = '2026-12-01'
  and l.created_at > now() - interval '3 days'
  and c.nome ilike '%nubank%'
  and c.dia_vencimento <= c.dia_fechamento
returning l.descricao, l.valor, l.competencia as foi_para;

-- Parcelas criadas pela importação: a contagem parte da fatura de novembro
update public.fin_despesas d
set parcelas_ref = '2026-11-01', updated_at = now()
from public.fin_cartoes c
where c.id = d.cartao_id
  and d.frequencia = 'parcelada'
  and d.parcelas_ref = '2026-12-01'
  and d.created_at > now() - interval '3 days'
  and c.nome ilike '%nubank%'
  and c.dia_vencimento <= c.dia_fechamento
returning d.descricao, d.parcelas_total, d.parcelas_restantes;

commit;
