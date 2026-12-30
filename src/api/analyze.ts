import { checkFile, Notice } from '../lib/file'
import { analysis, modelResult } from '../lib/schema'

export async function analyze(file: File, progress: (message: string) => void) {
  await checkFile(file)
  const { readPdf } = await import('../lib/pdf')
  const { data, skippedScans } = await readPdf(file, progress)
  const body = JSON.stringify(data)
  if (new Blob([body]).size > 4_000_000) throw new Notice('Skany są za duże. Podziel dokument.')
  progress('Analizuję treść i porządkuję dane…')
  const url = import.meta.env.VITE_API_URL
  if (!url) throw new Notice('Brak konfiguracji API.')
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.timeout(30_000),
  })
  if (response.status === 429) throw new Notice('Limit analiz. Spróbuj za minutę.')
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    if (
      typeof payload === 'object' &&
      payload &&
      'error' in payload &&
      typeof payload.error === 'string'
    )
      throw new Notice(payload.error)
    throw new Notice('Błąd usługi analizy. Spróbuj ponownie.')
  }
  const verified = modelResult.safeParse(payload)
  if (!verified.success)
    throw new Notice('Odpowiedź usługi ma nieprawidłowy format. Ponów analizę.')
  const result = verified.data
  const exported = analysis.safeParse({
    ...result,
    ...(skippedScans.length ? { skippedScans } : {}),
    summary: result.summary.join(' '),
    document: { ...result.document, fileName: file.name, pages: data.pages.length },
  })
  if (!exported.success) throw new Notice('Nie udało się przygotować wyniku analizy.')
  return exported.data
}
