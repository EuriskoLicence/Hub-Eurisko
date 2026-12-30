import { describe, it, expect } from 'vitest'
import { normalizeSplits, validateSplits, yearShares, sameSplits, yearOf } from './invoice-years'

const DOC = '2026-11-30'

describe('yearShares', () => {
  it("senza ripartizione va tutto nell'anno del documento", () => {
    expect(yearShares(30000, DOC, [])).toEqual([{ year: 2026, amount: 30000 }])
  })

  it('con la ripartizione usa le quote', () => {
    const splits = [{ year: 2026, amount: 10000 }, { year: 2027, amount: 20000 }]
    expect(yearShares(30000, DOC, splits)).toEqual(splits)
  })

  it("usa l'anno scritto nella data, senza problemi di fuso orario a cavallo d'anno", () => {
    expect(yearOf('2026-01-01')).toBe(2026)
    expect(yearOf('2025-12-31')).toBe(2025)
  })
})

describe('normalizeSplits', () => {
  it("una sola quota sull'anno del documento equivale a nessuna ripartizione", () => {
    expect(normalizeSplits([{ year: 2026, amount: 30000 }], DOC)).toEqual([])
  })

  it('una sola quota su un altro anno resta (importo tutto spostato)', () => {
    expect(normalizeSplits([{ year: 2027, amount: 30000 }], DOC)).toEqual([{ year: 2027, amount: 30000 }])
  })

  it('ordina per anno e arrotonda ai centesimi', () => {
    expect(normalizeSplits([{ year: 2027, amount: 0.1 + 0.2 }, { year: 2026, amount: 1 }], DOC))
      .toEqual([{ year: 2026, amount: 1 }, { year: 2027, amount: 0.3 }])
  })
})

describe('validateSplits', () => {
  const ok = (amount: number, s: [number, number][]) =>
    validateSplits(amount, s.map(([year, a]) => ({ year, amount: a })), DOC)

  it('accetta nessuna ripartizione', () => {
    expect(ok(30000, [])).toBeNull()
  })

  it('accetta quote che sommano esattamente, anche con decimali', () => {
    expect(ok(30000, [[2026, 10000], [2027, 20000]])).toBeNull()
    expect(ok(100, [[2025, 33.33], [2026, 33.33], [2027, 33.34]])).toBeNull()
    expect(ok(0.3, [[2026, 0.1], [2027, 0.2]])).toBeNull()
  })

  it('rifiuta somme diverse anche di un solo centesimo', () => {
    expect(ok(100, [[2026, 33.33], [2027, 66.66]])).toMatch(/non corrisponde/)
  })

  it('rifiuta anni ripetuti, non interi o fuori intervallo', () => {
    expect(ok(100, [[2026, 50], [2026, 50]])).toBe("L'anno 2026 è indicato più volte.")
    expect(ok(100, [[2026.5, 100]])).toMatch(/Anno non valido/)
    expect(ok(100, [[2062, 100]])).toMatch(/Anno non valido/)
    expect(ok(100, [[NaN, 100]])).toMatch(/Anno non valido/)
  })

  it('rifiuta importi a zero, non numerici o di segno opposto', () => {
    expect(ok(100, [[2026, 100], [2027, 0]])).toMatch(/Importo mancante/)
    expect(ok(100, [[2026, NaN]])).toMatch(/Importo mancante/)
    expect(ok(100, [[2026, 150], [2027, -50]])).toMatch(/stesso segno/)
  })

  it('accetta quote negative su una posizione negativa (es. sconto)', () => {
    expect(ok(-100, [[2026, -40], [2027, -60]])).toBeNull()
  })
})

describe('sameSplits', () => {
  it("non dipende dall'ordine e confronta i centesimi", () => {
    expect(sameSplits([{ year: 2026, amount: 0.3 }, { year: 2027, amount: 1 }], [{ year: 2027, amount: 1 }, { year: 2026, amount: 0.1 + 0.2 }])).toBe(true)
  })

  it('riconosce importi, anni o numero di quote diversi', () => {
    const a = [{ year: 2026, amount: 10 }]
    expect(sameSplits(a, [{ year: 2026, amount: 10.01 }])).toBe(false)
    expect(sameSplits(a, [{ year: 2027, amount: 10 }])).toBe(false)
    expect(sameSplits(a, [])).toBe(false)
  })
})
