import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { hasSection } from '@/lib/permissions/auth-helpers'
import { getSplitReport } from './actions'
import { CalendarRange, FileSpreadsheet } from 'lucide-react'

export const metadata = { title: 'Report ripartizioni posizioni fattura' }

type SP = { year?: string; billingClientId?: string; engagementId?: string }

const SELECT = 'rounded-lg border border-gray-200 px-3 py-2 text-base md:text-sm max-w-full md:max-w-[280px] focus:outline-none focus:ring-2 focus:ring-indigo-500'
const TH     = 'px-3 py-2.5 font-medium text-gray-600 whitespace-nowrap'

function fmt(n: number, currency = 'EUR') {
  return new Intl.NumberFormat('it-IT', { style: 'currency', currency }).format(n)
}
function fmtDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export default async function RipartizioniFatturePage(props: { searchParams: Promise<SP> }) {
  const searchParams = await props.searchParams;
  const session = await auth()
  if (!session || !hasSection(session, 'INVOICES_VIEW')) redirect('/dashboard')

  const year            = Number(searchParams.year) || null
  const billingClientId = searchParams.billingClientId || null
  const engagementId    = searchParams.engagementId    || null
  const { rows, years, yearTotals, total, options } = await getSplitReport({ year, billingClientId, engagementId })

  const exportParams = new URLSearchParams()
  if (year)            exportParams.set('year',            String(year))
  if (billingClientId) exportParams.set('billingClientId', billingClientId)
  if (engagementId)    exportParams.set('engagementId',    engagementId)

  const hasForeign = rows.some((r) => r.currency !== 'EUR')

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-100">
          <CalendarRange className="h-5 w-5 text-indigo-600" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Report ripartizioni posizioni fattura</h1>
          <p className="text-sm text-gray-500">Le posizioni fattura il cui importo è stato ripartito per anno. Le altre non compaiono.</p>
        </div>
      </div>

      <form method="get" className="rounded-xl border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label htmlFor="year" className="block text-xs font-medium text-gray-500 mb-1">Anno</label>
            <select id="year" name="year" defaultValue={year ?? ''} className={SELECT}>
              <option value="">Tutti</option>
              {options.years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="max-w-full">
            <label htmlFor="billingClientId" className="block text-xs font-medium text-gray-500 mb-1">Cliente fatturazione</label>
            <select id="billingClientId" name="billingClientId" defaultValue={billingClientId ?? ''} className={SELECT}>
              <option value="">Tutti</option>
              {options.clients.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </div>
          <div className="max-w-full">
            <label htmlFor="engagementId" className="block text-xs font-medium text-gray-500 mb-1">Commessa</label>
            <select id="engagementId" name="engagementId" defaultValue={engagementId ?? ''} className={SELECT}>
              <option value="">Tutte</option>
              {options.engagements.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
              Filtra
            </button>
            <a href="/clients/reports/ripartizioni-fatture"
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50">
              Reimposta
            </a>
          </div>
        </div>
      </form>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 bg-white p-12 text-center">
          <CalendarRange className="mx-auto h-10 w-10 text-gray-200 mb-3" />
          <p className="text-sm text-gray-400">
            {options.years.length === 0
              ? 'Nessuna posizione fattura è stata ancora ripartita per anno.'
              : 'Nessuna ripartizione per i filtri selezionati.'}
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-5 py-4">
            <span className="text-sm text-gray-500">
              {rows.length === 1 ? '1 posizione ripartita' : `${rows.length} posizioni ripartite`}
              {hasForeign && <span className="ml-2 text-amber-700">· nei totali le divise diverse da EUR sono sommate senza conversione</span>}
            </span>
            <a href={`/clients/reports/ripartizioni-fatture/export?${exportParams}`}
              className="flex items-center gap-2 rounded-lg bg-green-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-green-700">
              <FileSpreadsheet className="h-4 w-4" />
              Excel
            </a>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className={`${TH} text-left`}>Documento</th>
                  <th className={`${TH} text-left`}>Data</th>
                  <th className={`${TH} text-left`}>Cliente fatturazione</th>
                  <th className={`${TH} text-left`}>Commessa</th>
                  <th className={`${TH} text-left`}>Posizione</th>
                  <th className={`${TH} text-right`}>Importo</th>
                  {years.map((y) => <th key={y} className={`${TH} text-right ${y === year ? 'bg-indigo-50 text-indigo-700' : ''}`}>{y}</th>)}
                  <th className={`${TH} text-left`}>Ripartita da</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((r) => (
                  <tr key={r.lineId} className="hover:bg-gray-50">
                    <td className="px-3 py-2 whitespace-nowrap">
                      <Link href={`/clients/invoices/${r.invoiceId}`} className="font-medium text-blue-700 hover:underline">
                        {r.type === 'credit_note' ? 'Nota credito' : 'Fattura'} {r.documentNumber}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-gray-500 whitespace-nowrap">{fmtDate(r.documentDate)}</td>
                    <td className="px-3 py-2 text-gray-700 max-w-[160px] truncate" title={r.billingClientName}>{r.billingClientName}</td>
                    <td className="px-3 py-2 text-gray-700 max-w-[200px] truncate" title={r.engagement ? `${r.engagement.engagementName} (${r.engagement.compositeCode})` : undefined}>
                      {r.engagement ? r.engagement.engagementName : <span className="text-gray-400">Senza commessa</span>}
                    </td>
                    <td className="px-3 py-2 text-gray-700 max-w-[180px] truncate" title={r.description}>{r.lineNumber} — {r.description}</td>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap font-semibold text-gray-900">{fmt(r.amount, r.currency)}</td>
                    {years.map((y) => {
                      const share = r.shares.find((s) => s.year === y)
                      return (
                        <td key={y} className={`px-3 py-2 text-right tabular-nums whitespace-nowrap ${y === year ? 'bg-indigo-50/50' : ''} ${share && share.amount < 0 ? 'text-red-600' : 'text-gray-700'}`}>
                          {share ? fmt(share.amount, r.currency) : <span className="text-gray-300">—</span>}
                        </td>
                      )
                    })}
                    <td className="px-3 py-2 text-gray-500 whitespace-nowrap">{r.split!.byName}, {fmtDate(r.split!.at)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
                <tr>
                  <td className="px-3 py-2.5" colSpan={5}>Totale</td>
                  <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">{fmt(total)}</td>
                  {years.map((y) => <td key={y} className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">{fmt(yearTotals[y])}</td>)}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
