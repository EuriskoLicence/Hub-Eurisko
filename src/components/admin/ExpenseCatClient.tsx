'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Pencil, X, CheckCircle2, XCircle, Trash2 } from 'lucide-react'
import {
  createExpenseCategory, updateExpenseCategory,
  addExpenseCategoryRate, deleteExpenseCategoryRate,
} from '@/app/(dashboard)/admin/actions'
import type { ExpenseCategoryRow } from '@/app/(dashboard)/admin/actions'
import { rateForDate } from '@/lib/day-rates'

type Props = { categories: ExpenseCategoryRow[]; today: string }

function fmtEur(amount: string) {
  return new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(Number(amount))
}

function fmtDate(iso: string) {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

export function ExpenseCatClient({ categories, today }: Props) {
  const [showCreate, setShowCreate] = useState(false)
  const [editId,     setEditId]     = useState<string | null>(null)

  // Dalla lista aggiornata, così gli importi aggiunti nel modale compaiono subito
  const editCat = categories.find((c) => c.id === editId)

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button type="button" onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700">
          <Plus className="h-4 w-4" />
          Nuova categoria
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-gray-600 w-24">Codice</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Label</th>
              <th className="text-center px-4 py-3 font-medium text-gray-600 w-28">Allegato obl.</th>
              <th className="text-center px-4 py-3 font-medium text-gray-600 w-20">Km-based</th>
              <th className="text-center px-4 py-3 font-medium text-gray-600 w-28">A giornata</th>
              <th className="text-center px-4 py-3 font-medium text-gray-600 w-20">Attiva</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {categories.map((c) => {
              const currentRate = c.isDayBased ? rateForDate(c.rates, today) : null
              return (
                <tr key={c.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-xs text-gray-500">{c.code}</td>
                  <td className="px-4 py-3 text-gray-900">{c.label}</td>
                  <td className="px-4 py-3 text-center">
                    {c.requiresAttachment ? <CheckCircle2 className="h-4 w-4 text-green-500 inline" /> : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {c.isKmBased ? <CheckCircle2 className="h-4 w-4 text-blue-500 inline" /> : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3 text-center whitespace-nowrap">
                    {!c.isDayBased
                      ? <span className="text-gray-300">—</span>
                      : currentRate
                        ? <span className="font-medium text-violet-700">{fmtEur(currentRate)}</span>
                        : <span className="text-xs text-amber-600" title="Nessun importo in vigore oggi">non in vigore</span>}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {c.active ? <CheckCircle2 className="h-4 w-4 text-green-500 inline" /> : <XCircle className="h-4 w-4 text-gray-300 inline" />}
                  </td>
                  <td className="px-2 py-3">
                    <button type="button" onClick={() => setEditId(c.id)} className="rounded p-1 text-gray-400 hover:text-green-600">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {(showCreate || editCat) && (
        <CatModal cat={editCat} today={today} onClose={() => { setShowCreate(false); setEditId(null) }} />
      )}
    </div>
  )
}

function CatModal({ cat, today, onClose }: { cat?: ExpenseCategoryRow; today: string; onClose: () => void }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [code,   setCode]   = useState(cat?.code  ?? '')
  const [label,  setLabel]  = useState(cat?.label  ?? '')
  const [reqAtt, setReqAtt] = useState(cat?.requiresAttachment ?? false)
  const [isKm,   setIsKm]   = useState(cat?.isKmBased ?? false)
  const [isDay,  setIsDay]  = useState(cat?.isDayBased ?? false)
  const [active, setActive] = useState(cat?.active ?? true)
  const [error,  setError]  = useState('')

  // Nuovo importo giornaliero
  const [rateAmount, setRateAmount] = useState('')
  const [rateFrom,   setRateFrom]   = useState(today)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    startTransition(async () => {
      const res = cat
        ? await updateExpenseCategory(cat.id, { label, requiresAttachment: reqAtt, isKmBased: isKm, isDayBased: isDay, active })
        : await createExpenseCategory({ code, label, requiresAttachment: reqAtt, isKmBased: isKm })
      if (res.ok) { onClose(); router.refresh() }
      else setError(res.error)
    })
  }

  function handleAddRate() {
    if (!cat) return
    setError('')
    startTransition(async () => {
      const res = await addExpenseCategoryRate(cat.id, { validFrom: rateFrom, amount: rateAmount })
      if (res.ok) { setRateAmount(''); router.refresh() }
      else setError(res.error)
    })
  }

  function handleDeleteRate(rateId: string, descr: string) {
    if (!window.confirm(`Eliminare l'importo ${descr}? Le note spese già inviate non cambiano.`)) return
    setError('')
    startTransition(async () => {
      const res = await deleteExpenseCategoryRate(rateId)
      if (res.ok) router.refresh()
      else setError(res.error)
    })
  }

  // A giornata e km si escludono; a giornata non prevede allegati
  function toggleKm(v: boolean)  { setIsKm(v);  if (v) setIsDay(false) }
  function toggleDay(v: boolean) { setIsDay(v); if (v) { setIsKm(false); setReqAtt(false) } }

  // Importo in vigore oggi = decorrenza più recente già iniziata (rates ordinati dal più recente)
  const currentRateId = cat?.rates.find((r) => r.validFrom <= today)?.id

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-sm max-h-[90vh] overflow-y-auto p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900">{cat ? 'Modifica categoria' : 'Nuova categoria'}</h2>
          <button type="button" onClick={onClose}><X className="h-5 w-5 text-gray-400" /></button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3">
          {error && <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</div>}

          {!cat && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Codice *</label>
              <input type="text" value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setError('') }}
                placeholder="es. PAST" required
                className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-base md:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-green-500" />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Label *</label>
            <input type="text" value={label} onChange={(e) => { setLabel(e.target.value); setError('') }} required
              className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-green-500" />
          </div>

          <div className="space-y-2">
            {[
              { id: 'req-att', checked: reqAtt, set: setReqAtt, label: 'Allegato obbligatorio', disabled: isDay },
              { id: 'is-km',   checked: isKm,   set: toggleKm,  label: 'Basata su km (rimborso chilometrico)', disabled: false },
              ...(cat ? [
                { id: 'is-day',     checked: isDay,  set: toggleDay, label: 'A giornata (importo fisso)', disabled: false },
                { id: 'cat-active', checked: active, set: setActive, label: 'Attiva', disabled: false },
              ] : []),
            ].map(({ id, checked, set, label: lbl, disabled }) => (
              <div key={id} className="flex items-center gap-2">
                <input id={id} type="checkbox" checked={checked} disabled={disabled}
                  onChange={(e) => { set(e.target.checked); setError('') }}
                  className="h-4 w-4 rounded border-gray-300 text-green-600 disabled:opacity-50" />
                <label htmlFor={id} className={disabled ? 'text-sm text-gray-400' : 'text-sm text-gray-700'}>{lbl}</label>
              </div>
            ))}
          </div>

          {cat && (isDay || cat.rates.length > 0) && (
            <div className="rounded-lg border border-violet-200 bg-violet-50/50 p-3 space-y-3">
              <div>
                <div className="text-sm font-medium text-gray-900">Importi giornalieri</div>
                <p className="text-xs text-gray-500">
                  Ogni giorno usa l&apos;importo in vigore in quella data. Le note già inviate non cambiano.
                </p>
              </div>

              {cat.rates.length === 0 ? (
                <p className="text-xs text-amber-700">Nessun importo: aggiungine uno prima di salvare.</p>
              ) : (
                <ul className="divide-y divide-violet-100 rounded-md border border-violet-100 bg-white">
                  {cat.rates.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                      <span className="text-gray-600">dal {fmtDate(r.validFrom)}</span>
                      <span className="flex items-center gap-2">
                        {r.id === currentRateId && (
                          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-1.5 text-[10px] font-medium text-emerald-700">in vigore</span>
                        )}
                        <span className="font-semibold tabular-nums text-gray-900">{fmtEur(r.amount)}</span>
                        <button type="button" disabled={isPending} title="Elimina importo"
                          onClick={() => handleDeleteRate(r.id, `${fmtEur(r.amount)} dal ${fmtDate(r.validFrom)}`)}
                          className="rounded p-0.5 text-gray-300 hover:text-red-500 disabled:opacity-50">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0">
                  <label htmlFor="rate-amount" className="block text-xs font-medium text-gray-600 mb-1">Importo (€)</label>
                  <input id="rate-amount" type="number" min={0} step={0.01} value={rateAmount} disabled={isPending}
                    onChange={(e) => { setRateAmount(e.target.value); setError('') }} placeholder="0,00"
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (rateAmount && rateFrom) handleAddRate() } }}
                    className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <label htmlFor="rate-from" className="block text-xs font-medium text-gray-600 mb-1">Valido dal</label>
                  <input id="rate-from" type="date" value={rateFrom} disabled={isPending}
                    onChange={(e) => { setRateFrom(e.target.value); setError('') }}
                    className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
                </div>
                <button type="button" onClick={handleAddRate} disabled={isPending || !rateAmount || !rateFrom} title="Aggiungi importo"
                  className="rounded-lg bg-violet-600 p-2 text-white hover:bg-violet-700 disabled:opacity-50">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} disabled={isPending}
              className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
              Annulla
            </button>
            <button type="submit" disabled={isPending || !label.trim()}
              className="flex-1 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50">
              {isPending ? 'Salvataggio…' : cat ? 'Salva' : 'Crea'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
