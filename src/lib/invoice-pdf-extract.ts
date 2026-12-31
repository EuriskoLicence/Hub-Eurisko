import { getDocumentProxy } from 'unpdf'
import type { PdfText } from './invoice-pdf'

const MAX_PAGES = 20

/** Estrae i testi con la loro posizione. Lancia se il file non è un PDF valido o è protetto. */
export async function extractPdfTexts(bytes: Uint8Array): Promise<PdfText[]> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes)) // copia: pdf.js può svuotare il buffer ricevuto
  try {
    if (pdf.numPages > MAX_PAGES) throw new Error('Troppe pagine.')
    const out: PdfText[] = []
    for (let page = 1; page <= pdf.numPages; page++) {
      const content = await (await pdf.getPage(page)).getTextContent()
      for (const i of content.items) {
        if ('str' in i && i.str.trim()) out.push({ page, x: i.transform[4], y: i.transform[5], text: i.str })
      }
    }
    return out
  } finally {
    await pdf.loadingTask.destroy()
  }
}
