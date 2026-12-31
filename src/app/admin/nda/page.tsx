'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface NdaAdminRow {
  id_nda: number;
  stato_firma: string;
  hash_doc_firmato: string | null;
  timestamp_firma_cliente: string | null;
  ip_firmatario_cliente: string | null;
  timestamp_controfirma_mediatrice: string | null;
  incarico: {
    id_incarico: number;
    titolo: string;
    cliente: { ragione_sociale: string | null; utente: { nome: string; cognome: string } };
  };
}

interface IncOpt {
  id_incarico: number;
  titolo: string;
  attivo: boolean;
  accordo_nda: { id_nda: number } | null;
}

export default function AdminNdaPage() {
  const [rows, setRows] = useState<NdaAdminRow[]>([]);
  const [incarichi, setIncarichi] = useState<IncOpt[]>([]);
  const [selectedInc, setSelectedInc] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([
      fetch('/api/nda').then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch('/api/incarichi').then((r) => (r.ok ? r.json() : { incarichi: [] })),
    ])
      .then(([n, inc]) => {
        setRows(n.ndas ?? []);
        const eligible: IncOpt[] = (inc.incarichi ?? []).filter(
          (i: IncOpt) => i.attivo && !i.accordo_nda
        );
        setIncarichi(eligible);
        setSelectedInc(eligible[0]?.id_incarico ?? 0);
      })
      .catch(() => setError('Errore caricamento accordi NDA.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  async function generateNda(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedInc) return;
    setError(null);
    setMsg(null);
    try {
      const res = await fetch('/api/nda', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_incarico: selectedInc }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Errore generazione NDA');
      else {
        setMsg('NDA PDF generato e inviato al cliente.');
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  async function countersign(id: number) {
    setError(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/nda/${id}/countersign`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Errore controfirma');
      else {
        setMsg('NDA controfirmato e sigillato.');
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_firma === statoFilter) : rows;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h1 className="text-xl font-bold text-slate-900">Gestione & Controfirma NDA</h1>
        {msg && <p role="status" aria-live="polite" className="mt-2 rounded border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-900">{msg}</p>}
        <form onSubmit={generateNda} className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-[260px]">
            <label htmlFor="nda-inc" className="block text-xs font-medium text-slate-700">Genera NDA per incarico</label>
            <select id="nda-inc" value={selectedInc} onChange={(e) => setSelectedInc(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
              {incarichi.length === 0 && <option value={0}>Nessun incarico privo di NDA</option>}
              {incarichi.map((i) => (
                <option key={i.id_incarico} value={i.id_incarico}>
                  #{i.id_incarico} — {i.titolo}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" disabled={!selectedInc} className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            Genera NDA PDF
          </button>
        </form>
      </section>

      <section>
        <SimpleTable
          rows={visibleRows}
          loading={loading}
          error={error}
          getRowKey={(r) => r.id_nda}
          searchPlaceholder="Cerca NDA, incarico o cliente..."
          getSearchText={(r) =>
            `${r.incarico.titolo} ${r.stato_firma} ${r.incarico.cliente.ragione_sociale ?? ''} ${r.incarico.cliente.utente.nome} ${r.incarico.cliente.utente.cognome}`
          }
          filters={
            <select aria-label="Filtra stato firma NDA" value={statoFilter} onChange={(e) => setStatoFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
              <option value="">Tutti gli stati</option>
              <option value="in_attesa_cliente">in_attesa_cliente</option>
              <option value="firmato_cliente">firmato_cliente</option>
              <option value="controfirmato">controfirmato</option>
            </select>
          }
          columns={[
            {
              key: 'inc',
              label: 'Incarico',
              sortValue: (r) => r.incarico.titolo,
              render: (r) => (
                <Link href={`/admin/incarichi/${r.incarico.id_incarico}`} className="font-semibold text-blue-900 underline">
                  {r.incarico.titolo}
                </Link>
              ),
            },
            { key: 'cli', label: 'Cliente', sortValue: (r) => r.incarico.cliente.ragione_sociale || r.incarico.cliente.utente.cognome, render: (r) => r.incarico.cliente.ragione_sociale || `${r.incarico.cliente.utente.nome} ${r.incarico.cliente.utente.cognome}` },
            { key: 'stato', label: 'Stato Firma', sortValue: (r) => r.stato_firma, render: (r) => <StatusBadge value={r.stato_firma} /> },
            {
              key: 'meta',
              label: 'Dati Probatori',
              render: (r) => (
                <div className="text-xs text-slate-600">
                  <p>Firma: {r.timestamp_firma_cliente ? `${new Date(r.timestamp_firma_cliente).toLocaleString('it-IT')} (${r.ip_firmatario_cliente ?? 'N/D'})` : '—'}</p>
                  <p>Controfirma: {r.timestamp_controfirma_mediatrice ? new Date(r.timestamp_controfirma_mediatrice).toLocaleString('it-IT') : '—'}</p>
                  {r.hash_doc_firmato && <p>SHA-256: <code>{r.hash_doc_firmato.slice(0, 12)}…</code></p>}
                </div>
              ),
            },
            {
              key: 'az',
              label: 'Azioni',
              render: (r) => (
                <div className="flex flex-wrap gap-3 text-xs font-semibold">
                  <a href={`/api/nda/${r.id_nda}/download?inline=1`} target="_blank" rel="noreferrer" className="text-teal-800 underline">
                    Anteprima<span className="sr-only"> (apre in una nuova scheda)</span>
                  </a>
                  <a href={`/api/nda/${r.id_nda}/download`} className="text-blue-900 underline">
                    Scarica PDF
                  </a>
                  {r.stato_firma === 'firmato_cliente' && (
                    <button type="button" onClick={() => countersign(r.id_nda)} className="text-teal-800 underline">
                      Controfirma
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
