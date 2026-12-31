'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface PaymentAdminRow {
  id_transazione: number;
  importo: number;
  valuta: string;
  metodo_pagamento: string;
  id_gateway_esterno: string | null;
  stato_transazione: string;
  codice_ricevuta: string | null;
  data_transazione: string;
  preventivo: { numero_preventivo: string; incarico: { id_incarico: number; titolo: string } };
}

export default function AdminIncassiPage() {
  const [rows, setRows] = useState<PaymentAdminRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');

  useEffect(() => {
    fetch('/api/payments')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.payments ?? []))
      .catch(() => setError('Errore caricamento transazioni incassi.'))
      .finally(() => setLoading(false));
  }, []);

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_transazione === statoFilter) : rows;

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Riconciliazione Incassi (Sola Lettura)</h1>
      <SimpleTable
        rows={visibleRows}
        loading={loading}
        error={error}
        getRowKey={(r) => r.id_transazione}
        searchPlaceholder="Cerca ID gateway, ricevuta o preventivo..."
        getSearchText={(r) =>
          `${r.id_gateway_esterno ?? ''} ${r.codice_ricevuta ?? ''} ${r.preventivo.numero_preventivo} ${r.preventivo.incarico.titolo}`
        }
        filters={
          <select aria-label="Filtra stato transazione" value={statoFilter} onChange={(e) => setStatoFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
            <option value="">Tutti gli stati</option>
            <option value="iniziata">iniziata</option>
            <option value="completata">completata</option>
            <option value="fallita">fallita</option>
            <option value="rimborsata">rimborsata</option>
          </select>
        }
        columns={[
          { key: 'id', label: 'ID', sortValue: (r) => r.id_transazione, render: (r) => `#${r.id_transazione}` },
          {
            key: 'prev',
            label: 'Preventivo / Incarico',
            render: (r) => (
              <Link href={`/admin/incarichi/${r.preventivo.incarico.id_incarico}`} className="font-semibold text-blue-900 underline">
                {r.preventivo.numero_preventivo} ({r.preventivo.incarico.titolo})
              </Link>
            ),
          },
          { key: 'data', label: 'Data', sortValue: (r) => r.data_transazione, render: (r) => new Date(r.data_transazione).toLocaleString('it-IT') },
          { key: 'imp', label: 'Importo / Metodo', sortValue: (r) => Number(r.importo), render: (r) => `${r.valuta} ${Number(r.importo).toFixed(2)} (${r.metodo_pagamento})` },
          { key: 'gw', label: 'Gateway / Ricevuta', render: (r) => <code className="text-xs">{r.codice_ricevuta ?? r.id_gateway_esterno ?? '—'}</code> },
          { key: 'stato', label: 'Stato', sortValue: (r) => r.stato_transazione, render: (r) => <StatusBadge value={r.stato_transazione} /> },
        ]}
      />
    </section>
  );
}
