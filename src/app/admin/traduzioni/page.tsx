'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface AdminTradRow {
  id_incarico: number;
  unita_misura: string;
  quantita_metrica: number;
  scadenza_consegna: string;
  stato_workflow: string;
  incarico: {
    titolo: string;
    lingua_sorgente: string;
    lingua_destinazione: string | null;
    cliente: { ragione_sociale: string | null; utente: { nome: string; cognome: string } };
  };
}

export default function AdminTraduzioniPage() {
  const [rows, setRows] = useState<AdminTradRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');

  useEffect(() => {
    fetch('/api/translations')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.translations ?? []))
      .catch(() => setError('Errore caricamento traduzioni.'))
      .finally(() => setLoading(false));
  }, []);

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_workflow === statoFilter) : rows;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Workflow Traduzioni Asincrone</h1>
        <Link href="/admin/incarichi" className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800">
          Inserimento manuale
        </Link>
      </div>
      <SimpleTable
        rows={visibleRows}
        loading={loading}
        error={error}
        getRowKey={(r) => r.id_incarico}
        searchPlaceholder="Cerca traduzione, cliente o stato..."
        getSearchText={(r) =>
          `${r.incarico.titolo} ${r.stato_workflow} ${r.incarico.cliente.ragione_sociale ?? ''} ${r.incarico.cliente.utente.nome} ${r.incarico.cliente.utente.cognome}`
        }
        filters={
          <select aria-label="Filtra stato workflow" value={statoFilter} onChange={(e) => setStatoFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
            <option value="">Tutti gli stati</option>
            <option value="da_prendere_in_carico">da_prendere_in_carico</option>
            <option value="in_traduzione">in_traduzione</option>
            <option value="in_revisione">in_revisione</option>
            <option value="consegnato">consegnato</option>
            <option value="annullato">annullato</option>
          </select>
        }
        columns={[
          {
            key: 'titolo',
            label: 'Incarico',
            sortValue: (r) => r.incarico.titolo,
            render: (r) => (
              <Link href={`/admin/incarichi/${r.id_incarico}`} className="font-semibold text-blue-900 underline">
                {r.incarico.titolo}
              </Link>
            ),
          },
          { key: 'cli', label: 'Cliente', sortValue: (r) => r.incarico.cliente.ragione_sociale || r.incarico.cliente.utente.cognome, render: (r) => r.incarico.cliente.ragione_sociale || `${r.incarico.cliente.utente.nome} ${r.incarico.cliente.utente.cognome}` },
          { key: 'lingue', label: 'Coppia', render: (r) => `${r.incarico.lingua_sorgente} → ${r.incarico.lingua_destinazione}` },
          { key: 'met', label: 'Metrica', sortValue: (r) => r.quantita_metrica, render: (r) => `${r.quantita_metrica} ${r.unita_misura}` },
          { key: 'scad', label: 'Scadenza', sortValue: (r) => r.scadenza_consegna, render: (r) => new Date(r.scadenza_consegna).toLocaleString('it-IT') },
          { key: 'stato', label: 'Workflow', sortValue: (r) => r.stato_workflow, render: (r) => <StatusBadge value={r.stato_workflow} /> },
        ]}
      />
    </section>
  );
}
