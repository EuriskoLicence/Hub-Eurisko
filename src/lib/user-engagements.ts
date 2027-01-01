/**
 * Commesse mostrate in consuntivazione e note spese. Due elenchi distinti:
 * quelle che si possono scegliere nel mese e quelle già usate, di cui serve solo il nome.
 */
import { and, eq, gte, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { clients, engagements, engagementUsers, projects } from '@/db/schema'
import type { EngagementOption } from '@/types/timesheet'

const optionFields = {
  id:          engagements.id,
  name:        engagements.name,
  code:        engagements.code,
  projectName: projects.name,
  clientName:  clients.name,
}

/**
 * Commesse che l'utente può scegliere nel mese indicato (escluse le "solo extra").
 * La scadenza si confronta con il mese da compilare, non con oggi: a gennaio si può
 * ancora completare dicembre su una commessa scaduta il 31/12.
 */
export async function getSelectableEngagements(
  userId: string, year: number, month: number,
): Promise<EngagementOption[]> {
  const firstDay = `${year}-${String(month).padStart(2, '0')}-01`
  return db
    .select(optionFields)
    .from(engagementUsers)
    .innerJoin(engagements, eq(engagementUsers.engagementId, engagements.id))
    .innerJoin(projects,    eq(engagements.projectId,        projects.id))
    .innerJoin(clients,     eq(projects.clientId,            clients.id))
    .where(
      and(
        eq(engagementUsers.userId,    userId),
        eq(engagementUsers.extraOnly, false),
        eq(projects.active,           true),
        eq(clients.active,            true),
        gte(engagements.validUntil,   firstDay),
      ),
    )
}

/** Nomi delle commesse già usate, anche se scadute, non attive o non più assegnate. */
export async function getEngagementsByIds(ids: (string | null)[]): Promise<EngagementOption[]> {
  const unique = Array.from(new Set(ids.filter((id): id is string => id !== null)))
  if (unique.length === 0) return []
  return db
    .select(optionFields)
    .from(engagements)
    .innerJoin(projects, eq(engagements.projectId, projects.id))
    .innerJoin(clients,  eq(projects.clientId,     clients.id))
    .where(inArray(engagements.id, unique))
}
