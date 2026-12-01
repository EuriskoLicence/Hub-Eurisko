import { describe, it, expect } from 'vitest'
import { rateForDate, findDuplicateDays, toIsoDate, isValidIsoDate, applyDayRates } from './day-rates'

const RATES = [
  { validFrom: '2027-01-15', amount: '50.00' },
  { validFrom: '2026-01-01', amount: '46.48' },
]

describe('rateForDate', () => {
  it('restituisce null se non ci sono importi', () => {
    expect(rateForDate([], '2026-12-01')).toBeNull()
  })

  it('restituisce null prima della prima decorrenza', () => {
    expect(rateForDate(RATES, '2025-12-31')).toBeNull()
  })

  it("vale dal giorno esatto di decorrenza", () => {
    expect(rateForDate(RATES, '2026-01-01')).toBe('46.48')
    expect(rateForDate(RATES, '2027-01-15')).toBe('50.00')
  })

  it("usa l'importo in vigore alla data, anche con cambio a metà mese", () => {
    expect(rateForDate(RATES, '2027-01-14')).toBe('46.48')
    expect(rateForDate(RATES, '2027-01-16')).toBe('50.00')
  })

  it("non dipende dall'ordine degli importi", () => {
    expect(rateForDate([...RATES].reverse(), '2027-02-01')).toBe('50.00')
  })
})

describe('findDuplicateDays', () => {
  it('nessun duplicato', () => {
    expect(findDuplicateDays([1, 2, 3])).toEqual([])
  })

  it('segnala una sola volta i giorni ripetuti, in ordine', () => {
    expect(findDuplicateDays([9, 4, 9, 4, 9, 1])).toEqual([4, 9])
  })
})

describe('date', () => {
  it('toIsoDate aggiunge gli zeri', () => {
    expect(toIsoDate(2026, 3, 7)).toBe('2026-03-07')
  })

  it('isValidIsoDate rifiuta formati e date inesistenti', () => {
    expect(isValidIsoDate('2026-12-01')).toBe(true)
    expect(isValidIsoDate('2028-02-29')).toBe(true)
    expect(isValidIsoDate('2026-02-30')).toBe(false)
    expect(isValidIsoDate('01/12/2026')).toBe(false)
    expect(isValidIsoDate('')).toBe(false)
  })
})

describe('applyDayRates', () => {
  const CATS  = new Map([['diaria', 'Indennità giornaliera']])
  const BYCAT = new Map([['diaria', RATES]])
  const line = (categoryId: string, day: number, amountEur: string, engagementId = 'A') => ({
    categoryId, engagementId, day,
    amount: amountEur, currency: 'EUR', exchangeRate: '1', amountEur, kmDistance: null as string | null,
  })

  it("ignora l'importo, la divisa e il cambio inviati dal client", () => {
    const tampered = { ...line('diaria', 3, '9999.00'), currency: 'USD', exchangeRate: '0.01', kmDistance: '500' }
    const res = applyDayRates([tampered], CATS, BYCAT, 2026, 12)
    expect(res).toEqual({
      ok: true,
      lines: [{ ...tampered, amount: '46.48', currency: 'EUR', exchangeRate: '1', amountEur: '46.48', kmDistance: null }],
    })
  })

  it('non tocca le altre categorie (nemmeno con più righe nello stesso giorno)', () => {
    const others = [line('cena', 3, '20.00', 'A'), line('cena', 3, '15.50', 'B')]
    expect(applyDayRates(others, CATS, BYCAT, 2026, 12)).toEqual({ ok: true, lines: others })
  })

  it('applica due importi diversi se cambiano a metà mese', () => {
    const res = applyDayRates([line('diaria', 14, '0'), line('diaria', 15, '0')], CATS, BYCAT, 2027, 1)
    expect(res.ok && res.lines.map((l) => l.amountEur)).toEqual(['46.48', '50.00'])
  })

  it('rifiuta due diarie nello stesso giorno su commesse diverse', () => {
    const res = applyDayRates([line('diaria', 3, '46.48', 'A'), line('diaria', 3, '46.48', 'B')], CATS, BYCAT, 2026, 12)
    expect(res).toEqual({ ok: false, error: '«Indennità giornaliera»: si può indicare una sola volta per giorno (03/12/2026).' })
  })

  it("rifiuta le date senza importo in vigore", () => {
    const res = applyDayRates([line('diaria', 31, '46.48')], CATS, BYCAT, 2025, 12)
    expect(res).toEqual({ ok: false, error: "«Indennità giornaliera»: importo non impostato per il 31/12/2025. Contatta l'amministratore." })
  })
})
