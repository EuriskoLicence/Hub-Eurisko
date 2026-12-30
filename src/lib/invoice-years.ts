/**
 * Ripartizione dell'importo di una posizione fattura su più anni (tabella invoice_line_years).
 * Modulo plain (nessun accesso al DB): usato da griglia, server actions, report e test.
 *
 * Senza ripartizione l'importo va tutto nell'anno della data documento.
 * I confronti sono in centesimi, per evitare gli errori di arrotondamento dei decimali.
 */

export type YearSplit = { year: number; amount: number }

/** Distanza massima dall'anno del documento: intercetta gli errori di battitura (es. 2062). */
export const MAX_YEAR_DISTANCE = 10

export function toCents(n: number): number {
  return Math.round(n * 100)
}

/** Anno di una data YYYY-MM-DD. */
export function yearOf(isoDate: string): number {
  return Number(isoDate.slice(0, 4))
}

/**
 * Forma da salvare: importi a 2 decimali, anni in ordine. Una sola quota sull'anno del
 * documento equivale a nessuna ripartizione → [] (così segue la data se viene cambiata).
 */
export function normalizeSplits(splits: YearSplit[], documentDate: string): YearSplit[] {
  const sorted = splits
    .map((s) => ({ year: s.year, amount: toCents(s.amount) / 100 }))
    .sort((a, b) => a.year - b.year)
  return sorted.length === 1 && sorted[0].year === yearOf(documentDate) ? [] : sorted
}

/** Messaggio di errore, oppure null se la ripartizione è valida. [] è sempre valida. */
export function validateSplits(lineAmount: number, splits: YearSplit[], documentDate: string): string | null {
  if (splits.length === 0) return null

  const docYear = yearOf(documentDate)
  const seen    = new Set<number>()
  for (const s of splits) {
    if (!Number.isInteger(s.year) || Math.abs(s.year - docYear) > MAX_YEAR_DISTANCE) {
      return `Anno non valido: indicane uno tra ${docYear - MAX_YEAR_DISTANCE} e ${docYear + MAX_YEAR_DISTANCE}.`
    }
    if (seen.has(s.year)) return `L'anno ${s.year} è indicato più volte.`
    seen.add(s.year)

    if (!isFinite(s.amount) || toCents(s.amount) === 0) return `Importo mancante per l'anno ${s.year}.`
    if (Math.sign(s.amount) !== Math.sign(lineAmount)) {
      return `L'importo dell'anno ${s.year} deve avere lo stesso segno dell'importo della posizione.`
    }
  }

  const sum = splits.reduce((t, s) => t + toCents(s.amount), 0)
  if (sum !== toCents(lineAmount)) {
    return `La somma degli anni (€${(sum / 100).toFixed(2)}) non corrisponde all'importo della posizione (€${lineAmount.toFixed(2)}).`
  }
  return null
}

/** Quote per anno di una posizione: la ripartizione se c'è, altrimenti tutto sull'anno del documento. */
export function yearShares(lineAmount: number, documentDate: string, splits: YearSplit[]): YearSplit[] {
  return splits.length > 0 ? splits : [{ year: yearOf(documentDate), amount: lineAmount }]
}

export function sameSplits(a: YearSplit[], b: YearSplit[]): boolean {
  if (a.length !== b.length) return false
  const byYear = new Map(a.map((s) => [s.year, toCents(s.amount)]))
  return b.every((s) => byYear.get(s.year) === toCents(s.amount))
}
