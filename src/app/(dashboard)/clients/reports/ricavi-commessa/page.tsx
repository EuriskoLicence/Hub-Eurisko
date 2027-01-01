import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { hasSection } from '@/lib/permissions/auth-helpers'
import { getRevenueReport, type FilterOption } from './actions'
import { parseRevenueFilters } from './params'
import { RevenueReportTable } from '@/components/clients/RevenueReportTable'
import { AlertTriangle, BarChart2, FileSpreadsheet, TrendingUp } from 'lucide-react'

export const metadata = { title: 'Report ricavi per commessa' }

type SP = Record<string, string | undefined>

const SELECT = 'rounded-lg border border-gray-200 px-3 py-2 text-base md:text-sm max-w-full focus:outline-none focus:ring-2 focus:ring-emerald-500'

function FilterSelect({ name, label, value, options, all = 'Tutti' }: {
  name: string; label: string; value: string | null; options: FilterOption[]; all?: string
}) {
  return (
    <div className="max-w-full">
      <label htmlFor={name} className="block text-xs font-medium text-gray-500 mb-1">{label}</label>
      <select id={name} name={name} defaultValue={value ?? ''} className={`${SELECT} md:max-w-[260px]`}>
        <option value="">{all}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </div>
  )
}

export default async function RicaviCommessaPage(props: { searchParams: Promise<SP> }) {
  const searchParams = await props.searchParams;
  const session = await auth()
  if (!session || !hasSection(session, 'INVOICES_VIEW')) redirect('/dashboard')

  const filters = parseRevenueFilters((k) => searchParams[k])
  const { rows, total, years, options, incompleteCount, hasForeign } = await getRevenueReport(filters)

  const exportParams = new URLSearchParams({ year: String(filters.year) })
  if (filters.responsibleId) exportParams.set('responsibleId', filters.responsibleId)
  if (filters.clientId)      exportParams.set('clientId',      filters.clientId)
  if (filters.projectId)     exportParams.set('projectId',     filters.projectId)
  if (filters.engagementId)  exportParams.set('engagementId',  filters.engagementId)
  if (filters.excludeTravel) exportParams.set('excludeTravel', '1')

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100">
          <TrendingUp className="h-5 w-5 text-emerald-600" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Report ricavi per commessa</h1>
          <p className="text-sm text-gray-500">
            Imponibile delle fatture registrate, per anno. Le posizioni ripartite contano nei rispettivi anni; le note credito in negativo.
          </p>
        </div>
      </div>

      <form method="get" className="rounded-xl border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label htmlFor="year" className="block text-xs font-medium text-gray-500 mb-1">
              Anno <span className="text-red-500">*</span>
            </label>
            <select id="year" name="year" defaultValue={filters.year} className={SELECT}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <FilterSelect name="responsibleId" label="Responsabile progetto" value={filters.responsibleId} options={options.responsibles} />
          <FilterSelect name="clientId"      label="Cliente"               value={filters.clientId}      options={options.clients} />
          <FilterSelect name="projectId"     label="Progetto"              value={filters.projectId}     options={options.projects} />
          <FilterSelect name="engagementId"  label="Commessa"              value={filters.engagementId}  options={options.engagements} all="Tutte" />
          <label className="flex items-center gap-2 pb-2 text-sm text-gray-700">
            <input type="checkbox" name="excludeTravel" value="1" defaultChecked={filters.excludeTravel}
              className="h-4 w-4 rounded border-gray-300 text-emerald-600" />
            Escludi rimborsi trasferte
          </label>
          <div className="flex items-center gap-2">
            <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              Filtra
            </button>
            <a href="/clients/reports/ricavi-commessa"
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50">
              Reimposta
            </a>
          </div>
        </div>
      </form>

      {(incompleteCount > 0 || hasForeign) && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <div className="space-y-1">
            {incompleteCount > 0 && (
              <p>
                {incompleteCount === 1 ? '1 fattura' : `${incompleteCount} fatture`} del {filters.year} senza posizioni o da quadrare:
                i ricavi possono essere incompleti.
              </p>
            )}
            {hasForeign && <p>Ci sono importi in divisa diversa da EUR: nei totali sono sommati senza conversione.</p>}
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 bg-white p-12 text-center">
          <BarChart2 className="mx-auto h-10 w-10 text-gray-200 mb-3" />
          <p className="text-sm text-gray-400">Nessun ricavo per i filtri selezionati.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-5 py-4">
            <span className="text-sm text-gray-500">
              Ricavi {filters.year} — {rows.filter((r) => r.engagement).length} commesse
              {filters.excludeTravel && ' · rimborsi trasferte esclusi'}
            </span>
            <div className="flex items-center gap-4">
              <span className="text-xl font-bold text-gray-900 tabular-nums">
                {new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(total)}
              </span>
              <a href={`/clients/reports/ricavi-commessa/export?${exportParams}`}
                className="flex items-center gap-2 rounded-lg bg-green-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-green-700">
                <FileSpreadsheet className="h-4 w-4" />
                Excel
              </a>
            </div>
          </div>
          <RevenueReportTable rows={rows} />
        </>
      )}
    </div>
  )
}
