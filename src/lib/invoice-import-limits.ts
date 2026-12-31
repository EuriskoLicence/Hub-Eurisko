/** Limiti dell'importazione fatture, condivisi fra browser e server. */
export const MAX_IMPORT_PDF_BYTES = 4 * 1024 * 1024 // Vercel rifiuta richieste oltre 4,5 MB
export const MAX_IMPORT_FILES     = 300
export const MAX_IMPORT_ZIP_BYTES = 200 * 1024 * 1024
