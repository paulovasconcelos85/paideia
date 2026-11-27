-- Paideia Ekos — o texto do conselheiro de IA, escrito pela família em Ajustes → Conselheiro (IA)
-- Vazio: vale o texto padrão do app (lib/conselheiro.ts)

alter table public.fin_familias
  add column if not exists conselheiro text;
