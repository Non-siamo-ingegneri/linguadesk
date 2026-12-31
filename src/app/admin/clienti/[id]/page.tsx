'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { StatusBadge } from '@/components/StatusBadge';

interface ClientDetail {
  id_utente: number;
  tipologia_cliente: 'privato' | 'azienda';
  ragione_sociale: string | null;
  cf_partita_iva: string;
  indirizzo_fiscale: string;
  cap: string;
  citta: string;
  provincia: string | null;
  nazione: string;
  codice_sdi_pec: string | null;
  utente: {
    email: string;
    nome: string;
    cognome: string;
    telefono: string | null;
    data_registrazione: string;
    attivo: boolean;
  };
  incarichi: Array<{
    id_incarico: number;
    titolo: string;
    servizio: { nome_servizio: string };
    prenotazione: { stato_prenotazione: string } | null;
    traduzione: { stato_workflow: string } | null;
  }>;
}

export default function AdminClienteDettaglioPage() {
  const params = useParams<{ id: string }>();
  const [client, setClient] = useState<ClientDetail | null>(null);
  const [form, setForm] = useState({
    nome: '',
    cognome: '',
    telefono: '',
    tipologia_cliente: 'privato' as 'privato' | 'azienda',
    ragione_sociale: '',
    indirizzo_fiscale: '',
    cap: '',
    citta: '',
    provincia: '',
    nazione: '',
    codice_sdi_pec: '',
    attivo: true,
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/clients/${params.id}`);
      if (!res.ok) {
        setErr('Cliente non trovato.');
        return;
      }
      const j = await res.json();
      const c: ClientDetail = j.client;
      setClient(c);
      setForm({
        nome: c.utente.nome,
        cognome: c.utente.cognome,
        telefono: c.utente.telefono ?? '',
        tipologia_cliente: c.tipologia_cliente,
        ragione_sociale: c.ragione_sociale ?? '',
        indirizzo_fiscale: c.indirizzo_fiscale,
        cap: c.cap,
        citta: c.citta,
        provincia: c.provincia ?? '',
        nazione: c.nazione,
        codice_sdi_pec: c.codice_sdi_pec ?? '',
        attivo: c.utente.attivo,
      });
    } catch {
      setErr('Errore di rete.');
    }
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch(`/api/admin/clients/${params.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'Errore salvataggio cliente');
      else {
        setMsg('Scheda cliente aggiornata.');
        load();
      }
    } catch {
      setErr('Errore di rete.');
    }
  }

  if (err && !client) {
    return <p role="alert" className="rounded bg-rose-50 p-4 text-sm text-rose-900">{err}</p>;
  }
  if (!client) return <p className="text-sm text-slate-600">Caricamento scheda cliente...</p>;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Scheda Cliente: {client.ragione_sociale || `${client.utente.nome} ${client.utente.cognome}`}
            </h1>
            <p className="text-xs text-slate-600">
              Email: {client.utente.email} · CF/P.IVA: {client.cf_partita_iva} · Registrato il{' '}
              {new Date(client.utente.data_registrazione).toLocaleDateString('it-IT')}
            </p>
          </div>
          <div className="flex gap-2">
            <StatusBadge value={client.tipologia_cliente} />
            <StatusBadge value={client.utente.attivo ? 'attivo' : 'disattivo'} />
          </div>
        </div>

        {msg && <p role="status" aria-live="polite" className="mt-3 rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{msg}</p>}
        {err && <p role="alert" className="mt-3 rounded border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">{err}</p>}

        <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="cd-nome" className="block text-xs font-medium">Nome *</label>
            <input id="cd-nome" required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cd-cognome" className="block text-xs font-medium">Cognome *</label>
            <input id="cd-cognome" required value={form.cognome} onChange={(e) => setForm({ ...form, cognome: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cd-tel" className="block text-xs font-medium">Telefono</label>
            <input id="cd-tel" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cd-tipo" className="block text-xs font-medium">Tipologia</label>
            <select id="cd-tipo" value={form.tipologia_cliente} onChange={(e) => setForm({ ...form, tipologia_cliente: e.target.value as 'privato' | 'azienda' })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
              <option value="privato">privato</option>
              <option value="azienda">azienda</option>
            </select>
          </div>
          <div>
            <label htmlFor="cd-rag" className="block text-xs font-medium">Ragione Sociale</label>
            <input id="cd-rag" required={form.tipologia_cliente === 'azienda'} value={form.ragione_sociale} onChange={(e) => setForm({ ...form, ragione_sociale: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cd-sdi" className="block text-xs font-medium">SDI / PEC</label>
            <input id="cd-sdi" value={form.codice_sdi_pec} onChange={(e) => setForm({ ...form, codice_sdi_pec: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="cd-ind" className="block text-xs font-medium">Indirizzo Fiscale *</label>
            <input id="cd-ind" required value={form.indirizzo_fiscale} onChange={(e) => setForm({ ...form, indirizzo_fiscale: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cd-cap" className="block text-xs font-medium">CAP *</label>
            <input id="cd-cap" required value={form.cap} onChange={(e) => setForm({ ...form, cap: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cd-citta" className="block text-xs font-medium">Città *</label>
            <input id="cd-citta" required value={form.citta} onChange={(e) => setForm({ ...form, citta: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cd-prov" className="block text-xs font-medium">Provincia (2 lett.)</label>
            <input id="cd-prov" maxLength={2} value={form.provincia} onChange={(e) => setForm({ ...form, provincia: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cd-naz" className="block text-xs font-medium">Nazione *</label>
            <input id="cd-naz" required value={form.nazione} onChange={(e) => setForm({ ...form, nazione: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.attivo} onChange={(e) => setForm({ ...form, attivo: e.target.checked })} />
              <span>Account attivo</span>
            </label>
            <button type="submit" className="rounded-md bg-blue-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-800">
              Salva modifiche
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-bold text-slate-900">Storico Incarichi ({client.incarichi.length})</h2>
        <ul className="mt-3 divide-y divide-slate-200 text-sm">
          {client.incarichi.length === 0 && <li className="py-2 text-slate-500">Nessun incarico registrato.</li>}
          {client.incarichi.map((inc) => (
            <li key={inc.id_incarico} className="flex items-center justify-between py-2.5">
              <div>
                <Link href={`/admin/incarichi/${inc.id_incarico}`} className="font-semibold text-blue-900 underline">
                  #{inc.id_incarico} — {inc.titolo}
                </Link>
                <p className="text-xs text-slate-600">{inc.servizio.nome_servizio}</p>
              </div>
              <StatusBadge
                value={inc.prenotazione?.stato_prenotazione ?? inc.traduzione?.stato_workflow ?? 'attivo'}
              />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
