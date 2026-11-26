'use client'

// Faturas de banco costumam vir com senha (dígitos do CPF). A IA não abre PDF protegido,
// então o PDF é aberto aqui no navegador e só o texto vai para a leitura.

const CHAVE = 'ekos:senhas-fatura'

export class SenhaPdfError extends Error {
  constructor(public incorreta: boolean) {
    super(incorreta ? 'Senha incorreta. Confira e tente de novo.' : 'Esse PDF tem senha. Digite a senha para abrir.')
  }
}

/** Senhas que já abriram faturas neste aparelho, por cartão (as do cartão primeiro). */
export function senhasLembradas(cartaoId: string): string[] {
  try {
    const salvas = JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Record<string, string[]>
    return [...new Set([...(salvas[cartaoId] ?? []), ...Object.values(salvas).flat()])]
  } catch {
    return []
  }
}

export function lembrarSenha(cartaoId: string, senha: string) {
  try {
    const salvas = JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Record<string, string[]>
    salvas[cartaoId] = [senha, ...(salvas[cartaoId] ?? []).filter(s => s !== senha)].slice(0, 5)
    localStorage.setItem(CHAVE, JSON.stringify(salvas))
  } catch {}
}

async function carregarPdfjs() {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
  return pdfjs
}

/**
 * Se o PDF não tiver senha, devolve null (segue o envio normal do PDF).
 * Se tiver, tenta as senhas na ordem e devolve o texto da fatura e a senha que abriu.
 */
export async function abrirPdfComSenha(arquivo: File, senhas: string[]): Promise<{ texto: string; senha: string } | null> {
  const pdfjs = await carregarPdfjs()
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  const tentativas = [undefined, ...senhas.filter(Boolean)]

  for (const senha of tentativas) {
    try {
      // getDocument transfere o buffer para o worker: cada tentativa precisa de uma cópia
      const tarefa = pdfjs.getDocument({ data: bytes.slice(), password: senha })
      try {
        const doc = await tarefa.promise
        return senha === undefined ? null : { texto: await extrairTexto(doc), senha }
      } finally {
        await tarefa.destroy()
      }
    } catch (e) {
      if ((e as Error)?.name !== 'PasswordException') throw e
    }
  }
  throw new SenhaPdfError(senhas.filter(Boolean).length > 0)
}

type Doc = Awaited<ReturnType<Awaited<ReturnType<typeof carregarPdfjs>>['getDocument']>['promise']>

/** Remonta as linhas da página (itens com a mesma altura viram uma linha, da esquerda para a direita). */
async function extrairTexto(doc: Doc): Promise<string> {
  const paginas: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const conteudo = await page.getTextContent()
    const linhas = new Map<number, { x: number; s: string }[]>()
    for (const item of conteudo.items) {
      if (!('str' in item) || !item.str.trim()) continue
      const y = Math.round(item.transform[5] / 3) * 3
      const linha = linhas.get(y) ?? []
      linha.push({ x: item.transform[4], s: item.str })
      linhas.set(y, linha)
    }
    const texto = [...linhas.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([, l]) => l.sort((a, b) => a.x - b.x).map(i => i.s).join('  '))
      .join('\n')
    paginas.push(`--- Página ${n} ---\n${texto}`)
    page.cleanup()
  }
  return paginas.join('\n\n')
}
