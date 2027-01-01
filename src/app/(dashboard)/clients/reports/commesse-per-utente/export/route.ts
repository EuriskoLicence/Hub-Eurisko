import { NextRequest, NextResponse } from 'next/server'
import * as XLSX from 'xlsx-js-style'
import { auth } from '@/auth'
import { hasSection } from '@/lib/permissions/auth-helpers'
import { getCommessePerUtente, type ConclusedFilter, type ValidityFilter } from '../actions'

/** Data ISO → numero seriale di Excel, così la colonna si ordina e si filtra come data */
const excelDate = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000 + 25_569

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session || !hasSection(session, 'CLIENTS_VIEW')) {
    return new NextResponse('Non autorizzato', { status: 401 })
  }

  const { searchParams } = req.nextUrl
  const userId           = searchParams.get('userId')        || null
  const engagementId     = searchParams.get('engagementId')  || null
  const responsibleId    = searchParams.get('responsibleId') || null
  const conclusedFilter  = (
    ['all', 'open', 'closed'].includes(searchParams.get('conclusedFilter') ?? '')
      ? (searchParams.get('conclusedFilter') as ConclusedFilter)
      : 'all'
  ) as ConclusedFilter
  const validityFilter   = (
    ['all', 'valid', 'expired'].includes(searchParams.get('validityFilter') ?? '')
      ? searchParams.get('validityFilter')
      : 'all'
  ) as ValidityFilter

  const rows = await getCommessePerUtente({ userId, engagementId, responsibleId, conclusedFilter, validityFilter })

  const headers = ['Utente', 'Commessa', 'Cod. commessa', 'Fine validità', 'Conclusa', 'Responsabile commessa']

  const dataRows: (string | number)[][] = rows.map((r) => [
    r.userName,
    r.engagementName,
    r.engagementCode,
    r.validUntil ? excelDate(r.validUntil) : '—',
    r.conclusa ? 'Sì' : 'No',
    r.responsibleName,
  ])

  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows])

  const headerStyle = {
    font:      { bold: true, color: { rgb: 'FFFFFF' } },
    fill:      { fgColor: { rgb: '374151' } },
    alignment: { horizontal: 'center' },
  }
  for (let c = 0; c < headers.length; c++) {
    const cellRef = XLSX.utils.encode_cell({ r: 0, c })
    if (ws[cellRef]) ws[cellRef].s = headerStyle
  }

  // Formato data, in rosso se la commessa è scaduta
  const COL_VALID_UNTIL = headers.indexOf('Fine validità')
  rows.forEach((r, i) => {
    const cell = ws[XLSX.utils.encode_cell({ r: i + 1, c: COL_VALID_UNTIL })]
    if (!cell) return
    if (r.validUntil) cell.z = 'dd/mm/yyyy'
    cell.s = {
      alignment: { horizontal: 'center' },
      ...(r.expired && { font: { color: { rgb: 'DC2626' }, bold: true } }),
    }
  })

  ws['!cols'] = [
    { wch: 30 }, // Utente
    { wch: 40 }, // Commessa
    { wch: 16 }, // Cod. commessa
    { wch: 14 }, // Fine validità
    { wch: 10 }, // Conclusa
    { wch: 30 }, // Responsabile
  ]

  XLSX.utils.book_append_sheet(wb, ws, 'Commesse per utente')

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

  const suffix = conclusedFilter === 'open'   ? '-non-concluse'
              : conclusedFilter === 'closed'  ? '-concluse'
              :                                 ''
  const validitySuffix = validityFilter === 'valid'   ? '-valide'
                       : validityFilter === 'expired' ? '-scadute'
                       :                                ''
  const filename = `commesse-per-utente${suffix}${validitySuffix}.xlsx`

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type':        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
}
