import { createClient } from '@/lib/supabase/server'
import { obterFamilia } from '@/lib/familia'
import { CONSELHEIRO_PADRAO, carregarConselheiro } from '@/lib/conselheiro'
import ConselheiroClient from './conselheiro-client'

export default async function ConselheiroPage() {
  const supabase = await createClient()
  const familiaId = await obterFamilia(supabase)
  const texto = await carregarConselheiro(supabase, familiaId)

  return <ConselheiroClient familiaId={familiaId} texto={texto} padrao={CONSELHEIRO_PADRAO} />
}
