/**
 * Regole delle categorie di spesa "a giornata" (es. DIARIA): l'utente indica solo
 * i giorni, l'importo è fisso e dipende dalla data.
 * Modulo plain (nessun accesso al DB): usato dalle server actions e dai test.
 */

export type DayRate = {
  validFrom: string  // YYYY-MM-DD
  amount:    string
}

/**
 * Importo in vigore alla data: quello con `validFrom` più recente <= data.
 * null se nessun importo è ancora in vigore. Le date ISO si confrontano come stringhe.
 */
export function rateForDate(rates: DayRate[], isoDate: string): string | null {
  let best: DayRate | null = null
  for (const r of rates) {
    if (r.validFrom <= isoDate && (best === null || r.validFrom > best.validFrom)) best = r
  }
  return best?.amount ?? null
}

/** Giorni presenti più di una volta (max una diaria al giorno, anche su commesse diverse). */
export function findDuplicateDays(days: number[]): number[] {
  const seen = new Set<number>()
  const dup  = new Set<number>()
  for (const d of days) {
    if (seen.has(d)) dup.add(d)
    seen.add(d)
  }
  return Array.from(dup).sort((a, b) => a - b)
}

/** YYYY-MM-DD da anno/mese/giorno. */
export function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** True se la stringa è una data di calendario reale in formato YYYY-MM-DD. */
export function isValidIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

/** "01/12/2026" da "2026-12-01". */
export function fmtItDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

type AmountLine = {
  categoryId:   string
  day:          number
  amount:       string
  currency:     string
  exchangeRate: string
  amountEur:    string
  kmDistance:   string | null
}

/**
 * Sostituisce l'importo delle righe a giornata con quello in vigore alla data:
 * l'importo arrivato dal client è ignorato. Le altre righe restano identiche.
 * Errore se un giorno è indicato più volte (anche su commesse diverse) o se manca l'importo.
 *
 * @param dayCategories categorie a giornata: id → label (per i messaggi)
 */
export function applyDayRates<T extends AmountLine>(
  lines:         T[],
  dayCategories: Map<string, string>,
  rates:         Map<string, DayRate[]>,
  year:          number,
  month:         number,
): { ok: true; lines: T[] } | { ok: false; error: string } {
  const dayLines   = lines.filter((l) => dayCategories.has(l.categoryId))
  const duplicates = findDuplicateDays(dayLines.map((l) => l.day))
  if (duplicates.length > 0) {
    const label = dayCategories.get(dayLines.find((l) => l.day === duplicates[0])!.categoryId)
    const list  = duplicates.map((d) => fmtItDate(toIsoDate(year, month, d))).join(', ')
    return { ok: false, error: `«${label}»: si può indicare una sola volta per giorno (${list}).` }
  }

  const resolved: T[] = []
  for (const l of lines) {
    const label = dayCategories.get(l.categoryId)
    if (label === undefined) { resolved.push(l); continue }

    const isoDate = toIsoDate(year, month, l.day)
    const rate    = rateForDate(rates.get(l.categoryId) ?? [], isoDate)
    if (!rate) {
      return {
        ok: false,
        error: `«${label}»: importo non impostato per il ${fmtItDate(isoDate)}. Contatta l'amministratore.`,
      }
    }
    resolved.push({ ...l, amount: rate, currency: 'EUR', exchangeRate: '1', amountEur: rate, kmDistance: null })
  }
  return { ok: true, lines: resolved }
}
