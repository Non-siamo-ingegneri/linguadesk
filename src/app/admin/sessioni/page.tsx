'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface SessionRow {
  id_incarico: number;
  data_ora_inizio: string;
  durata_minuti: number;
  provider_video: string;
  url_meeting: string | null;
  id_meeting_esterno: string | null;
  stato_prenotazione: string;
  incarico: { titolo: string; cliente: { ragione_sociale: string | null; utente: { nome: string; cognome: string } } };
}

export default function AdminSessioniPage() {
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');

  useEffect(() => {
    fetch('/api/bookings')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.bookings ?? []))
      .catch(() => setError('Errore caricamento sessioni live.'))
      .finally(() => setLoading(false));
  }, []);

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_prenotazione === statoFilter) : rows;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Gestione Sessioni Live</h1>
        <Link href="/admin/incarichi" className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800">
          Inserimento manuale
        </Link>
      </div>
      <SimpleTable
        rows={visibleRows}
        loading={loading}
        error={error}
        getRowKey={(r) => r.id_incarico}
        searchPlaceholder="Cerca sessione o cliente..."
        getSearchText={(r) =>
          `${r.incarico.titolo} ${r.incarico.cliente.ragione_sociale ?? ''} ${r.incarico.cliente.utente.nome} ${r.incarico.cliente.utente.cognome}`
        }
        filters={
          <select aria-label="Filtra stato sessione" value={statoFilter} onChange={(e) => setStatoFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
            <option value="">Tutti gli stati</option>
            <option value="in_attesa">in_attesa</option>
            <option value="confermata">confermata</option>
            <option value="completata">completata</option>
            <option value="annullata">annullata</option>
          </select>
        }
        columns={[
          {
            key: 'titolo',
            label: 'Sessione',
            sortValue: (r) => r.incarico.titolo,
            render: (r) => (
              <Link href={`/admin/incarichi/${r.id_incarico}`} className="font-semibold text-blue-900 underline">
                {r.incarico.titolo}
              </Link>
            ),
          },
          { key: 'cli', label: 'Cliente', sortValue: (r) => r.incarico.cliente.ragione_sociale || r.incarico.cliente.utente.cognome, render: (r) => r.incarico.cliente.ragione_sociale || `${r.incarico.cliente.utente.nome} ${r.incarico.cliente.utente.cognome}` },
          { key: 'data', label: 'Data/Ora', sortValue: (r) => r.data_ora_inizio, render: (r) => `${new Date(r.data_ora_inizio).toLocaleString('it-IT')} (${r.durata_minuti}m)` },
          { key: 'stato', label: 'Stato', sortValue: (r) => r.stato_prenotazione, render: (r) => <StatusBadge value={r.stato_prenotazione} /> },
          {
            key: 'link',
            label: 'Meeting',
            render: (r) =>
              r.url_meeting ? (
                <a href={r.url_meeting} target="_blank" rel="noreferrer" className="font-medium text-teal-800 underline">
                  Avvia ({r.id_meeting_esterno ?? r.provider_video})
                  <span className="sr-only"> (apre in una nuova scheda)</span>
                </a>
              ) : (
                '—'
              ),
          },
        ]}
      />
    </section>
  );
}
