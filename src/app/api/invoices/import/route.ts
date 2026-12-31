import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import { requireSection, HttpError, handleAuthError } from '@/lib/permissions/auth-helpers'
import { createInvoiceFromPdf, previewInvoicePdf } from '@/lib/invoice-import'
import { MAX_IMPORT_PDF_BYTES } from '@/lib/invoice-import-limits'

export const runtime = 'nodejs'

/** Un PDF per richiesta. mode=preview controlla soltanto; mode=create crea testata + allegato. */
export async function POST(req: NextRequest) {
  try {
    requireSection(await auth(), 'INVOICES_MANAGE')

    const form = await req.formData().catch(() => null)
    const file = form?.get('file')
    const mode = form?.get('mode')
    if (!(file instanceof File) || (mode !== 'preview' && mode !== 'create')) {
      return NextResponse.json({ error: 'Richiesta non valida.' }, { status: 400 })
    }
    if (file.size === 0 || file.size > MAX_IMPORT_PDF_BYTES) {
      return NextResponse.json({ error: 'File vuoto o troppo grande.' }, { status: 413 })
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    if (mode === 'preview') return NextResponse.json(await previewInvoicePdf(bytes))

    const result = await createInvoiceFromPdf(bytes)
    if (result.status === 'created') revalidatePath('/clients/invoices')
    return NextResponse.json(result)
  } catch (err) {
    if (err instanceof HttpError) return handleAuthError(err)
    console.error('invoice import error:', err)
    return NextResponse.json({ error: 'Errore del server.' }, { status: 500 })
  }
}
