'use server'

import { and, asc, eq, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { auth } from '@/auth'
import { db } from '@/db'
import { clients, engagements, engagementUsers, projects, users } from '@/db/schema'
import { requireSection } from '@/lib/permissions/auth-helpers'

// Alias per distinguere utente assegnato e responsabile (stessa tabella)
const assignedUser     = alias(users, 'assigned_user')
const responsibleUser  = alias(users, 'responsible_user')

// ─── Tipi ────────────────────────────────────────────────────────────────────

export type CommessaUtenteRow = {
  userId:          string
  userName:        string   // "Cognome Nome"
  engagementId:    string
  engagementCode:  string
  engagementName:  string
  validUntil:      string | null  // YYYY-MM-DD, null = senza scadenza
  expired:         boolean        // l'ultimo giorno di validità è compreso
  conclusa:        boolean
  responsibleId:   string
  responsibleName: string   // "Cognome Nome"
}

export type FilterOption = { id: string; label: string }

export type ConclusedFilter = 'all' | 'open' | 'closed'
export type ValidityFilter  = 'all' | 'valid' | 'expired'

/** Valore salvato quando la commessa non ha una scadenza */
const NO_EXPIRY = '2999-12-31'

const isExpired = sql<boolean>`${engagements.validUntil} < CURRENT_DATE`

export type CommessaUtenteFilters = {
  userId:          string | null
  engagementId:    string | null
  responsibleId:   string | null
  conclusedFilter: ConclusedFilter
  validityFilter:  ValidityFilter
}

// ─── Dati report ─────────────────────────────────────────────────────────────

export async function getCommessePerUtente(
  filters: CommessaUtenteFilters,
): Promise<CommessaUtenteRow[]> {
  const session = await auth()
  requireSection(session, 'CLIENTS_VIEW')

  const conditions = [
    filters.userId                       ? eq(engagementUsers.userId,       filters.userId)        : undefined,
    filters.engagementId                 ? eq(engagementUsers.engagementId, filters.engagementId)  : undefined,
    filters.responsibleId                ? eq(projects.responsibleUserId,   filters.responsibleId) : undefined,
    filters.conclusedFilter === 'open'   ? eq(engagements.conclusa, false)                          : undefined,
    filters.conclusedFilter === 'closed' ? eq(engagements.conclusa, true)                           : undefined,
    filters.validityFilter === 'valid'   ? sql`NOT (${isExpired})`                                  : undefined,
    filters.validityFilter === 'expired' ? isExpired                                               : undefined,
  ].filter(Boolean) as ReturnType<typeof eq>[]

  const rows = await db
    .select({
      userId:           engagementUsers.userId,
      userLastName:     assignedUser.lastName,
      userFirstName:    assignedUser.firstName,
      engagementId:     engagements.id,
      clientCode:       clients.code,
      projectCode:      projects.code,
      engagementCode:   engagements.code,
      engagementName:   engagements.name,
      validUntil:       engagements.validUntil,
      expired:          isExpired,
      conclusa:         engagements.conclusa,
      responsibleId:    projects.responsibleUserId,
      responsibleLast:  responsibleUser.lastName,
      responsibleFirst: responsibleUser.firstName,
    })
    .from(engagementUsers)
    .innerJoin(assignedUser,    eq(assignedUser.id,    engagementUsers.userId))
    .innerJoin(engagements,     eq(engagements.id,     engagementUsers.engagementId))
    .innerJoin(projects,        eq(projects.id,        engagements.projectId))
    .innerJoin(clients,         eq(clients.id,         projects.clientId))
    .innerJoin(responsibleUser, eq(responsibleUser.id, projects.responsibleUserId))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(
      asc(assignedUser.lastName),
      asc(assignedUser.firstName),
      asc(engagements.name),
    )

  return rows.map((r) => ({
    userId:          r.userId,
    userName:        `${r.userLastName} ${r.userFirstName}`,
    engagementId:    r.engagementId,
    engagementCode:  `${r.clientCode}-${r.projectCode}-${r.engagementCode}`,
    engagementName:  r.engagementName,
    validUntil:      r.validUntil === NO_EXPIRY ? null : r.validUntil,
    expired:         r.expired,
    conclusa:        r.conclusa,
    responsibleId:   r.responsibleId,
    responsibleName: `${r.responsibleLast} ${r.responsibleFirst}`,
  }))
}

// ─── Filtri dropdown ─────────────────────────────────────────────────────────

/** Tutti gli utenti che hanno almeno una commessa assegnata */
export async function getFilterUsers(): Promise<FilterOption[]> {
  const session = await auth()
  requireSection(session, 'CLIENTS_VIEW')

  const rows = await db
    .selectDistinct({
      id:        users.id,
      lastName:  users.lastName,
      firstName: users.firstName,
    })
    .from(engagementUsers)
    .innerJoin(users, eq(users.id, engagementUsers.userId))
    .orderBy(asc(users.lastName), asc(users.firstName))

  return rows.map((r) => ({ id: r.id, label: `${r.lastName} ${r.firstName}` }))
}

/** Tutte le commesse */
export async function getFilterEngagements(): Promise<FilterOption[]> {
  const session = await auth()
  requireSection(session, 'CLIENTS_VIEW')

  const rows = await db
    .select({
      id:   engagements.id,
      code: engagements.code,
      name: engagements.name,
    })
    .from(engagements)
    .orderBy(asc(engagements.name))

  return rows.map((r) => ({ id: r.id, label: `${r.code} — ${r.name}` }))
}

/** Tutti gli utenti responsabili di almeno un progetto */
export async function getFilterResponsibili(): Promise<FilterOption[]> {
  const session = await auth()
  requireSection(session, 'CLIENTS_VIEW')

  const rows = await db
    .selectDistinct({
      id:        users.id,
      lastName:  users.lastName,
      firstName: users.firstName,
    })
    .from(projects)
    .innerJoin(users, eq(users.id, projects.responsibleUserId))
    .orderBy(asc(users.lastName), asc(users.firstName))

  return rows.map((r) => ({ id: r.id, label: `${r.lastName} ${r.firstName}` }))
}
