/**
 * Posizioni fattura con commessa e quote per anno: base unica dei report
 * "Ricavi per commessa" e "Ripartizioni posizioni fattura".
 *
 * Il chiamante DEVE aver verificato il permesso INVOICES_VIEW: qui non ci sono
 * controlli di accesso (come in oda-invoicing.ts).
 */

import { asc, eq, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '@/db'
import {
  invoices, invoiceLines, invoiceLineYears,
  purchaseOrderLines, engagements, projects, clients, users,
} from '@/db/schema'
import { yearOf, yearShares, toCents, type YearSplit } from '@/lib/invoice-years'

export type RevenueEngagement = {
  clientId:        string
  clientName:      string
  projectId:       string
  projectName:     string
  responsibleId:   string
  responsibleName: string
  engagementId:    string
  engagementName:  string
  compositeCode:   string
}

/** Importi con segno: fatture in positivo, note credito in negativo, IVA esclusa. */
export type RevenueLine = {
  lineId:            string
  lineNumber:        number
  description:       string
  isTravel:          boolean
  amount:            number
  shares:            YearSplit[]        // quote per anno, in ordine; Σ = amount
  split:             { byName: string; at: string } | null  // null = non ripartita
  invoiceId:         string
  documentNumber:    string
  documentDate:      string             // YYYY-MM-DD
  type:              'invoice' | 'credit_note'
  currency:          string
  billingClientId:   string
  billingClientName: string
  engagement:        RevenueEngagement | null  // commessa della posizione OdA; null se senza OdA
}

export async function loadRevenueLines(): Promise<RevenueLine[]> {
  const engClient   = alias(clients, 'eng_client')
  const responsible = alias(users,   'responsible')

  const [rows, splitRows] = await Promise.all([
    db
      .select({
        lineId:            invoiceLines.id,
        lineNumber:        invoiceLines.lineNumber,
        description:       invoiceLines.description,
        isTravel:          invoiceLines.isTravelReimbursement,
        amount:            invoiceLines.amount,
        invoiceId:         invoices.id,
        documentNumber:    invoices.documentNumber,
        documentDate:      invoices.documentDate,
        type:              invoices.type,
        currency:          invoices.currency,
        billingClientId:   clients.id,
        billingClientName: clients.name,
        engagementId:      engagements.id,
        engagementName:    engagements.name,
        engagementCode:    engagements.code,
        projectId:         projects.id,
        projectName:       projects.name,
        projectCode:       projects.code,
        engClientId:       engClient.id,
        engClientName:     engClient.name,
        engClientCode:     engClient.code,
        respId:            responsible.id,
        respFirst:         responsible.firstName,
        respLast:          responsible.lastName,
      })
      .from(invoiceLines)
      .innerJoin(invoices,           eq(invoices.id, invoiceLines.invoiceId))
      .innerJoin(clients,            eq(clients.id, invoices.clientId))
      .leftJoin (purchaseOrderLines, eq(purchaseOrderLines.id, invoiceLines.purchaseOrderLineId))
      .leftJoin (engagements,        eq(engagements.id, purchaseOrderLines.engagementId))
      .leftJoin (projects,           eq(projects.id, engagements.projectId))
      .leftJoin (engClient,          eq(engClient.id, projects.clientId))
      .leftJoin (responsible,        eq(responsible.id, projects.responsibleUserId))
      .orderBy(asc(invoices.documentDate), asc(invoices.documentNumber), asc(invoiceLines.lineNumber)),

    db
      .select({
        lineId:    invoiceLineYears.invoiceLineId,
        year:      invoiceLineYears.year,
        amount:    invoiceLineYears.amount,
        createdAt: invoiceLineYears.createdAt,
        firstName: users.firstName,
        lastName:  users.lastName,
      })
      .from(invoiceLineYears)
      .innerJoin(users, eq(users.id, invoiceLineYears.createdBy))
      .orderBy(asc(invoiceLineYears.year)),
  ])

  const splits = new Map<string, { years: YearSplit[]; byName: string; at: string }>()
  for (const r of splitRows) {
    const s = splits.get(r.lineId)
      ?? { years: [], byName: `${r.lastName} ${r.firstName}`, at: r.createdAt.toISOString() }
    s.years.push({ year: r.year, amount: Number(r.amount) })
    splits.set(r.lineId, s)
  }

  return rows.map((r) => {
    const sign  = r.type === 'credit_note' ? -1 : 1
    const split = splits.get(r.lineId)
    return {
      lineId:            r.lineId,
      lineNumber:        r.lineNumber,
      description:       r.description,
      isTravel:          r.isTravel,
      amount:            sign * Number(r.amount),
      shares:            yearShares(Number(r.amount), r.documentDate, split?.years ?? [])
                           .map((s) => ({ year: s.year, amount: sign * s.amount })),
      split:             split ? { byName: split.byName, at: split.at } : null,
      invoiceId:         r.invoiceId,
      documentNumber:    r.documentNumber,
      documentDate:      r.documentDate,
      type:              r.type,
      currency:          r.currency,
      billingClientId:   r.billingClientId,
      billingClientName: r.billingClientName,
      engagement: r.engagementId && r.projectId && r.engClientId
        ? {
            clientId:        r.engClientId,
            clientName:      r.engClientName ?? '',
            projectId:       r.projectId,
            projectName:     r.projectName ?? '',
            responsibleId:   r.respId ?? '',
            responsibleName: r.respLast ? `${r.respLast} ${r.respFirst}` : '',
            engagementId:    r.engagementId,
            engagementName:  r.engagementName ?? '',
            compositeCode:   `${r.engClientCode}-${r.projectCode}-${r.engagementCode}`,
          }
        : null,
    }
  })
}

/** Fatture dell'anno i cui ricavi sono assenti o incompleti: senza posizioni o non quadrate. */
export async function countIncompleteInvoices(year: number): Promise<number> {
  const rows = await db
    .select({
      documentDate: invoices.documentDate,
      taxable:      sql<string>`${invoices.totalAmount} - ${invoices.vatAmount}`,
      linesSum:     sql<string>`coalesce(sum(${invoiceLines.amount}), 0)`,
    })
    .from(invoices)
    .leftJoin(invoiceLines, eq(invoiceLines.invoiceId, invoices.id))
    .groupBy(invoices.id)
  return rows.filter((r) =>
    yearOf(r.documentDate) === year && Math.abs(toCents(Number(r.taxable)) - toCents(Number(r.linesSum))) > 1,
  ).length
}

/** Somma in centesimi, per non accumulare errori di arrotondamento. */
export function sumAmounts(values: number[]): number {
  return values.reduce((t, v) => t + toCents(v), 0) / 100
}
