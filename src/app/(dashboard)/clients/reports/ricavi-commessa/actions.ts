'use server'

import { auth } from '@/auth'
import { requireSection } from '@/lib/permissions/auth-helpers'
import {
  loadRevenueLines, countIncompleteInvoices, sumAmounts,
  type RevenueEngagement, type RevenueLine,
} from '@/lib/invoice-revenue'

export type FilterOption = { id: string; label: string }

export type RevenueReportFilters = {
  year:          number   // obbligatorio: il report mostra un anno alla volta
  responsibleId: string | null
  clientId:      string | null
  projectId:     string | null
  engagementId:  string | null
  excludeTravel: boolean
}

/** Quota dell'anno di una posizione fattura. */
export type RevenueDetail = Omit<RevenueLine, 'engagement' | 'shares'> & {
  yearAmount: number
}

export type RevenueReportRow = {
  engagement: RevenueEngagement | null  // null = posizioni senza OdA, quindi senza commessa
  revenue:    number
  details:    RevenueDetail[]
}

export type RevenueReport = {
  rows:            RevenueReportRow[]
  total:           number
  years:           number[]   // anni con ricavi (anche futuri, da ripartizione) + anno corrente
  options: {
    responsibles: FilterOption[]
    clients:      FilterOption[]
    projects:     FilterOption[]
    engagements:  FilterOption[]
  }
  incompleteCount: number     // fatture dell'anno senza posizioni o non quadrate
  hasForeign:      boolean    // nel risultato ci sono importi in divisa diversa da EUR
}

function toOptions(entries: [string, string][]): FilterOption[] {
  return Array.from(new Map(entries))
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

export async function getRevenueReport(filters: RevenueReportFilters): Promise<RevenueReport> {
  const session = await auth()
  requireSection(session, 'INVOICES_VIEW')

  const { year, responsibleId, clientId, projectId, engagementId, excludeTravel } = filters
  const [lines, incompleteCount] = await Promise.all([loadRevenueLines(), countIncompleteInvoices(year)])

  const byEngagement = new Map<string, RevenueReportRow>()
  let hasForeign = false

  for (const l of lines) {
    const share = l.shares.find((s) => s.year === year)
    const e     = l.engagement
    if (!share)                                            continue
    if (excludeTravel && l.isTravel)                       continue
    if (responsibleId && e?.responsibleId !== responsibleId) continue
    if (clientId      && e?.clientId      !== clientId)      continue
    if (projectId     && e?.projectId     !== projectId)     continue
    if (engagementId  && e?.engagementId  !== engagementId)  continue

    const key = e?.engagementId ?? ''
    if (!byEngagement.has(key)) byEngagement.set(key, { engagement: e, revenue: 0, details: [] })
    const { engagement: _e, shares: _s, ...line } = l
    byEngagement.get(key)!.details.push({ ...line, yearAmount: share.amount })
    if (l.currency !== 'EUR') hasForeign = true
  }

  const rows = Array.from(byEngagement.values())
    .map((r) => ({ ...r, revenue: sumAmounts(r.details.map((d) => d.yearAmount)) }))
    // «Senza commessa» in fondo
    .sort((a, b) =>
      Number(!a.engagement) - Number(!b.engagement) ||
      (a.engagement?.clientName     ?? '').localeCompare(b.engagement?.clientName     ?? '') ||
      (a.engagement?.projectName    ?? '').localeCompare(b.engagement?.projectName    ?? '') ||
      (a.engagement?.engagementName ?? '').localeCompare(b.engagement?.engagementName ?? '')
    )

  // Filtri: tutto ciò che ha ricavi, anche se oggi scaduto o non attivo
  const engs  = lines.map((l) => l.engagement).filter((e): e is RevenueEngagement => e !== null)
  const years = new Set(lines.flatMap((l) => l.shares.map((s) => s.year)))
  years.add(new Date().getFullYear())
  years.add(year)

  return {
    rows,
    total: sumAmounts(rows.map((r) => r.revenue)),
    years: Array.from(years).sort((a, b) => b - a),
    options: {
      responsibles: toOptions(engs.map((e) => [e.responsibleId, e.responsibleName])),
      clients:      toOptions(engs.map((e) => [e.clientId, e.clientName])),
      projects:     toOptions(engs.filter((e) => !clientId || e.clientId === clientId).map((e) => [e.projectId, e.projectName])),
      engagements:  toOptions(engs
        .filter((e) => (!clientId || e.clientId === clientId) && (!projectId || e.projectId === projectId))
        .map((e) => [e.engagementId, `${e.engagementName} (${e.compositeCode})`])),
    },
    incompleteCount,
    hasForeign,
  }
}
