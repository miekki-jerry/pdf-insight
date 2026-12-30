import { getDocument, GlobalWorkerOptions, OPS, type PDFPageProxy } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Notice } from './file'
import { input, maxScans, maxImageBytes, type Page } from './schema'

GlobalWorkerOptions.workerSrc = worker

async function scan(page: PDFPageProxy) {
  const canvas = document.createElement('canvas')
  const { width, height } = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: 1800 / Math.max(width, height) })
  canvas.width = viewport.width
  canvas.height = viewport.height
  await page.render({ canvas, viewport }).promise
  const image = canvas.toDataURL('image/jpeg', 0.82)
  return image.length <= 1_000_000 ? image : canvas.toDataURL('image/jpeg', 0.55)
}

export async function readPdf(file: File, progress: (message: string) => void) {
  const task = getDocument({
    data: await file.arrayBuffer(),
    maxImageSize: 25_000_000,
    wasmUrl: new URL(import.meta.env.BASE_URL + 'wasm/', location.origin).href,
  })
  try {
    const pdf = await task.promise
    if (pdf.numPages > 100) throw new Notice('Wybierz dokument do 100 stron.')
    const pages: Page[] = []
    const skippedScans: number[] = []
    let scans = 0
    let imageBytes = 0
    let length = 0
    for (let i = 1; i <= pdf.numPages; i++) {
      progress('Odczytuję stronę ' + i + ' z ' + pdf.numPages + '…')
      const page = await pdf.getPage(i)
      const { items } = await page.getTextContent()
      let text = ''
      let lastHeight = 0
      for (const item of items) {
        if (!('str' in item)) continue
        if (item.height && lastHeight && Math.abs(lastHeight - item.height) > 1) text += '\n\n'
        text += item.str + (item.hasEOL ? '\n' : '')
        if (item.height) lastHeight = item.height
      }
      length += text.length
      if (length > 120_000) throw new Notice('Tekst przekracza 120 tys. znaków. Podziel dokument.')
      const result: Page = { text: text.trim() }
      const sparseImage =
        result.text.length < 180 &&
        result.text.length >= 20 &&
        (await page.getOperatorList()).fnArray.includes(OPS.paintImageXObject)
      if (result.text.length < 20 || sparseImage) {
        // Reserve 500 KB for escaped text and JSON fields.
        const image = scans < maxScans ? await scan(page) : null
        if (image && image.length <= 1_000_000 && imageBytes + image.length <= maxImageBytes) {
          result.scan = image
          imageBytes += image.length
          scans++
        } else skippedScans.push(i)
      }
      pages.push(result)
      page.cleanup()
    }
    const checked = input.safeParse({ pages })
    if (!checked.success) throw new Notice('Nie udało się odczytać dokumentu lub skany są za duże.')
    return { data: checked.data, skippedScans }
  } catch (error) {
    if (error instanceof Notice) throw error
    throw new Notice(
      'Nie można odczytać pliku. Sprawdź, czy PDF nie jest uszkodzony lub zabezpieczony hasłem.',
    )
  } finally {
    await task.destroy()
  }
}
