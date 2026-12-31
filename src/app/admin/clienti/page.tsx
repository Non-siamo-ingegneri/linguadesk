'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface ClientRow {
  id_utente: number;
  tipologia_cliente: string;
  ragione_sociale: string | null;
  cf_partita_iva: string;
  citta: string;
  provincia: string | null;
  nazione: string;
  utente: { nome: string; cognome: string; email: string; attivo: boolean; data_registrazione: string };
  _count: { incarichi: number };
}

const EMPTY_CLIENT = {
  email: '',
  password: '',
  nome: '',
  cognome: '',
  telefono: '',
  tipologia_cliente: 'privato' as 'privato' | 'azienda',
  ragione_sociale: '',
  cf_partita_iva: '',
  indirizzo_fiscale: '',
  cap: '',
  citta: '',
  provincia: '',
  nazione: 'Italia',
  codice_sdi_pec: '',
};

export default function AdminClientiPage() {
  const [rows, setRows] = useState<ClientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(EMPTY_CLIENT);
  const [tipoFilter, setTipoFilter] = useState('');
  const [attivoFilter, setAttivoFilter] = useState('');

  const load = () => {
    setLoading(true);
    fetch('/api/admin/clients')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.clients ?? []))
      .catch(() => setError('Errore caricamento elenco clienti.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  async function createClient(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Errore creazione cliente');
      else {
        setMsg('Nuovo cliente creato.');
        setForm(EMPTY_CLIENT);
        setShowCreate(false);
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  async function deactivate(id: number) {
    if (!confirm('Disattivare logicamente (DL) questo cliente?')) return;
    setError(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/clients/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Impossibile disattivare il cliente');
      else {
        setMsg('Cliente disattivato.');
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  const visibleRows = rows.filter((r) => {
    if (tipoFilter && r.tipologia_cliente !== tipoFilter) return false;
    if (attivoFilter === 'true' && !r.utente.attivo) return false;
    if (attivoFilter === 'false' && r.utente.attivo) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Gestione CRM Clienti</h1>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          {showCreate ? 'Chiudi modulo' : '+ Nuovo Cliente'}
        </button>
      </section>

      {msg && <p role="status" aria-live="polite" className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{msg}</p>}

      {showCreate && (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-bold text-slate-900">Inserisci Nuovo Cliente (CRM)</h2>
          <form onSubmit={createClient} className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="nc-nome" className="block text-xs font-medium">Nome *</label>
              <input id="nc-nome" required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="nc-cognome" className="block text-xs font-medium">Cognome *</label>
              <input id="nc-cognome" required value={form.cognome} onChange={(e) => setForm({ ...form, cognome: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="nc-email" className="block text-xs font-medium">Email *</label>
              <input id="nc-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="nc-pwd" className="block text-xs font-medium">Password temporanea *</label>
              <input id="nc-pwd" type="password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="nc-tipo" className="block text-xs font-medium">Tipologia *</label>
              <select id="nc-tipo" value={form.tipologia_cliente} onChange={(e) => setForm({ ...form, tipologia_cliente: e.target.value as 'privato' | 'azienda' })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
                <option value="privato">privato</option>
                <option value="azienda">azienda</option>
              </select>
            </div>
            <div>
              <label htmlFor="nc-rag" className="block text-xs font-medium">Ragione Sociale {form.tipologia_cliente === 'azienda' ? '*' : ''}</label>
              <input id="nc-rag" required={form.tipologia_cliente === 'azienda'} value={form.ragione_sociale} onChange={(e) => setForm({ ...form, ragione_sociale: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="nc-cf" className="block text-xs font-medium">CF / P.IVA *</label>
              <input id="nc-cf" required value={form.cf_partita_iva} onChange={(e) => setForm({ ...form, cf_partita_iva: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="nc-ind" className="block text-xs font-medium">Indirizzo Fiscale *</label>
              <input id="nc-ind" required value={form.indirizzo_fiscale} onChange={(e) => setForm({ ...form, indirizzo_fiscale: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="nc-cap" className="block text-xs font-medium">CAP *</label>
              <input id="nc-cap" required value={form.cap} onChange={(e) => setForm({ ...form, cap: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="nc-citta" className="block text-xs font-medium">Città *</label>
              <input id="nc-citta" required value={form.citta} onChange={(e) => setForm({ ...form, citta: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="nc-prov" className="block text-xs font-medium">Provincia (2 lett.)</label>
              <input id="nc-prov" maxLength={2} placeholder="Es. BA" value={form.provincia} onChange={(e) => setForm({ ...form, provincia: e.target.value.toUpperCase() })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="nc-naz" className="block text-xs font-medium">Nazione *</label>
              <input id="nc-naz" required value={form.nazione} onChange={(e) => setForm({ ...form, nazione: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="nc-tel" className="block text-xs font-medium">Telefono</label>
              <input id="nc-tel" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="nc-sdi" className="block text-xs font-medium">Codice SDI / PEC</label>
              <input id="nc-sdi" value={form.codice_sdi_pec} onChange={(e) => setForm({ ...form, codice_sdi_pec: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div className="sm:col-span-3">
              <button type="submit" className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">
                Salva cliente
              </button>
            </div>
          </form>
        </section>
      )}

      <section>
        <SimpleTable
          rows={visibleRows}
          loading={loading}
          error={error}
          getRowKey={(r) => r.id_utente}
          searchPlaceholder="Cerca cliente, email, CF/P.IVA o città..."
          getSearchText={(r) =>
            `${r.utente.nome} ${r.utente.cognome} ${r.utente.email} ${r.ragione_sociale ?? ''} ${r.cf_partita_iva} ${r.citta} ${r.nazione}`
          }
          filters={
            <>
              <select aria-label="Filtra tipologia cliente" value={tipoFilter} onChange={(e) => setTipoFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
                <option value="">Tutte le tipologie</option>
                <option value="privato">Privato</option>
                <option value="azienda">Azienda</option>
              </select>
              <select aria-label="Filtra stato attivo" value={attivoFilter} onChange={(e) => setAttivoFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
                <option value="">Tutti gli stati</option>
                <option value="true">Attivi</option>
                <option value="false">Disattivi</option>
              </select>
            </>
          }
          columns={[
            {
              key: 'nome',
              label: 'Cliente',
              sortValue: (r) => r.ragione_sociale || r.utente.cognome,
              render: (r) => (
                <div>
                  <Link href={`/admin/clienti/${r.id_utente}`} className="font-semibold text-blue-900 underline">
                    {r.ragione_sociale || `${r.utente.nome} ${r.utente.cognome}`}
                  </Link>
                  <p className="text-xs text-slate-600">{r.utente.email}</p>
                </div>
              ),
            },
            { key: 'tipo', label: 'Tipo', sortValue: (r) => r.tipologia_cliente, render: (r) => <StatusBadge value={r.tipologia_cliente} /> },
            { key: 'cf', label: 'CF / P.IVA', render: (r) => r.cf_partita_iva },
            { key: 'geo', label: 'Località', sortValue: (r) => r.nazione, render: (r) => `${r.citta}${r.provincia ? ` (${r.provincia})` : ''}, ${r.nazione}` },
            { key: 'inc', label: 'Incarichi', sortValue: (r) => r._count.incarichi, render: (r) => r._count.incarichi },
            { key: 'stato', label: 'Stato', render: (r) => <StatusBadge value={r.utente.attivo ? 'attivo' : 'disattivo'} /> },
            {
              key: 'azioni',
              label: 'Azioni',
              render: (r) =>
                r.utente.attivo ? (
                  <button type="button" onClick={() => deactivate(r.id_utente)} className="text-xs font-semibold text-rose-800 underline">
                    Disattiva (DL)
                  </button>
                ) : (
                  'Disattivato'
                ),
            },
          ]}
        />
      </section>
    </div>
  );
}
