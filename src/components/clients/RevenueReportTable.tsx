'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CalendarRange, ChevronDown, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { RevenueReportRow } from '@/app/(dashboard)/clients/reports/ricavi-commessa/actions'

const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' })

function fmt(n: number, currency = 'EUR') {
  return currency === 'EUR' ? eur.format(n) : new Intl.NumberFormat('it-IT', { style: 'currency', currency }).format(n)
}
function fmtDate(iso: string) {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}
function sum(rows: RevenueReportRow[]) {
  return rows.reduce((t, r) => t + Math.round(r.revenue * 100), 0) / 100
}
/** Raggruppa mantenendo l'ordine delle righe (già ordinate dal server). */
function groupBy(rows: RevenueReportRow[], key: (r: RevenueReportRow) => string): RevenueReportRow[][] {
  const map = new Map<string, RevenueReportRow[]>()
  for (const r of rows) {
    const k = key(r)
    if (!map.has(k)) map.set(k, [])
    map.get(k)!.push(r)
  }
  return Array.from(map.values())
}

function Amount({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn('shrink-0 w-32 text-right tabular-nums text-sm', value < 0 && 'text-red-600', className)}>
      {fmt(value)}
    </div>
  )
}

export function RevenueReportTable({ rows }: { rows: RevenueReportRow[] }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
      <div className="flex justify-between gap-4 px-5 py-3 bg-gray-50 border-b border-gray-200 text-xs font-semibold uppercase tracking-wide text-gray-400">
        <span>Cliente / Progetto / Commessa</span>
        <span>Ricavi</span>
      </div>

      {groupBy(rows, (r) => r.engagement?.clientId ?? '').map((clientRows) => {
        const client = clientRows[0].engagement
        return (
          <div key={client?.clientId ?? 'none'} className="border-b border-gray-100 last:border-0">
            <div className="flex justify-between gap-4 px-5 py-3 bg-gray-50/50">
              <div className="min-w-0 font-semibold text-gray-800 text-sm">{client?.clientName ?? 'Senza commessa'}</div>
              <Amount value={sum(clientRows)} className="font-semibold text-gray-900" />
            </div>

            {groupBy(clientRows, (r) => r.engagement?.projectId ?? '').map((projectRows) => {
              const project = projectRows[0].engagement
              return (
                <div key={project?.projectId ?? 'none'}>
                  {project && (
                    <div className="flex justify-between gap-4 px-5 py-2.5 border-t border-gray-50">
                      <div className="min-w-0 sm:pl-4 text-sm text-gray-700 font-medium">
                        {project.projectName}
                        {project.responsibleName && (
                          <span className="ml-2 text-xs text-gray-400 font-normal">— resp. {project.responsibleName}</span>
                        )}
                      </div>
                      <Amount value={sum(projectRows)} className="text-gray-700" />
                    </div>
                  )}

                  {projectRows.map((r) => {
                    const id     = r.engagement?.engagementId ?? 'none'
                    const isOpen = expanded.has(id)
                    return (
                      <div key={id}>
                        <button
                          type="button"
                          onClick={() => toggle(id)}
                          aria-expanded={isOpen}
                          className="w-full flex justify-between gap-4 px-5 py-2 border-t border-gray-50 text-left hover:bg-gray-50 transition-colors"
                        >
                          <span className="min-w-0 sm:pl-8 flex items-start gap-2 text-sm text-gray-600">
                            {isOpen
                              ? <ChevronDown  className="h-3.5 w-3.5 mt-0.5 text-gray-400 shrink-0" />
                              : <ChevronRight className="h-3.5 w-3.5 mt-0.5 text-gray-400 shrink-0" />}
                            <span>
                              {r.engagement?.engagementName ?? 'Posizioni non riferite a un OdA'}
                              {r.engagement && <span className="ml-2 text-xs text-gray-400 font-mono">{r.engagement.compositeCode}</span>}
                            </span>
                          </span>
                          <Amount value={r.revenue} className="text-gray-600" />
                        </button>

                        {isOpen && (
                          <div className="border-t border-gray-50 bg-blue-50/30 divide-y divide-blue-50">
                            {r.details.map((d) => (
                              <div key={d.lineId} className="flex justify-between gap-4 px-5 py-1.5 text-xs text-gray-500">
                                <div className="min-w-0 sm:pl-14">
                                  <Link href={`/clients/invoices/${d.invoiceId}`} className="font-medium text-blue-700 hover:underline">
                                    {d.type === 'credit_note' ? 'Nota credito' : 'Fattura'} {d.documentNumber}
                                  </Link>
                                  {' '}del {fmtDate(d.documentDate)} · {d.billingClientName} · pos. {d.lineNumber} — {d.description}
                                  {d.isTravel && (
                                    <span className="ml-1.5 rounded bg-teal-50 border border-teal-200 px-1 text-[10px] text-teal-700">rimb. trasferte</span>
                                  )}
                                </div>
                                <div className="shrink-0 w-32 text-right tabular-nums">
                                  <span className={d.yearAmount < 0 ? 'text-red-600' : 'text-gray-600'}>{fmt(d.yearAmount, d.currency)}</span>
                                  {d.split && (
                                    <div className="flex items-center justify-end gap-1 text-[10px] text-indigo-600" title="Posizione ripartita su più anni">
                                      <CalendarRange className="h-2.5 w-2.5" />di {fmt(d.amount, d.currency)}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
