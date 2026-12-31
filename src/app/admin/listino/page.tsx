'use client';

import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface ServiceRow {
  id_servizio: number;
  nome_servizio: string;
  descrizione: string | null;
  categoria: 'sincrono' | 'asincrono';
  unita_tariffaria: 'ora' | 'sessione' | 'parola' | 'cartella';
  tariffa_base: number;
  attivo: boolean;
}

export default function AdminListinoPage() {
  const [rows, setRows] = useState<ServiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [nome, setNome] = useState('');
  const [descrizione, setDescrizione] = useState('');
  const [categoria, setCategoria] = useState<'sincrono' | 'asincrono'>('sincrono');
  const [unita, setUnita] = useState<'ora' | 'sessione' | 'parola' | 'cartella'>('ora');
  const [tariffa, setTariffa] = useState('80');
  const [catFilter, setCatFilter] = useState('');
  const [attivoFilter, setAttivoFilter] = useState('');

  const load = () => {
    setLoading(true);
    fetch('/api/admin/services')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.services ?? []))
      .catch(() => setErr('Errore caricamento listino servizi.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  function handleCategoryChange(nextCat: 'sincrono' | 'asincrono') {
    setCategoria(nextCat);
    setUnita(nextCat === 'sincrono' ? 'ora' : 'parola');
  }

  function startEdit(s: ServiceRow) {
    setEditingId(s.id_servizio);
    setNome(s.nome_servizio);
    setDescrizione(s.descrizione ?? '');
    setCategoria(s.categoria);
    setUnita(s.unita_tariffaria);
    setTariffa(String(s.tariffa_base));
  }

  function startCopy(s: ServiceRow) {
    setEditingId(null);
    setNome(`${s.nome_servizio} (Copia)`);
    setDescrizione(s.descrizione ?? '');
    setCategoria(s.categoria);
    setUnita(s.unita_tariffaria);
    setTariffa(String(s.tariffa_base));
  }

  function resetForm() {
    setEditingId(null);
    setNome('');
    setDescrizione('');
    setCategoria('sincrono');
    setUnita('ora');
    setTariffa('80');
  }

  async function saveService(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const url = editingId ? `/api/admin/services/${editingId}` : '/api/admin/services';
      const method = editingId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome_servizio: nome,
          descrizione,
          categoria,
          unita_tariffaria: unita,
          tariffa_base: Number(tariffa),
          attivo: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'Errore salvataggio servizio');
      else {
        setMsg(editingId ? 'Servizio aggiornato.' : 'Nuovo servizio aggiunto.');
        resetForm();
        load();
      }
    } catch {
      setErr('Errore di rete.');
    }
  }

  async function disableService(id: number) {
    if (!confirm('Disattivare logicamente (DL) questo servizio dal catalogo pubblico?')) return;
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/services/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'Errore disattivazione');
      else {
        setMsg('Servizio disattivato.');
        load();
      }
    } catch {
      setErr('Errore di rete.');
    }
  }

  const visibleRows = rows.filter((r) => {
    if (catFilter && r.categoria !== catFilter) return false;
    if (attivoFilter === 'true' && !r.attivo) return false;
    if (attivoFilter === 'false' && r.attivo) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h1 className="text-xl font-bold text-slate-900">
          {editingId ? `Modifica Servizio #${editingId}` : 'Gestione Listino Servizi'}
        </h1>
        {msg && <p role="status" aria-live="polite" className="mt-2 rounded border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-900">{msg}</p>}
        {err && <p role="alert" className="mt-2 rounded border border-rose-300 bg-rose-50 p-2 text-sm text-rose-900">{err}</p>}
        <form onSubmit={saveService} className="mt-3 grid gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="svc-nome" className="block text-xs font-medium text-slate-700">Nome servizio *</label>
            <input id="svc-nome" required value={nome} onChange={(e) => setNome(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="svc-cat" className="block text-xs font-medium text-slate-700">Categoria *</label>
            <select id="svc-cat" value={categoria} onChange={(e) => handleCategoryChange(e.target.value as 'sincrono' | 'asincrono')} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm">
              <option value="sincrono">sincrono</option>
              <option value="asincrono">asincrono</option>
            </select>
          </div>
          <div>
            <label htmlFor="svc-unita" className="block text-xs font-medium text-slate-700">Unità tariffaria *</label>
            <select id="svc-unita" value={unita} onChange={(e) => setUnita(e.target.value as 'ora' | 'sessione' | 'parola' | 'cartella')} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm">
              {categoria === 'sincrono' ? (
                <>
                  <option value="ora">ora</option>
                  <option value="sessione">sessione</option>
                </>
              ) : (
                <>
                  <option value="parola">parola</option>
                  <option value="cartella">cartella</option>
                </>
              )}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="svc-desc" className="block text-xs font-medium text-slate-700">Descrizione *</label>
            <input id="svc-desc" required value={descrizione} onChange={(e) => setDescrizione(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="svc-tar" className="block text-xs font-medium text-slate-700">Tariffa base (EUR) *</label>
            <input id="svc-tar" type="number" step="0.01" required value={tariffa} onChange={(e) => setTariffa(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" className="rounded-md bg-blue-900 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800">
              {editingId ? 'Salva modifiche' : 'Aggiungi servizio'}
            </button>
            {editingId && (
              <button type="button" onClick={resetForm} className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700">
                Annulla
              </button>
            )}
          </div>
        </form>
      </section>

      <section>
        <SimpleTable
          rows={visibleRows}
          loading={loading}
          getRowKey={(r) => r.id_servizio}
          searchPlaceholder="Cerca servizio..."
          getSearchText={(r) => `${r.nome_servizio} ${r.categoria} ${r.descrizione ?? ''}`}
          filters={
            <>
              <select aria-label="Filtra categoria servizio" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
                <option value="">Tutte le categorie</option>
                <option value="sincrono">sincrono</option>
                <option value="asincrono">asincrono</option>
              </select>
              <select aria-label="Filtra stato servizio" value={attivoFilter} onChange={(e) => setAttivoFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
                <option value="">Tutti gli stati</option>
                <option value="true">Attivi</option>
                <option value="false">Disattivi</option>
              </select>
            </>
          }
          columns={[
            { key: 'nome', label: 'Servizio', sortValue: (r) => r.nome_servizio, render: (r) => r.nome_servizio },
            { key: 'cat', label: 'Categoria', sortValue: (r) => r.categoria, render: (r) => <StatusBadge value={r.categoria} /> },
            { key: 'tar', label: 'Tariffa', sortValue: (r) => Number(r.tariffa_base), render: (r) => `EUR ${Number(r.tariffa_base).toFixed(2)} / ${r.unita_tariffaria}` },
            { key: 'att', label: 'Stato', render: (r) => <StatusBadge value={r.attivo ? 'attivo' : 'disattivo'} /> },
            {
              key: 'az',
              label: 'Azioni',
              render: (r) => (
                <div className="flex flex-wrap gap-2 text-xs font-semibold">
                  <button type="button" onClick={() => startEdit(r)} className="text-blue-900 underline">
                    Modifica
                  </button>
                  <button type="button" onClick={() => startCopy(r)} className="text-teal-800 underline">
                    Copia
                  </button>
                  {r.attivo && (
                    <button type="button" onClick={() => disableService(r.id_servizio)} className="text-rose-800 underline">
                      Disattiva (DL)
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
