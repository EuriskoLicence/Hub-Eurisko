'use client'

import { useState } from 'react'
import { AlertCircle, Plus, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { normalizeSplits, toCents, validateSplits, yearOf, type YearSplit } from '@/lib/invoice-years'

type Row = { year: string; amount: string }

type Props = {
  lineLabel:    string
  lineAmount:   number
  documentDate: string
  currency:     string
  splits:       YearSplit[]
  readOnly:     boolean
  onConfirm:    (splits: YearSplit[]) => void
  onClose:      () => void
}

function parse(s: string): number {
  return s.trim() === '' ? NaN : Number(s.replace(',', '.'))
}

/**
 * Ripartizione dell'importo di una posizione fattura su più anni.
 * Aggiorna solo la griglia: il salvataggio avviene con "Salva posizioni".
 */
export function InvoiceLineYearsModal({ lineLabel, lineAmount, documentDate, currency, splits, readOnly, onConfirm, onClose }: Props) {
  const docYear = yearOf(documentDate)
  const [rows, setRows] = useState<Row[]>(() =>
    (splits.length > 0 ? splits : [{ year: docYear, amount: lineAmount }])
      .map((s) => ({ year: String(s.year), amount: s.amount.toFixed(2) })),
  )
  const [error, setError] = useState('')

  function fmt(n: number) {
    return new Intl.NumberFormat('it-IT', { style: 'currency', currency }).format(n)
  }

  const assigned  = rows.reduce((t, r) => t + toCents(parse(r.amount) || 0), 0)
  const remaining = (toCents(lineAmount) - assigned) / 100

  function update(idx: number, patch: Partial<Row>) {
    setError('')
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)))
  }

  // Nuova riga: anno successivo e, se c'è, l'importo ancora da ripartire
  function addRow() {
    setError('')
    const years = rows.map((r) => Number(r.year)).filter((y) => Number.isInteger(y) && y > 0)
    const next  = years.length > 0 ? Math.max(...years) + 1 : docYear
    const hasRemaining = remaining !== 0 && Math.sign(remaining) === Math.sign(lineAmount)
    setRows((prev) => [...prev, { year: String(next), amount: hasRemaining ? remaining.toFixed(2) : '' }])
  }

  function handleConfirm() {
    const parsed = rows.map((r) => ({ year: parse(r.year), amount: parse(r.amount) }))
    const err = parsed.length === 0
      ? 'Inserisci almeno un anno, oppure usa «Togli ripartizione».'
      : validateSplits(lineAmount, parsed, documentDate)
    if (err) { setError(err); return }
    onConfirm(normalizeSplits(parsed, documentDate))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Ripartizione per anno">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900">Ripartizione per anno</h2>
            <p className="text-sm text-gray-500 truncate" title={lineLabel}>{lineLabel}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Chiudi"><X className="h-5 w-5 text-gray-400" /></button>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex gap-2 text-xs font-medium text-gray-600">
            <span className="w-24">Anno</span>
            <span className="flex-1">Importo ({currency})</span>
          </div>
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type="number"
                step={1}
                value={r.year}
                onChange={(e) => update(i, { year: e.target.value })}
                disabled={readOnly}
                aria-label={`Anno riga ${i + 1}`}
                className="w-24 rounded-lg border border-gray-300 px-2.5 py-1.5 text-base md:text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-50"
              />
              <input
                type="number"
                step={0.01}
                value={r.amount}
                onChange={(e) => update(i, { amount: e.target.value })}
                disabled={readOnly}
                placeholder="0.00"
                aria-label={`Importo riga ${i + 1}`}
                className="flex-1 min-w-0 rounded-lg border border-gray-300 px-2.5 py-1.5 text-base md:text-sm text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-50
                           [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              />
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => { setError(''); setRows((prev) => prev.filter((_, j) => j !== i)) }}
                  title="Rimuovi anno"
                  className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
          {!readOnly && (
            <button
              type="button"
              onClick={addRow}
              className="flex items-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 py-1.5 text-sm text-gray-600 hover:border-indigo-400 hover:text-indigo-600"
            >
              <Plus className="h-3.5 w-3.5" />
              Aggiungi anno
            </button>
          )}
        </div>

        <div className="rounded-lg bg-gray-50 border border-gray-200 px-3 py-2 text-sm space-y-0.5">
          <div className="flex justify-between text-gray-500">
            <span>Importo posizione</span>
            <span className="font-semibold text-gray-900 tabular-nums">{fmt(lineAmount)}</span>
          </div>
          <div className={cn('flex justify-between font-medium', remaining === 0 ? 'text-green-600' : 'text-red-600')}>
            <span>{remaining === 0 ? '✓ Tutto ripartito' : 'Da ripartire'}</span>
            {remaining !== 0 && <span className="tabular-nums">{fmt(remaining)}</span>}
          </div>
        </div>

        <p className="text-xs text-gray-400">
          Senza ripartizione l&apos;importo resta tutto nel {docYear}, l&apos;anno della data documento.
        </p>

        {readOnly ? (
          <button type="button" onClick={onClose}
            className="w-full rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Chiudi
          </button>
        ) : (
          <div className="space-y-2">
            <div className="flex gap-3">
              <button type="button" onClick={onClose}
                className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                Annulla
              </button>
              <button type="button" onClick={handleConfirm}
                className="flex-1 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
                Conferma
              </button>
            </div>
            {splits.length > 0 && (
              <button type="button" onClick={() => onConfirm([])}
                className="w-full text-sm font-medium text-red-600 hover:text-red-700">
                Togli ripartizione
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
