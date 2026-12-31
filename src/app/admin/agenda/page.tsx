'use client';

import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/datetime';

interface SlotRow {
  id_disponibilita: number;
  data_inizio: string;
  data_fine: string;
  stato_slot: 'libero' | 'prenotato' | 'bloccato';
}

export default function AdminAgendaPage() {
  const [rows, setRows] = useState<SlotRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [weeks, setWeeks] = useState(1);
  const [statoFilter, setStatoFilter] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    fetch('/api/admin/availability')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.slots ?? []))
      .catch(() => setErr('Errore caricamento agenda.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  async function saveSlot(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const url = editingId ? `/api/admin/availability/${editingId}` : '/api/admin/availability';
      const method = editingId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editingId
            ? { data_inizio: localDateTimeToIso(start), data_fine: localDateTimeToIso(end) }
            : {
                data_inizio: localDateTimeToIso(start),
                data_fine: localDateTimeToIso(end),
                repeat_weeks: weeks,
              }
        ),
      });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'Errore salvataggio slot');
      else {
        setMsg(editingId ? 'Slot aggiornato.' : 'Slot pubblicato.');
        setEditingId(null);
        setStart('');
        setEnd('');
        load();
      }
    } catch {
      setErr('Errore di rete.');
    }
  }

  async function deleteSlot(id: number) {
    if (!confirm('Eliminare fisicamente (DP) questo slot libero?')) return;
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/availability/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'Eliminazione negata');
      else {
        setMsg('Slot eliminato.');
        load();
      }
    } catch {
      setErr('Errore di rete.');
    }
  }

  async function toggleBlock(slot: SlotRow) {
    setErr(null);
    setMsg(null);
    const next = slot.stato_slot === 'libero' ? 'bloccato' : 'libero';
    try {
      const res = await fetch(`/api/admin/availability/${slot.id_disponibilita}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stato_slot: next }),
      });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'Operazione negata');
      else {
        setMsg(`Slot aggiornato a ${next}.`);
        load();
      }
    } catch {
      setErr('Errore di rete.');
    }
  }

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_slot === statoFilter) : rows;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h1 className="text-xl font-bold text-slate-900">
          {editingId ? `Modifica Slot #${editingId}` : 'Agenda Disponibilità'}
        </h1>
        {msg && <p role="status" aria-live="polite" className="mt-2 rounded border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-900">{msg}</p>}
        {err && <p role="alert" className="mt-2 rounded border border-rose-300 bg-rose-50 p-2 text-sm text-rose-900">{err}</p>}
        <form onSubmit={saveSlot} className="mt-3 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="ag-start" className="block text-xs font-medium text-slate-700">Inizio *</label>
            <input id="ag-start" type="datetime-local" required value={start} onChange={(e) => setStart(e.target.value)} className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="ag-end" className="block text-xs font-medium text-slate-700">Fine *</label>
            <input id="ag-end" type="datetime-local" required value={end} onChange={(e) => setEnd(e.target.value)} className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          {!editingId && (
            <div>
              <label htmlFor="ag-weeks" className="block text-xs font-medium text-slate-700">Ripeti (settimane)</label>
              <input id="ag-weeks" type="number" min={1} max={12} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className="mt-1 w-24 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
          )}
          <button type="submit" className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800">
            {editingId ? 'Salva slot' : 'Pubblica slot'}
          </button>
          {editingId && (
            <button type="button" onClick={() => { setEditingId(null); setStart(''); setEnd(''); }} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700">
              Annulla
            </button>
          )}
        </form>
      </section>

      <section aria-label="Calendario slot agenda">
        <SimpleTable
          rows={visibleRows}
          loading={loading}
          getRowKey={(r) => r.id_disponibilita}
          searchPlaceholder="Cerca data o stato..."
          getSearchText={(r) => `${new Date(r.data_inizio).toLocaleString('it-IT')} ${r.stato_slot}`}
          filters={
            <select aria-label="Filtra per stato slot" value={statoFilter} onChange={(e) => setStatoFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
              <option value="">Tutti gli stati</option>
              <option value="libero">libero</option>
              <option value="prenotato">prenotato</option>
              <option value="bloccato">bloccato</option>
            </select>
          }
          columns={[
            { key: 'id', label: 'ID', sortValue: (r) => r.id_disponibilita, render: (r) => `#${r.id_disponibilita}` },
            { key: 'inizio', label: 'Inizio', sortValue: (r) => r.data_inizio, render: (r) => new Date(r.data_inizio).toLocaleString('it-IT') },
            { key: 'fine', label: 'Fine', render: (r) => new Date(r.data_fine).toLocaleString('it-IT') },
            { key: 'stato', label: 'Stato', sortValue: (r) => r.stato_slot, render: (r) => <StatusBadge value={r.stato_slot} /> },
            {
              key: 'azioni',
              label: 'Azioni',
              render: (r) => (
                <div className="flex flex-wrap gap-3 text-xs font-semibold">
                  {r.stato_slot !== 'prenotato' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(r.id_disponibilita);
                          setStart(toLocalDateTimeInput(r.data_inizio));
                          setEnd(toLocalDateTimeInput(r.data_fine));
                        }}
                        className="text-teal-800 underline"
                      >
                        Modifica
                      </button>
                      <button type="button" onClick={() => toggleBlock(r)} className="text-blue-900 underline">
                        {r.stato_slot === 'libero' ? 'Blocca' : 'Sblocca'}
                      </button>
                    </>
                  )}
                  {r.stato_slot === 'libero' && (
                    <button type="button" onClick={() => deleteSlot(r.id_disponibilita)} className="text-rose-800 underline">
                      Elimina (DP)
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </section>
    </div>
  );
}
