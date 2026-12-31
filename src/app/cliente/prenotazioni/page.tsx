'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface BookingRow {
  id_incarico: number;
  data_ora_inizio: string;
  durata_minuti: number;
  provider_video: string;
  url_meeting: string | null;
  stato_prenotazione: string;
  incarico: { titolo: string; servizio: { nome_servizio: string } };
}

export default function ClientePrenotazioniPage() {
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');

  useEffect(() => {
    fetch('/api/bookings')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.bookings ?? []))
      .catch(() => setError('Errore caricamento prenotazioni.'))
      .finally(() => setLoading(false));
  }, []);

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_prenotazione === statoFilter) : rows;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Le Mie Prenotazioni</h1>
        <Link href="/cliente/booking" className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800">
          Nuova Prenotazione
        </Link>
      </div>
      <SimpleTable
        rows={visibleRows}
        loading={loading}
        error={error}
        getRowKey={(r) => r.id_incarico}
        searchPlaceholder="Cerca prenotazione..."
        getSearchText={(r) => `${r.incarico.titolo} ${r.provider_video}`}
        filters={
          <select
            aria-label="Filtra per stato prenotazione"
            value={statoFilter}
            onChange={(e) => setStatoFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          >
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
              <Link href={`/cliente/incarichi/${r.id_incarico}`} className="font-semibold text-blue-900 underline">
                {r.incarico.titolo}
              </Link>
            ),
          },
          {
            key: 'data',
            label: 'Data/Ora',
            sortValue: (r) => r.data_ora_inizio,
            render: (r) => `${new Date(r.data_ora_inizio).toLocaleString('it-IT')} (${r.durata_minuti} min)`,
          },
          { key: 'stato', label: 'Stato', sortValue: (r) => r.stato_prenotazione, render: (r) => <StatusBadge value={r.stato_prenotazione} /> },
          {
            key: 'meeting',
            label: 'Meeting & Gestione',
            render: (r) => (
              <div className="flex flex-wrap gap-2 text-xs">
                {r.url_meeting ? (
                  <a href={r.url_meeting} target="_blank" rel="noreferrer" className="font-medium text-teal-800 underline">
                    Apri link<span className="sr-only"> (apre in una nuova scheda)</span>
                  </a>
                ) : (
                  <span className="text-slate-600">Dopo pagamento</span>
                )}
                <Link href={`/cliente/incarichi/${r.id_incarico}`} className="font-medium text-blue-900 underline">
                  Dettaglio / Riprogramma
                </Link>
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
