'use client';

import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface InvoiceRow {
  id_fattura: number;
  numero_fattura: string;
  data_emissione: string;
  imponibile: number;
  importo_iva: number;
  importo_totale: number;
  stato_fattura: string;
  transazione: { preventivo: { incarico: { titolo: string } } };
}

export default function ClienteFatturePage() {
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');

  useEffect(() => {
    fetch('/api/invoices')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.invoices ?? []))
      .catch(() => setError('Errore caricamento fatture.'))
      .finally(() => setLoading(false));
  }, []);

  const visibleRows = rows.filter((r) => {
    if (statoFilter && r.stato_fattura !== statoFilter) return false;
    if (yearFilter && !r.data_emissione.startsWith(yearFilter)) return false;
    return true;
  });

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Fatture & Ricevute</h1>
      <SimpleTable
        rows={visibleRows}
        loading={loading}
        error={error}
        getRowKey={(r) => r.id_fattura}
        searchPlaceholder="Cerca numero fattura o incarico..."
        getSearchText={(r) => `${r.numero_fattura} ${r.transazione.preventivo.incarico.titolo}`}
        filters={
          <>
            <select
              aria-label="Filtra per stato fattura"
              value={statoFilter}
              onChange={(e) => setStatoFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
            >
              <option value="">Tutti gli stati</option>
              <option value="emessa">emessa</option>
              <option value="stornata">stornata</option>
            </select>
            <input
              type="text"
              aria-label="Filtra per anno (YYYY)"
              placeholder="Anno (es. 2026)"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="w-32 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
            />
          </>
        }
        columns={[
          { key: 'num', label: 'Numero', sortValue: (r) => r.numero_fattura, render: (r) => r.numero_fattura },
          { key: 'data', label: 'Data', sortValue: (r) => r.data_emissione, render: (r) => new Date(r.data_emissione).toLocaleDateString('it-IT') },
          { key: 'inc', label: 'Incarico', render: (r) => r.transazione.preventivo.incarico.titolo },
          {
            key: 'tot',
            label: 'Importi (EUR)',
            sortValue: (r) => Number(r.importo_totale),
            render: (r) => (
              <span className="text-xs">
                Imp. {Number(r.imponibile).toFixed(2)} + IVA {Number(r.importo_iva).toFixed(2)} ={' '}
                <strong>{Number(r.importo_totale).toFixed(2)}</strong>
              </span>
            ),
          },
          { key: 'stato', label: 'Stato', sortValue: (r) => r.stato_fattura, render: (r) => <StatusBadge value={r.stato_fattura} /> },
          {
            key: 'pdf',
            label: 'PDF',
            render: (r) => (
              <a href={`/api/invoices/${r.id_fattura}/download`} className="font-medium text-blue-900 underline">
                Scarica PDF
              </a>
            ),
          },
        ]}
      />
    </section>
  );
}
