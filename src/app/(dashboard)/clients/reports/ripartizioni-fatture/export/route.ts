import { NextRequest, NextResponse } from 'next/server'
import * as XLSX from 'xlsx-js-style'
import { auth } from '@/auth'
import { hasSection } from '@/lib/permissions/auth-helpers'
import { getSplitReport } from '../actions'

function fmtDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session || !hasSection(session, 'INVOICES_VIEW')) {
    return new NextResponse('Non autorizzato', { status: 401 })
  }

  const { searchParams } = req.nextUrl
  const { rows, years, yearTotals, total } = await getSplitReport({
    year:            Number(searchParams.get('year')) || null,
    billingClientId: searchParams.get('billingClientId') || null,
    engagementId:    searchParams.get('engagementId')    || null,
  })

  const headers = [
    'Tipo', 'N. documento', 'Data documento', 'Cliente fatturazione', 'Commessa', 'Codice', 'N. posizione', 'Testo posizione', 'Divisa',
    'Importo posizione', ...years.map(String), 'Ripartita da', 'Ripartita il',
  ]
  const FIRST_AMOUNT = headers.indexOf('Importo posizione')

  const dataRows: (string | number)[][] = rows.map((r) => [
    r.type === 'credit_note' ? 'Nota credito' : 'Fattura',
    r.documentNumber,
    fmtDate(r.documentDate),
    r.billingClientName,
    r.engagement?.engagementName ?? 'Senza commessa',
    r.engagement?.compositeCode  ?? '',
    r.lineNumber,
    r.description,
    r.currency,
    r.amount,
    ...years.map((y) => r.shares.find((s) => s.year === y)?.amount ?? ''),
    r.split!.byName,
    fmtDate(r.split!.at),
  ])
  const totals = ['Totale', '', '', '', '', '', '', '', '', total, ...years.map((y) => yearTotals[y]), '', '']

  const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows, totals])
  headers.forEach((_, c) => {
    const head = ws[XLSX.utils.encode_cell({ r: 0, c })]
    const last = ws[XLSX.utils.encode_cell({ r: dataRows.length + 1, c })]
    if (head) head.s = {
      font:      { bold: true, color: { rgb: 'FFFFFF' } },
      fill:      { fgColor: { rgb: '4F46E5' } },
      alignment: { horizontal: 'center' },
    }
    if (last) last.s = { font: { bold: true }, fill: { fgColor: { rgb: 'F3F4F6' } } }
  })
  // Colonne importo: posizione + una per anno
  for (let r = 1; r <= dataRows.length + 1; r++) {
    for (let c = FIRST_AMOUNT; c <= FIRST_AMOUNT + years.length; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })]
      if (cell && typeof cell.v === 'number') cell.z = '#,##0.00'
    }
  }
  ws['!cols'] = [13, 14, 15, 30, 40, 16, 12, 40, 8, 18, ...years.map(() => 15), 24, 13].map((wch) => ({ wch }))

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Ripartizioni')
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type':        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="ripartizioni-posizioni-fattura.xlsx"',
    },
  })
}
