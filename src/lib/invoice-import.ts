/**
 * Importazione fatture da PDF: controlli e creazione (testata + allegato, senza posizioni).
 * Nessun controllo permessi qui: lo fa la route /api/invoices/import.
 */
import { randomUUID } from 'crypto'
import { sql } from 'drizzle-orm'
import { db } from '@/db'
import { clients, invoices } from '@/db/schema'
import { deleteObject, putObject } from '@/lib/r2'
import { parseInvoicePdf, sameVat, type InvoicePdfData } from './invoice-pdf'
import { extractPdfTexts } from './invoice-pdf-extract'

export type InvoiceImportResult =
  | { status: 'ready';     data: InvoicePdfData; clientName: string }
  | { status: 'created';   data: InvoicePdfData; clientName: string; invoiceId: string }
  | { status: 'duplicate'; data: InvoicePdfData; invoiceId: string }
  | { status: 'blocked';   data: InvoicePdfData | null; reason: string }

/** Stesso numero nello stesso anno: è la regola anti-doppione. */
const sameDocument = (d: InvoicePdfData) => sql`
  lower(trim(${invoices.documentNumber})) = ${d.documentNumber.toLowerCase()}
  AND extract(year from ${invoices.documentDate}) = ${Number(d.documentDate.slice(0, 4))}::int`

async function findDuplicate(d: InvoicePdfData): Promise<string | null> {
  const [row] = await db.select({ id: invoices.id }).from(invoices).where(sameDocument(d)).limit(1)
  return row?.id ?? null
}

async function check(bytes: Uint8Array): Promise<
  | { ok: true; data: InvoicePdfData; client: { id: string; name: string } }
  | { ok: false; result: InvoiceImportResult }
> {
  const block = (reason: string, data: InvoicePdfData | null = null) =>
    ({ ok: false as const, result: { status: 'blocked' as const, data, reason } })

  let texts
  try { texts = await extractPdfTexts(bytes) } catch { return block('File non leggibile: non è un PDF valido o è protetto.') }

  const parsed = parseInvoicePdf(texts)
  if (!parsed.ok) return block(parsed.error)
  const { data } = parsed

  const [duplicateId, clientRows] = await Promise.all([
    findDuplicate(data),
    db.select({ id: clients.id, name: clients.name, active: clients.active, vat: clients.partitaIva }).from(clients),
  ])
  if (duplicateId) return { ok: false, result: { status: 'duplicate', data, invoiceId: duplicateId } }

  const matches = clientRows.filter((c) => sameVat(c.vat, data.vatNumber))
  if (matches.length === 0) return block(`Nessun cliente con partita IVA ${data.vatNumber}: crealo e ripeti l'importazione.`, data)
  if (matches.length > 1) return block(`Più clienti con partita IVA ${data.vatNumber}: ${matches.map((c) => c.name).join(', ')}.`, data)
  if (!matches[0].active) return block(`Il cliente ${matches[0].name} non è attivo.`, data)
  return { ok: true, data, client: matches[0] }
}

export async function previewInvoicePdf(bytes: Uint8Array): Promise<InvoiceImportResult> {
  const c = await check(bytes)
  return c.ok ? { status: 'ready', data: c.data, clientName: c.client.name } : c.result
}

/** Rilegge il PDF e ripete tutti i controlli: dal browser arriva solo il file, mai gli importi. */
export async function createInvoiceFromPdf(bytes: Uint8Array): Promise<InvoiceImportResult> {
  const c = await check(bytes)
  if (!c.ok) return c.result
  const { data, client } = c

  const id  = randomUUID()
  const key = `invoices/${id}/${randomUUID()}.pdf`
  const year = data.documentDate.slice(0, 4)
  const filename = `Fattura ${year}-${data.documentNumber.replace(/[^\w.-]/g, '-')}.pdf`
  const money = (cents: number) => (cents / 100).toFixed(2)

  await putObject(key, bytes, 'application/pdf')
  try {
    // Transazione: il lock mette in fila due importazioni contemporanee della stessa fattura
    await db.batch([
      db.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`invoice-import:${year}:${data.documentNumber.toLowerCase()}`}))`),
      db.execute(sql`
        INSERT INTO invoices (id, client_id, document_date, document_number, type, currency, total_amount, vat_amount)
        SELECT ${id}::uuid, ${client.id}::uuid, ${data.documentDate}::date, ${data.documentNumber}::text, 'invoice', 'EUR',
               ${money(data.totalCents)}::numeric, ${money(data.vatCents)}::numeric
        WHERE NOT EXISTS (SELECT 1 FROM ${invoices} WHERE ${sameDocument(data)})`),
      db.execute(sql`
        INSERT INTO invoice_attachments (invoice_id, attachment_key, attachment_filename)
        SELECT i.id, ${key}::text, ${filename}::text FROM invoices i WHERE i.id = ${id}::uuid`),
    ])
  } catch (err) {
    // Se la risposta si è persa ma la fattura esiste, il PDF va tenuto
    const saved = await exists(id).catch(() => true)
    if (!saved) await deleteObject(key).catch(() => {})
    throw err
  }

  if (await exists(id)) return { status: 'created', data, clientName: client.name, invoiceId: id }

  // Creata da qualcun altro fra il controllo e la scrittura
  await deleteObject(key).catch(() => {})
  const duplicateId = await findDuplicate(data)
  return duplicateId
    ? { status: 'duplicate', data, invoiceId: duplicateId }
    : { status: 'blocked', data, reason: 'Fattura non creata: riprova.' }
}

async function exists(id: string): Promise<boolean> {
  const rows = await db.select({ id: invoices.id }).from(invoices).where(sql`${invoices.id} = ${id}::uuid`).limit(1)
  return rows.length > 0
}
