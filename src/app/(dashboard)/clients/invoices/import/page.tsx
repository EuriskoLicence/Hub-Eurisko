import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { hasSection } from '@/lib/permissions/auth-helpers'
import { ChevronLeft, Upload } from 'lucide-react'
import { InvoiceImport } from '@/components/invoices/InvoiceImport'

export const metadata = { title: 'Importa fatture' }

export default async function ImportInvoicesPage() {
  const session = await auth()
  if (!session || !hasSection(session, 'INVOICES_MANAGE')) redirect('/dashboard')

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <nav className="text-xs text-gray-400 flex items-center gap-1">
        <Link href="/clients/invoices" className="hover:text-gray-600 flex items-center gap-1">
          <ChevronLeft className="h-3 w-3" />
          Fatturazione
        </Link>
        <span>/</span>
        <span className="text-gray-600">Importa</span>
      </nav>

      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-100">
          <Upload className="h-5 w-5 text-blue-600" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Importa fatture</h1>
          <p className="text-sm text-gray-500">
            Crea le fatture dai PDF, con il PDF allegato. Le posizioni si aggiungono dopo la creazione.
          </p>
        </div>
      </div>

      <InvoiceImport />
    </div>
  )
}
