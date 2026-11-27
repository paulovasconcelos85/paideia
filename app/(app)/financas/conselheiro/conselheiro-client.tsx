'use client'

import { useState } from 'react'
import { CheckCircle2, Sparkles } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

interface Props {
  familiaId: string
  texto: string | null // o da família; null = usando o padrão
  padrao: string
}

/** O texto que diz à IA quem ela é e como analisar: escrito pela família, vale na análise do mês e no Diagnóstico. */
export default function ConselheiroClient({ familiaId, texto, padrao }: Props) {
  const supabase = createClient()
  const [valor, setValor] = useState(texto ?? padrao)
  const [salvo, setSalvo] = useState(texto ?? padrao)
  const [usandoPadrao, setUsandoPadrao] = useState(texto === null)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState(false)

  async function gravar(novo: string | null) {
    setSaving(true)
    setErro(null)
    setOk(false)
    const { error } = await supabase.from('fin_familias').update({ conselheiro: novo }).eq('id', familiaId)
    setSaving(false)
    if (error) {
      return setErro(error.message.includes('conselheiro')
        ? 'Falta criar o campo no banco: rode supabase/migrations/ekos_conselheiro.sql no Supabase.'
        : `Não foi possível salvar. (${error.message})`)
    }
    const atual = novo ?? padrao
    setValor(atual)
    setSalvo(atual)
    setUsandoPadrao(novo === null)
    setOk(true)
  }

  const mudou = valor !== salvo

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-start gap-3">
        <Sparkles className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" />
        <div className="space-y-1">
          <h2 className="font-semibold">Conselheiro (IA)</h2>
          <p className="text-sm text-muted-foreground">
            Escreva quem é o conselheiro e como ele deve analisar: a linha de pensamento, o estilo, o que ele precisa saber de vocês
            (família, filhos, planos, mudanças) e as prioridades. Vale na análise do mês e no consultor do Diagnóstico.
            Os números do mês e o cadastro são enviados à IA à parte, junto com a data de hoje.
          </p>
          <p className="text-xs text-muted-foreground">
            {usandoPadrao ? 'Usando o texto padrão do app.' : 'Usando o texto de vocês.'} Fica guardado no banco, só para a família.
          </p>
        </div>
      </div>

      <textarea
        value={valor}
        onChange={e => { setValor(e.target.value); setOk(false) }}
        rows={24}
        className="w-full rounded-xl border border-border bg-background p-4 font-mono text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-ring"
      />

      {erro && <p className="text-sm text-red-600">{erro}</p>}
      {ok && !mudou && (
        <p className="flex items-center gap-1.5 text-sm text-green-700"><CheckCircle2 className="h-4 w-4" /> Salvo. A próxima análise já usa este texto.</p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => gravar(valor.trim() || null)}
          disabled={saving || !mudou}
          className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {saving ? 'Salvando...' : 'Salvar'}
        </button>
        {mudou && (
          <button type="button" onClick={() => setValor(salvo)} className="rounded-lg border border-border px-4 py-2.5 text-sm hover:bg-secondary">
            Desfazer
          </button>
        )}
        {!usandoPadrao && (
          <button
            type="button"
            onClick={() => { if (confirm('Voltar ao texto padrão do app? O texto de vocês será apagado.')) gravar(null) }}
            className="rounded-lg px-4 py-2.5 text-sm text-muted-foreground hover:text-foreground"
          >
            Voltar ao padrão
          </button>
        )}
      </div>
    </div>
  )
}
