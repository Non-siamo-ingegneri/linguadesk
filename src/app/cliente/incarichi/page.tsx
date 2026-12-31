'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface IncaricoRow {
  id_incarico: number;
  titolo: string;
  lingua_sorgente: string;
  lingua_destinazione: string | null;
  data_creazione: string;
  attivo: boolean;
  servizio: { nome_servizio: string; categoria: string };
  prenotazione: { stato_prenotazione: string } | null;
  traduzione: { stato_workflow: string } | null;
}

export default function ClienteIncarichiPage() {
  const [rows, setRows] = useState<IncaricoRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [catFilter, setCatFilter] = useState('');

  useEffect(() => {
    fetch('/api/incarichi')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.incarichi ?? []))
      .catch(() => setError('Errore caricamento incarichi.'))
      .finally(() => setLoading(false));
  }, []);

  const visibleRows = catFilter ? rows.filter((r) => r.servizio.categoria === catFilter) : rows;

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">I Miei Incarichi</h1>
      <SimpleTable
        rows={visibleRows}
        loading={loading}
        error={error}
        getRowKey={(r) => r.id_incarico}
        searchPlaceholder="Cerca per titolo, servizio o lingua..."
        getSearchText={(r) =>
          `${r.titolo} ${r.servizio.nome_servizio} ${r.lingua_sorgente} ${r.lingua_destinazione ?? ''}`
        }
        filters={
          <select
            aria-label="Filtra per categoria"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="">Tutte le categorie</option>
            <option value="sincrono">Sincrono</option>
            <option value="asincrono">Asincrono</option>
          </select>
        }
        columns={[
          { key: 'id', label: 'ID', sortValue: (r) => r.id_incarico, render: (r) => `#${r.id_incarico}` },
          {
            key: 'titolo',
            label: 'Titolo',
            sortValue: (r) => r.titolo,
            render: (r) => (
              <Link href={`/cliente/incarichi/${r.id_incarico}`} className="font-semibold text-blue-900 underline">
                {r.titolo}
              </Link>
            ),
          },
          { key: 'servizio', label: 'Servizio', sortValue: (r) => r.servizio.nome_servizio, render: (r) => r.servizio.nome_servizio },
          {
            key: 'lingue',
            label: 'Lingue',
            render: (r) => `${r.lingua_sorgente}${r.lingua_destinazione ? ` → ${r.lingua_destinazione}` : ''}`,
          },
          {
            key: 'data',
            label: 'Creato',
            sortValue: (r) => r.data_creazione,
            render: (r) => new Date(r.data_creazione).toLocaleDateString('it-IT'),
          },
          {
            key: 'stato',
            label: 'Stato',
            render: (r) => (
              <StatusBadge
                value={r.prenotazione?.stato_prenotazione ?? r.traduzione?.stato_workflow ?? (r.attivo ? 'attivo' : 'annullato')}
              />
            ),
          },
        ]}
      />
    </section>
  );
}
