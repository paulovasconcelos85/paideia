-- Paideia Ekos — amortização extraordinária do financiamento da casa (05/11/2026)
--
-- Dados do banco depois de amortizar R$ 1.000 (R$ 999,12 de amortização efetiva + R$ 0,88 de juros diários),
-- opção "Prazo de Contrato" (reduz prazo):
--   saldo devedor R$ 336.956,47 · prazo restante 406 meses · prestação R$ 4.093,35
--   a parcela de novembro (9ª) já estava paga; antes da amortização restavam 411 → o prazo caiu 5 meses
--
-- No SAC com redução de prazo o banco mantém a prestação e sobe a amortização (≈ R$ 829,94/mês = saldo ÷ 406).
-- Orçamento: 406 parcelas a partir de dezembro/2026, que passa a ser a 10ª de 415 (9 pagas + 406).

do $$
declare
  v_familia uuid;
begin
  select familia_id into v_familia from public.fin_membros where papel = 'titular' limit 1;

  update public.fin_dividas set
    saldo = 336956.47, parcela = 4093.35, prazo_meses = 406, updated_at = now()
  where familia_id = v_familia and nome = 'Financiamento da casa';

  update public.fin_despesas set
    valor = 4093.35, parcelas_total = 415, parcelas_restantes = 406, parcelas_ref = date '2026-12-01',
    updated_at = now()
  where familia_id = v_familia and cartao_id is null and descricao = 'Financiamento da casa';
end $$;

-- Conferência
select nome, saldo, juros_mensal, parcela, amortizacao, prazo_meses from public.fin_dividas where nome = 'Financiamento da casa';
select descricao, valor, frequencia, parcelas_total, parcelas_restantes, parcelas_ref from public.fin_despesas where descricao = 'Financiamento da casa';
