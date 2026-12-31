'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface NdaRow {
  id_nda: number;
  stato_firma: string;
  hash_doc_firmato: string | null;
  timestamp_firma_cliente: string | null;
  ip_firmatario_cliente: string | null;
  timestamp_controfirma_mediatrice: string | null;
  incarico: {
    id_incarico: number;
    titolo: string;
    cliente: { utente: { nome: string; cognome: string } };
  };
}

export default function ClienteNdaPage() {
  const [rows, setRows] = useState<NdaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');
  const [signingId, setSigningId] = useState<number | null>(null);
  const [signerName, setSignerName] = useState('');
  const [accepted, setAccepted] = useState(false);

  const load = () => {
    setLoading(true);
    fetch('/api/nda')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.ndas ?? []))
      .catch(() => setError('Errore nel caricamento accordi NDA.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  async function submitSign(nda: NdaRow) {
    setError(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/nda/${nda.id_nda}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accettato: true,
          firmatario_nome:
            signerName.trim() || `${nda.incarico.cliente.utente.nome} ${nda.incarico.cliente.utente.cognome}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Errore firma NDA');
      else {
        setMsg(`NDA #${nda.id_nda} firmato digitalmente.`);
        setSigningId(null);
        setAccepted(false);
        load();
      }
    } catch {
      setError('Errore di rete durante la firma NDA.');
    }
  }

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_firma === statoFilter) : rows;

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Firma & Archivio NDA</h1>
      {msg && (
        <p role="status" aria-live="polite" className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
          {msg}
        </p>
      )}
      <SimpleTable
        rows={visibleRows}
        loading={loading}
        error={error}
        getRowKey={(r) => r.id_nda}
        searchPlaceholder="Cerca incarico..."
        getSearchText={(r) => `${r.incarico.titolo} ${r.stato_firma}`}
        filters={
          <select
            aria-label="Filtra per stato firma NDA"
            value={statoFilter}
            onChange={(e) => setStatoFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="">Tutti gli stati</option>
            <option value="in_attesa_cliente">in_attesa_cliente</option>
            <option value="firmato_cliente">firmato_cliente</option>
            <option value="controfirmato">controfirmato</option>
          </select>
        }
        columns={[
          {
            key: 'incarico',
            label: 'Incarico',
            sortValue: (r) => r.incarico.titolo,
            render: (r) => (
              <Link href={`/cliente/incarichi/${r.incarico.id_incarico}`} className="font-semibold text-blue-900 underline">
                {r.incarico.titolo}
              </Link>
            ),
          },
          { key: 'stato', label: 'Stato Firma', sortValue: (r) => r.stato_firma, render: (r) => <StatusBadge value={r.stato_firma} /> },
          {
            key: 'meta',
            label: 'Tracciamento Probatorio',
            render: (r) => (
              <div className="space-y-0.5 text-xs text-slate-600">
                <p>
                  Firma Cl.:{' '}
                  {r.timestamp_firma_cliente
                    ? `${new Date(r.timestamp_firma_cliente).toLocaleString('it-IT')} (IP ${r.ip_firmatario_cliente ?? 'N/D'})`
                    : 'In attesa'}
                </p>
                <p>
                  Controfirma:{' '}
                  {r.timestamp_controfirma_mediatrice
                    ? new Date(r.timestamp_controfirma_mediatrice).toLocaleString('it-IT')
                    : 'In attesa'}
                </p>
                {r.hash_doc_firmato && (
                  <p>
                    SHA-256: <code>{r.hash_doc_firmato.slice(0, 16)}…</code>
                  </p>
                )}
              </div>
            ),
          },
          {
            key: 'azioni',
            label: 'Azioni',
            render: (r) => (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap gap-2">
                  <a href={`/api/nda/${r.id_nda}/download?inline=1`} target="_blank" rel="noreferrer" className="font-medium text-teal-800 underline">
                    Anteprima<span className="sr-only"> (apre in una nuova scheda)</span>
                  </a>
                  <a href={`/api/nda/${r.id_nda}/download`} className="font-medium text-blue-900 underline">
                    Scarica PDF
                  </a>
                  {r.stato_firma === 'in_attesa_cliente' && signingId !== r.id_nda && (
                    <button
                      type="button"
                      onClick={() => {
                        setSigningId(r.id_nda);
                        setAccepted(false);
                        setSignerName(`${r.incarico.cliente.utente.nome} ${r.incarico.cliente.utente.cognome}`);
                      }}
                      className="rounded bg-teal-700 px-2 py-0.5 font-semibold text-white hover:bg-teal-800"
                    >
                      Firma ora
                    </button>
                  )}
                </div>
                {signingId === r.id_nda && (
                  <div className="space-y-1.5 rounded border border-slate-200 bg-slate-50 p-2">
                    <label htmlFor={`sign-${r.id_nda}`} className="block font-medium text-slate-700">
                      Firmatario *
                    </label>
                    <input
                      id={`sign-${r.id_nda}`}
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                      <span>Accetto le clausole NDA</span>
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!accepted}
                        onClick={() => submitSign(r)}
                        className="rounded bg-teal-700 px-2 py-1 font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        Conferma firma
                      </button>
                      <button type="button" onClick={() => setSigningId(null)} className="text-slate-600 underline">
                        Annulla
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
