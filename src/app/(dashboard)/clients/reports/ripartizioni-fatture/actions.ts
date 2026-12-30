'use server'

import { auth } from '@/auth'
import { requireSection } from '@/lib/permissions/auth-helpers'
import { loadRevenueLines, sumAmounts, type RevenueLine } from '@/lib/invoice-revenue'

export type FilterOption = { id: string; label: string }

export type SplitReportFilters = {
  year:            number | null  // posizioni con una quota in quell'anno
  billingClientId: string | null
  engagementId:    string | null
}

export type SplitReport = {
  rows:       RevenueLine[]             // solo posizioni ripartite
  years:      number[]                  // anni delle quote nelle righe mostrate (colonne)
  yearTotals: Record<number, number>
  total:      number
  options:    { years: number[]; clients: FilterOption[]; engagements: FilterOption[] }
}

function toOptions(entries: [string, string][]): FilterOption[] {
  return Array.from(new Map(entries))
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

function yearsOf(lines: RevenueLine[]): number[] {
  return Array.from(new Set(lines.flatMap((l) => l.shares.map((s) => s.year)))).sort((a, b) => a - b)
}

export async function getSplitReport(filters: SplitReportFilters): Promise<SplitReport> {
  const session = await auth()
  requireSection(session, 'INVOICES_VIEW')

  const all  = (await loadRevenueLines()).filter((l) => l.split !== null)
  const rows = all.filter((l) =>
    (!filters.year            || l.shares.some((s) => s.year === filters.year)) &&
    (!filters.billingClientId || l.billingClientId === filters.billingClientId) &&
    (!filters.engagementId    || l.engagement?.engagementId === filters.engagementId),
  )

  const years = yearsOf(rows)
  return {
    rows,
    years,
    yearTotals: Object.fromEntries(years.map((y) => [
      y,
      sumAmounts(rows.flatMap((l) => l.shares.filter((s) => s.year === y).map((s) => s.amount))),
    ])),
    total: sumAmounts(rows.map((l) => l.amount)),
    options: {
      years:       yearsOf(all),
      clients:     toOptions(all.map((l) => [l.billingClientId, l.billingClientName])),
      engagements: toOptions(all.flatMap((l): [string, string][] =>
        l.engagement ? [[l.engagement.engagementId, `${l.engagement.engagementName} (${l.engagement.compositeCode})`]] : [])),
    },
  }
}
