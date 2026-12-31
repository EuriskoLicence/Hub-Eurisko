import { describe, it, expect } from 'vitest'
import { parseEuroCents, parseInvoicePdf, parseItalianDate, sameVat, type PdfText } from './invoice-pdf'

/** Fattura inventata con lo stesso layout del gestionale. */
function sample(o: { title?: string; number?: string; date?: string; vat?: string | null; total?: string; net?: string; tax?: string; footer?: string; totalsPage?: number } = {}): PdfText[] {
  const p = o.totalsPage ?? 1
  const t = (page: number, x: number, y: number, text: string): PdfText => ({ page, x, y, text })
  return [
    // totali per primi: l'ordine nel file non deve contare
    t(p, 384, 420, 'IMPONIBILE'), t(p, 489, 420, o.net ?? '€ 1.000,00'),
    t(p, 382, 404, 'TOTALE IVA'), t(p, 489, 404, o.tax ?? '€ 220,00'),
    t(p, 478, 376, o.total ?? '€ 1.220,00'), t(p, 402, 377, 'TOTALE'),
    t(1, 38, 727, 'DESTINATARIO'), t(1, 327, 709, o.title ?? 'Fattura'),
    t(1, 38, 709, 'CLIENTE DI PROVA SRL'), t(1, 38, 695, 'VIA INVENTATA 1'),
    ...(o.vat === null ? [t(1, 38, 666, 'C.F:AAAAAA00A00A000A')] : [t(1, 38, 666, `P.IVA:${o.vat ?? '01234567890'}`), t(1, 136, 666, 'C.F:01234567890')]),
    t(1, 327, 688, 'Totale'), t(1, 384, 687, o.total ?? '€ 1.220,00'),
    t(1, 327, 668, 'Numero'), t(1, 384, 667, o.number ?? '12'),
    t(1, 327, 651, 'Data'), t(1, 384, 650, o.date ?? '31-01-2026'),
    t(1, 39, 643, 'SEDE DI SPEDIZIONE'), t(1, 327, 633, 'Scadenza'), t(1, 384, 633, '10-02-2026 - € 1.220,00'),
    t(1, 365, 475, 'IMPONIBILE'), t(1, 432, 475, '%'), t(1, 501, 475, 'IMPORTO'),
    t(1, 88, 41, o.footer ?? 'EURISKO SRL P.I. e C.F.: 08407400012'),
  ]
}
const errorOf = (o: Parameters<typeof sample>[0]) => { const r = parseInvoicePdf(sample(o)); return r.ok ? null : r.error }

describe('parseInvoicePdf', () => {
  it('legge tutti i campi', () => {
    expect(parseInvoicePdf(sample())).toEqual({ ok: true, data: {
      documentNumber: '12', documentDate: '2026-01-31', customerName: 'CLIENTE DI PROVA SRL',
      vatNumber: '01234567890', netCents: 100000, vatCents: 22000, totalCents: 122000,
    } })
  })
  it('legge i totali anche sulla seconda pagina', () => expect(parseInvoicePdf(sample({ totalsPage: 2 })).ok).toBe(true))
  it('accetta IVA a zero', () => expect(errorOf({ tax: '€ 0,00', total: '€ 1.000,00' })).toBeNull())
  it('blocca le note di credito', () => expect(errorOf({ title: 'Nota di credito' })).toMatch(/Nota di credito/))
  it('blocca altri tipi di documento', () => expect(errorOf({ title: 'Preventivo' })).toMatch(/non gestito/))
  it('blocca importi negativi', () => expect(errorOf({ net: '€ -1.000,00', tax: '€ -220,00', total: '€ -1.220,00' })).toMatch(/negativi/))
  it('blocca importi che non quadrano', () => expect(errorOf({ tax: '€ 220,01' })).toMatch(/non corrispondono/))
  it('blocca data inesistente e numero mancante', () => {
    expect(errorOf({ date: '31-02-2026' })).toMatch(/Data/)
    expect(errorOf({ number: ' ' })).toMatch(/Numero/)
  })
  it('blocca chi non ha partita IVA', () => expect(errorOf({ vat: null })).toMatch(/Partita IVA/))
  it('blocca documenti di altri e PDF senza testo', () => {
    expect(errorOf({ footer: 'ALTRA AZIENDA SRL' })).toMatch(/non riconosciuto/)
    expect(parseInvoicePdf([])).toMatchObject({ ok: false })
  })
})

describe('formati', () => {
  it('importi', () => {
    expect(parseEuroCents('€ 1.234.567,89')).toBe(123456789)
    expect(parseEuroCents('€ -5,00')).toBe(-500)
    for (const bad of ['1,234.56', '12.34,00', '10', '']) expect(parseEuroCents(bad)).toBeNull()
  })
  it('date', () => {
    expect(parseItalianDate('01/12/2026')).toBe('2026-12-01')
    expect(parseItalianDate('2026-12-01')).toBeNull()
  })
  it('partite IVA', () => {
    expect(sameVat('IT01234567890', '01234567890')).toBe(true)
    expect(sameVat('IT 01234567890 ', '01234567890')).toBe(true)
    expect(sameVat('DE123456789', 'GB123456789')).toBe(false)
    expect(sameVat('IT01234567890', '01234567891')).toBe(false)
    expect(sameVat(null, null)).toBe(false)
    expect(sameVat('XXX', '')).toBe(false)
  })
})
