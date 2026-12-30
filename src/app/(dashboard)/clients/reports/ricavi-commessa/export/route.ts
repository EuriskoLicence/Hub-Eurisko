import { NextRequest, NextResponse } from 'next/server'
import * as XLSX from 'xlsx-js-style'
import { auth } from '@/auth'
import { hasSection } from '@/lib/permissions/auth-helpers'
import { getRevenueReport } from '../actions'
import { parseRevenueFilters } from '../params'

type Cell = string | number

const HEADER_STYLE = {
  font:      { bold: true, color: { rgb: 'FFFFFF' } },
  fill:      { fgColor: { rgb: '047857' } },
  alignment: { horizontal: 'center' },
}
const TOTAL_STYLE = { font: { bold: true }, fill: { fgColor: { rgb: 'F3F4F6' } } }

/** Foglio con intestazione, riga totali in fondo e colonne importo in euro. */
function buildSheet(headers: string[], rows: Cell[][], totals: Cell[], widths: number[], eurHeaders: string[]) {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows, totals])
  const eurCols = eurHeaders.map((h) => headers.indexOf(h))
  headers.forEach((_, c) => {
    const head  = ws[XLSX.utils.encode_cell({ r: 0, c })]
    const total = ws[XLSX.utils.encode_cell({ r: rows.length + 1, c })]
    if (head)  head.s  = HEADER_STYLE
    if (total) total.s = TOTAL_STYLE
  })
  for (let r = 1; r <= rows.length + 1; r++) {
    for (const c of eurCols) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })]
      if (cell && typeof cell.v === 'number') cell.z = '#,##0.00 "€"'
    }
  }
  ws['!cols'] = widths.map((wch) => ({ wch }))
  return ws
}

function fmtDate(iso: string) {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session || !hasSection(session, 'INVOICES_VIEW')) {
    return new NextResponse('Non autorizzato', { status: 401 })
  }

  const filters = parseRevenueFilters((k) => req.nextUrl.searchParams.get(k))
  const { rows, total } = await getRevenueReport(filters)
  const yearHeader = `Ricavi ${filters.year}`

  const summary = buildSheet(
    ['Cliente', 'Progetto', 'Responsabile progetto', 'Commessa', 'Codice', yearHeader],
    rows.map((r) => [
      r.engagement?.clientName      ?? 'Senza commessa',
      r.engagement?.projectName     ?? '',
      r.engagement?.responsibleName ?? '',
      r.engagement?.engagementName  ?? 'Posizioni non riferite a un OdA',
      r.engagement?.compositeCode   ?? '',
      r.revenue,
    ]),
    ['Totale', '', '', '', '', total],
    [30, 35, 26, 40, 16, 18],
    [yearHeader],
  )

  const detail = buildSheet(
    ['Cliente', 'Progetto', 'Commessa', 'Codice', 'Tipo', 'N. documento', 'Data documento', 'Cliente fatturazione',
     'N. posizione', 'Testo posizione', 'Rimborso trasferte', 'Divisa', 'Importo posizione', 'Ripartita', yearHeader],
    rows.flatMap((r) => r.details.map((d) => [
      r.engagement?.clientName     ?? 'Senza commessa',
      r.engagement?.projectName    ?? '',
      r.engagement?.engagementName ?? '',
      r.engagement?.compositeCode  ?? '',
      d.type === 'credit_note' ? 'Nota credito' : 'Fattura',
      d.documentNumber,
      fmtDate(d.documentDate),
      d.billingClientName,
      d.lineNumber,
      d.description,
      d.isTravel ? 'Sì' : 'No',
      d.currency,
      d.amount,
      d.split ? 'Sì' : 'No',
      d.yearAmount,
    ])),
    // «Importo posizione» non si totalizza: per le posizioni ripartite comprende altri anni
    ['Totale', '', '', '', '', '', '', '', '', '', '', '', '', '', total],
    [30, 35, 40, 16, 13, 14, 15, 30, 12, 40, 18, 8, 18, 10, 18],
    ['Importo posizione', yearHeader],
  )

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, summary, 'Ricavi per commessa')
  XLSX.utils.book_append_sheet(wb, detail,  'Dettaglio fatture')
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type':        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="ricavi-commessa-${filters.year}.xlsx"`,
    },
  })
}
