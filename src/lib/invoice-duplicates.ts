/**
 * Regola unica dei doppioni: stesso numero nello stesso anno, qualunque tipologia.
 * L'importazione da PDF blocca il doppione; l'inserimento a mano avvisa e chiede conferma.
 */
import { and, asc, eq, ne, sql } from 'drizzle-orm'
import { db } from '@/db'
import { clients, invoices } from '@/db/schema'
import { fmtItDate } from './day-rates'

export const sameNumberAndYear = (documentNumber: string, documentDate: string) => sql`
  lower(trim(${invoices.documentNumber})) = ${documentNumber.trim().toLowerCase()}
  AND extract(year from ${invoices.documentDate}) = ${Number(documentDate.slice(0, 4))}::int`

/** Frase che descrive il documento già presente, oppure null se non c'è. */
export async function describeDuplicate(
  documentNumber: string, documentDate: string, excludeId?: string,
): Promise<string | null> {
  const [row] = await db
    .select({
      number: invoices.documentNumber, date: invoices.documentDate, type: invoices.type,
      currency: invoices.currency, total: invoices.totalAmount, clientName: clients.name,
    })
    .from(invoices)
    .innerJoin(clients, eq(invoices.clientId, clients.id))
    .where(and(sameNumberAndYear(documentNumber, documentDate), excludeId ? ne(invoices.id, excludeId) : undefined))
    .orderBy(asc(invoices.documentDate), asc(invoices.createdAt))
    .limit(1)
  if (!row) return null

  const total = Number(row.total).toLocaleString('it-IT', { style: 'currency', currency: row.currency })
  return `Esiste già la ${row.type === 'credit_note' ? 'nota credito' : 'fattura'} n. ${row.number} `
    + `del ${fmtItDate(row.date)}, cliente ${row.clientName}, totale ${total}.`
}
