import type { RevenueReportFilters } from './actions'

type Get = (name: string) => string | null | undefined

/** Filtri dai parametri URL, letti allo stesso modo da pagina ed export. Anno sempre presente (default: corrente). */
export function parseRevenueFilters(get: Get): RevenueReportFilters {
  const year = Number(get('year'))
  return {
    year:          Number.isInteger(year) && year >= 1900 && year <= 2200 ? year : new Date().getFullYear(),
    responsibleId: get('responsibleId') || null,
    clientId:      get('clientId')      || null,
    projectId:     get('projectId')     || null,
    engagementId:  get('engagementId')  || null,
    excludeTravel: get('excludeTravel') === '1',
  }
}
