/**
 * Lettura dei dati di testata dai PDF fattura emessi dal gestionale Eurisko.
 * Funzioni pure: ricevono i testi con la loro posizione nella pagina (vedi invoice-pdf-extract.ts).
 *
 * I valori si cercano sulla stessa riga della loro etichetta, non nell'ordine del testo:
 * nelle fatture lunghe l'ordine cambia e i totali finiscono sulla seconda pagina.
 * Nel dubbio si restituisce un errore: la fattura va inserita a mano.
 */

/** Testo con posizione in punti PDF (y cresce verso l'alto). */
export type PdfText = { page: number; x: number; y: number; text: string }

export type InvoicePdfData = {
  documentNumber: string
  documentDate:   string   // YYYY-MM-DD
  customerName:   string
  vatNumber:      string   // come scritto nel PDF, senza spazi
  netCents:       number
  vatCents:       number
  totalCents:     number
}

export type InvoicePdfResult = { ok: true; data: InvoicePdfData } | { ok: false; error: string }

const EURISKO_VAT = '08407400012'
const ROW_TOLERANCE = 4   // le righe del layout distano almeno 9 punti
const HEADER_X = 320      // il riquadro Totale/Numero/Data/Scadenza parte da qui

const fail = (error: string): InvoicePdfResult => ({ ok: false, error })

/** "€ 1.234,56" → 123456. null se il formato non è esattamente quello atteso. */
export function parseEuroCents(text: string): number | null {
  const m = text.trim().match(/^(-)?€?\s*(-)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})$/)
  if (!m) return null
  const cents = Number(m[3].replace(/\./g, '')) * 100 + Number(m[4])
  return m[1] || m[2] ? -cents : cents
}

/** "31-01-2026" → "2026-01-31". null se la data non esiste. */
export function parseItalianDate(text: string): string | null {
  const m = text.trim().match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/)
  if (!m) return null
  const iso = `${m[3]}-${m[2]}-${m[1]}`
  const d = new Date(iso + 'T00:00:00Z')
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null
}

const COUNTRY_PREFIX = /^(AT|BE|BG|CH|CY|CZ|DE|DK|EE|EL|ES|FI|FR|GB|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)(?=[0-9A-Z]{7,}$)/

function splitVat(vat: string): { country: string | null; code: string } {
  const clean = vat.toUpperCase().replace(/[^0-9A-Z]/g, '')
  const m = clean.match(COUNTRY_PREFIX)
  return m ? { country: m[1], code: clean.slice(2) } : { country: null, code: clean }
}

/** Confronta due partite IVA: il prefisso del Paese può mancare, ma se c'è in entrambe deve coincidere. */
export function sameVat(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = splitVat(a ?? ''), y = splitVat(b ?? '')
  if (!x.code || x.code !== y.code) return false
  return !x.country || !y.country || x.country === y.country
}

export function parseInvoicePdf(texts: PdfText[]): InvoicePdfResult {
  const items = texts.map((t) => ({ ...t, text: t.text.trim() })).filter((t) => t.text)
  if (items.length === 0) return fail('Il PDF non contiene testo leggibile (forse è una scansione).')

  const first = items.filter((t) => t.page === 1)
  const recipient = first.filter((t) => t.text === 'DESTINATARIO')
  const shipping  = first.filter((t) => t.text === 'SEDE DI SPEDIZIONE')
  if (recipient.length !== 1 || shipping.length !== 1 || !items.some((t) => t.text.includes(EURISKO_VAT))) {
    return fail('Formato non riconosciuto: non sembra una fattura Eurisko.')
  }
  const top = recipient[0].y, bottom = shipping[0].y

  // Tipo documento: è il titolo sopra "Totale", nel riquadro a destra
  const headerTotal = first.find((t) => t.text === 'Totale' && t.x >= HEADER_X && t.y < top)
  const title = headerTotal
    ? first.filter((t) => t.x >= HEADER_X && t.y > headerTotal.y + ROW_TOLERANCE).map((t) => t.text).join(' ')
    : ''
  if (/credito/i.test(title)) return fail('Nota di credito: da inserire a mano.')
  if (title !== 'Fattura') return fail(`Tipo documento non gestito${title ? ` ("${title.slice(0, 40)}")` : ''}: da inserire a mano.`)

  /** Testo a destra di un'etichetta, sulla stessa riga. null se l'etichetta manca o è ambigua. */
  const valueOf = (label: string, among: typeof items): string | null => {
    const labels = among.filter((t) => t.text === label)
    if (labels.length !== 1) return null
    const [l] = labels
    return among
      .filter((t) => t !== l && t.page === l.page && t.x > l.x && Math.abs(t.y - l.y) <= ROW_TOLERANCE)
      .sort((a, b) => a.x - b.x).map((t) => t.text).join(' ') || null
  }

  const header = first.filter((t) => t.x >= HEADER_X)
  const documentNumber = valueOf('Numero', header)
  if (!documentNumber || !/^\d[\w/.-]{0,29}$/.test(documentNumber)) return fail('Numero fattura non leggibile.')
  const documentDate = parseItalianDate(valueOf('Data', header) ?? '')
  if (!documentDate) return fail('Data fattura non leggibile.')

  // Riquadro destinatario: fra "DESTINATARIO" e "SEDE DI SPEDIZIONE", a sinistra
  const box = first
    .filter((t) => t.x < HEADER_X && t.y < top - ROW_TOLERANCE && t.y > bottom + ROW_TOLERANCE)
    .sort((a, b) => b.y - a.y || a.x - b.x)
  const customerName = box[0]?.text ?? ''
  const vats = box.map((t) => t.text.match(/^P\.\s?IVA:\s*(.*)$/i)?.[1].replace(/\s/g, '')).filter(Boolean) as string[]
  if (vats.length !== 1) return fail(`Partita IVA del cliente non presente nel PDF${customerName ? ` (${customerName})` : ''}.`)

  // Totali finali: "IMPONIBILE" è anche un'intestazione di tabella, si tiene la riga con un solo importo in €
  const amountOf = (label: string): number | null => {
    const found = items
      .filter((t) => t.text === label)
      .map((l) => items.filter((t) => t.page === l.page && t.x > l.x && Math.abs(t.y - l.y) <= ROW_TOLERANCE))
      .filter((row) => row.length === 1 && row[0].text.includes('€'))
    return found.length === 1 ? parseEuroCents(found[0][0].text) : null
  }
  const netCents = amountOf('IMPONIBILE'), vatCents = amountOf('TOTALE IVA'), totalCents = amountOf('TOTALE')
  const headerCents = parseEuroCents(valueOf('Totale', header) ?? '')
  if (netCents === null || vatCents === null || totalCents === null || headerCents === null) return fail('Importi non leggibili.')
  if (totalCents <= 0 || netCents <= 0 || vatCents < 0) return fail('Importi negativi o a zero: da inserire a mano.')
  if (netCents + vatCents !== totalCents || headerCents !== totalCents) return fail('Imponibile e IVA non corrispondono al totale.')

  return { ok: true, data: { documentNumber, documentDate, customerName, vatNumber: vats[0], netCents, vatCents, totalCents } }
}
