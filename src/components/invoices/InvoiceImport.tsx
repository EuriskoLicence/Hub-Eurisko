'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle2, Copy, FileText, Loader2, Upload } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { InvoiceImportResult } from '@/lib/invoice-import'
import { MAX_IMPORT_FILES, MAX_IMPORT_PDF_BYTES, MAX_IMPORT_ZIP_BYTES } from '@/lib/invoice-import-limits'

type Row = {
  key:      number
  file:     File
  result:   InvoiceImportResult | null   // null = lettura in corso
  selected: boolean
  error?:   string                       // errore di rete/server: si può riprovare
}
type Group = 'ready' | 'created' | 'duplicate' | 'blocked'

const PREVIEW_PARALLEL = 4

const GROUPS: Record<Group, { label: string; badge: string }> = {
  ready:     { label: 'Pronte',        badge: 'bg-blue-50 border-blue-200 text-blue-700' },
  created:   { label: 'Create',        badge: 'bg-green-50 border-green-200 text-green-700' },
  duplicate: { label: 'Già presenti',  badge: 'bg-gray-50 border-gray-200 text-gray-600' },
  blocked:   { label: 'Bloccate',      badge: 'bg-amber-50 border-amber-200 text-amber-700' },
}

const fmtCents = (c: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(c / 100)
const fmtDate  = (s: string) => s.split('-').reverse().join('/')

async function send(file: File, mode: 'preview' | 'create'): Promise<InvoiceImportResult> {
  const form = new FormData()
  form.append('mode', mode)
  form.append('file', file)
  let res: Response
  try { res = await fetch('/api/invoices/import', { method: 'POST', body: form }) }
  catch { throw new Error('Connessione non riuscita.') }
  // Sessione scaduta: il middleware rimanda alla pagina di login
  if (res.redirected || !res.headers.get('content-type')?.includes('application/json')) {
    throw new Error(res.status >= 500 ? 'Errore del server.' : 'Sessione scaduta: accedi di nuovo.')
  }
  const body = await res.json()
  if (!res.ok) throw new Error(body.message ?? body.error ?? 'Errore del server.')
  return body
}

/** Estrae i PDF dallo zip nel browser: al server arriva un PDF per volta. */
async function readZip(file: File): Promise<File[]> {
  const { unzip } = await import('fflate')
  const data = new Uint8Array(await file.arrayBuffer())
  let total = 0
  const entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) =>
    unzip(data, {
      filter: (e) => {
        if (!/\.pdf$/i.test(e.name) || /(^|\/)(__MACOSX\/|\._)/.test(e.name)) return false
        total += e.originalSize
        return total <= MAX_IMPORT_ZIP_BYTES
      },
    }, (err, out) => (err ? reject(err) : resolve(out))))
  if (total > MAX_IMPORT_ZIP_BYTES) throw new Error('contenuto troppo grande')
  return Object.entries(entries).map(([name, bytes]) =>
    new File([bytes as BlobPart], name.split('/').pop()!, { type: 'application/pdf' }))
}

export function InvoiceImport() {
  const router   = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const nextKey  = useRef(0)
  const running  = useRef(false) // blocco immediato: lo stato si aggiorna solo al render successivo
  const [rows, setRows]         = useState<Row[]>([])
  const [reading, setReading]   = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [filter, setFilter]     = useState<Group | null>(null)
  const [notice, setNotice]     = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const creating = progress !== null
  const busy = reading || creating

  // Chiudere la pagina durante la creazione lascerebbe l'importazione a metà
  useEffect(() => {
    if (!creating) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [creating])

  const patch = (key: number, p: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)))

  /** Righe con l'esito da mostrare: lo stesso documento caricato due volte vale solo la prima volta. */
  const view = useMemo(() => {
    const seen = new Set<string>()
    return rows
      .map((r) => {
        const d = r.result && 'data' in r.result ? r.result.data : null
        let group: Group | null = r.result?.status ?? (r.error ? 'blocked' : null)
        let reason = r.result?.status === 'blocked' ? r.result.reason : r.error
        if (d && (group === 'ready' || group === 'created')) {
          const id = `${d.documentDate.slice(0, 4)}|${d.documentNumber.toLowerCase()}`
          if (seen.has(id)) { group = 'blocked'; reason = 'Stesso numero e anno di un altro PDF caricato.' }
          seen.add(id)
        }
        return { ...r, data: d, group, reason }
      })
      .sort((a, b) =>
        (a.data?.documentDate.slice(0, 4) ?? '9999').localeCompare(b.data?.documentDate.slice(0, 4) ?? '9999') ||
        (a.data?.documentNumber ?? a.file.name).localeCompare(b.data?.documentNumber ?? b.file.name, 'it', { numeric: true }))
  }, [rows])

  const count    = (g: Group) => view.filter((r) => r.group === g).length
  const ready    = view.filter((r) => r.group === 'ready')
  const selected = ready.filter((r) => r.selected)
  // Se il gruppo filtrato si svuota (es. dopo la creazione) il suo pulsante sparisce: si torna a mostrare tutto
  const active   = filter && count(filter) > 0 ? filter : null
  const shown    = active ? view.filter((r) => r.group === active) : view

  async function addFiles(list: File[]) {
    if (busy || running.current || list.length === 0) return
    running.current = true
    setNotice(null); setFilter(null); setReading(true)
    try {
      const pdfs: File[] = [], problems: string[] = []
      for (const f of list) {
        if (/\.pdf$/i.test(f.name)) pdfs.push(f)
        else if (/\.zip$/i.test(f.name)) {
          try {
            const found = await readZip(f)
            if (found.length === 0) problems.push(`${f.name}: nessun PDF nello zip.`)
            pdfs.push(...found)
          } catch { problems.push(`${f.name}: zip non leggibile, protetto o troppo grande.`) }
        } else problems.push(`${f.name}: sono ammessi solo PDF e zip.`)
      }
      if (rows.length + pdfs.length > MAX_IMPORT_FILES) {
        setNotice(`Massimo ${MAX_IMPORT_FILES} PDF per volta: nessun file aggiunto.`)
        return
      }
      if (problems.length) setNotice(problems.join(' '))

      const added: Row[] = pdfs.map((file) => ({
        key: nextKey.current++, file, selected: true,
        result: file.size === 0 || file.size > MAX_IMPORT_PDF_BYTES
          ? { status: 'blocked', data: null, reason: file.size === 0 ? 'File vuoto.' : 'PDF oltre 4 MB: da inserire a mano.' }
          : null,
      }))
      setRows((rs) => [...rs, ...added])

      const queue = added.filter((r) => !r.result)
      await Promise.all(Array.from({ length: PREVIEW_PARALLEL }, async () => {
        for (let r = queue.shift(); r; r = queue.shift()) await preview(r)
      }))
    } finally {
      running.current = false
      setReading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function preview(r: { key: number; file: File }) {
    try { patch(r.key, { result: await send(r.file, 'preview'), error: undefined }) }
    catch (e) { patch(r.key, { error: (e as Error).message }) }
  }

  async function retry() {
    if (busy || running.current) return
    running.current = true
    setReading(true)
    const failed = rows.filter((r) => !r.result && r.error)
    failed.forEach((r) => patch(r.key, { error: undefined }))
    for (const r of failed) await preview(r)
    running.current = false
    setReading(false)
  }

  async function create() {
    if (busy || running.current || selected.length === 0) return
    const todo = selected
    if (!window.confirm(`Creare ${todo.length} fattur${todo.length === 1 ? 'a' : 'e'} sull'hub?`)) return
    running.current = true
    setNotice(null); setProgress({ done: 0, total: todo.length })
    let created = 0, failed = 0
    for (let i = 0; i < todo.length; i++) {
      const r = todo[i]
      try {
        const result = await send(r.file, 'create')
        patch(r.key, { result, error: undefined })
        if (result.status === 'created') created++; else failed++
      } catch (e) {
        failed++
        patch(r.key, { error: (e as Error).message })
      }
      setProgress({ done: i + 1, total: todo.length })
    }
    running.current = false
    setProgress(null)
    setNotice(`Fatture create: ${created}.${failed ? ` Non create: ${failed}, il motivo è indicato nella riga. Puoi ripetere: non si creano doppioni.` : ''}`)
    router.refresh()
  }

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(Array.from(e.dataTransfer.files)) }}
        className={cn('rounded-xl border-2 border-dashed bg-white p-8 text-center', dragging ? 'border-blue-400 bg-blue-50' : 'border-gray-300')}
      >
        <Upload className="mx-auto h-8 w-8 text-gray-300 mb-2" />
        <p className="text-sm text-gray-600">Trascina qui i PDF delle fatture, oppure uno zip che li contiene.</p>
        <button
          type="button" disabled={busy} onClick={() => inputRef.current?.click()}
          className="mt-3 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          Scegli i file
        </button>
        <input
          ref={inputRef} type="file" multiple accept=".pdf,.zip,application/pdf,application/zip" className="hidden"
          onChange={(e) => addFiles(Array.from(e.target.files ?? []))}
        />
        <p className="mt-2 text-xs text-gray-400">In questa fase non viene creato nulla: prima vedi l&apos;anteprima.</p>
      </div>

      {notice && <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">{notice}</p>}

      {rows.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(GROUPS) as Group[]).filter((g) => count(g) > 0).map((g) => (
              <button
                key={g} type="button" aria-pressed={active === g} onClick={() => setFilter(active === g ? null : g)}
                className={cn('rounded-full border px-3 py-1 text-xs font-medium', GROUPS[g].badge, active === g && 'ring-2 ring-blue-300')}
              >
                {GROUPS[g].label}: {count(g)}
              </button>
            ))}
            {reading && (
              <span className="flex items-center gap-1 text-xs text-gray-500">
                <Loader2 className="h-3 w-3 animate-spin" />
                Lettura PDF: {rows.filter((r) => r.result || r.error).length} di {rows.length}
              </span>
            )}
            {!busy && rows.some((r) => !r.result && r.error) && (
              <button type="button" onClick={retry} className="text-xs font-medium text-blue-600 hover:underline">Riprova quelle in errore</button>
            )}
            {!busy && (
              <button type="button" onClick={() => { setRows([]); setNotice(null); setFilter(null) }} className="ml-auto text-xs text-gray-500 hover:underline">
                Svuota elenco
              </button>
            )}
          </div>

          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            {ready.length > 0 && (
              <label className="flex items-center gap-3 border-b border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
                <input
                  type="checkbox" className="h-4 w-4" disabled={busy}
                  checked={selected.length === ready.length}
                  onChange={(e) => {
                    const keys = new Set(ready.map((r) => r.key)), on = e.target.checked
                    setRows((rs) => rs.map((r) => (keys.has(r.key) ? { ...r, selected: on } : r)))
                  }}
                />
                Seleziona tutte le fatture pronte
              </label>
            )}
            <ul className="divide-y divide-gray-100">
              {shown.map((r) => (
                <li key={r.key} className="flex items-start gap-3 px-4 py-3">
                  {r.group === 'ready' ? (
                    <input
                      type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={r.selected} disabled={busy}
                      aria-label={`Importa la fattura ${r.data?.documentNumber}`}
                      onChange={(e) => patch(r.key, { selected: e.target.checked })}
                    />
                  ) : (
                    <span className="mt-1 shrink-0">
                      {r.group === null      ? <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
                      : r.group === 'created'   ? <CheckCircle2 className="h-4 w-4 text-green-600" />
                      : r.group === 'duplicate' ? <Copy className="h-4 w-4 text-gray-400" />
                      : <AlertTriangle className="h-4 w-4 text-amber-500" />}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      {r.data ? (
                        <>
                          <span className="font-semibold text-gray-900">N. {r.data.documentNumber}</span>
                          <span className="text-gray-500">{fmtDate(r.data.documentDate)}</span>
                          <span className="text-gray-700">
                            {r.result && 'clientName' in r.result ? r.result.clientName : r.data.customerName}
                          </span>
                        </>
                      ) : (
                        <span className="flex min-w-0 items-center gap-1 text-gray-700">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-gray-400" /><span className="break-all">{r.file.name}</span>
                        </span>
                      )}
                      {r.group && (
                        <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-medium', GROUPS[r.group].badge)}>
                          {{ ready: 'Pronta', created: 'Creata', duplicate: 'Già presente', blocked: 'Bloccata' }[r.group]}
                        </span>
                      )}
                    </div>
                    {r.data && (
                      <p className="mt-0.5 text-xs text-gray-500">
                        Imponibile {fmtCents(r.data.netCents)} · IVA {fmtCents(r.data.vatCents)} · Totale {fmtCents(r.data.totalCents)}
                      </p>
                    )}
                    {r.reason && <p className="mt-0.5 text-xs text-amber-700">{r.reason}</p>}
                  </div>
                  {r.result && 'invoiceId' in r.result && (
                    <Link href={`/clients/invoices/${r.result.invoiceId}`} target="_blank" className="shrink-0 text-xs font-medium text-blue-600 hover:underline">Apri</Link>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {(ready.length > 0 || creating) && (
            <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="text-sm text-gray-600">
                {progress
                  ? `Creazione in corso: ${progress.done} di ${progress.total}. Non chiudere la pagina.`
                  : `${selected.length} selezionate · Imponibile ${fmtCents(selected.reduce((s, r) => s + r.data!.netCents, 0))}`}
              </p>
              <button
                type="button" disabled={busy || selected.length === 0} onClick={create}
                className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                Crea fatture selezionate
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
