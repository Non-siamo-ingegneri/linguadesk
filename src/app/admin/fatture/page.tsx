'use client';

import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface InvoiceAdminRow {
  id_fattura: number;
  numero_fattura: string;
  data_emissione: string;
  imponibile: number;
  importo_iva: number;
  importo_totale: number;
  stato_fattura: string;
  transazione: {
    preventivo: {
      incarico: {
        titolo: string;
        cliente: { ragione_sociale: string | null; utente: { nome: string; cognome: string } };
      };
    };
  };
}

interface UnbilledTx {
  id_transazione: number;
  importo: number;
  stato_transazione: string;
  fattura: { id_fattura: number } | null;
  preventivo: { numero_preventivo: string; incarico: { titolo: string } };
}

export default function AdminFatturePage() {
  const [rows, setRows] = useState<InvoiceAdminRow[]>([]);
  const [unbilled, setUnbilled] = useState<UnbilledTx[]>([]);
  const [txId, setTxId] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([
      fetch('/api/invoices').then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch('/api/payments').then((r) => (r.ok ? r.json() : { payments: [] })),
    ])
      .then(([inv, pay]) => {
        setRows(inv.invoices ?? []);
        const eligible: UnbilledTx[] = (pay.payments ?? []).filter(
          (p: UnbilledTx) => p.stato_transazione === 'completata' && !p.fattura
        );
        setUnbilled(eligible);
        setTxId(eligible[0]?.id_transazione ?? 0);
      })
      .catch(() => setError('Errore caricamento fatture.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  async function emitManual(e: React.FormEvent) {
    e.preventDefault();
    if (!txId) return;
    setError(null);
    setMsg(null);
    try {
      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_transazione: txId }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Errore emissione fattura');
      else {
        setMsg(`Fattura ${json.invoice.numero_fattura} emessa.`);
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  async function storna(id: number) {
    if (!confirm('Confermi lo storno contabile della fattura?')) return;
    setError(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/invoices/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'storna' }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Errore storno fattura');
      else {
        setMsg('Fattura stornata contabilmente.');
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  const visibleRows = rows.filter((r) => {
    if (statoFilter && r.stato_fattura !== statoFilter) return false;
    if (yearFilter && !r.data_emissione.startsWith(yearFilter)) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h1 className="text-xl font-bold text-slate-900">Fatturazione Fiscale</h1>
        {msg && <p role="status" aria-live="polite" className="mt-2 rounded border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-900">{msg}</p>}
        <form onSubmit={emitManual} className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-[260px]">
            <label htmlFor="fat-tx" className="block text-xs font-medium text-slate-700">Emissione manuale da transazione saldata</label>
            <select id="fat-tx" value={txId} onChange={(e) => setTxId(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
              {unbilled.length === 0 && <option value={0}>Tutte le transazioni saldate sono già fatturate</option>}
              {unbilled.map((t) => (
                <option key={t.id_transazione} value={t.id_transazione}>
                  TX #{t.id_transazione} — {t.preventivo.numero_preventivo} (EUR {Number(t.importo).toFixed(2)})
                </option>
              ))}
            </select>
          </div>
          <button type="submit" disabled={!txId} className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            Emetti fattura PDF
          </button>
        </form>
      </section>

      <section>
        <SimpleTable
          rows={visibleRows}
          loading={loading}
          error={error}
          getRowKey={(r) => r.id_fattura}
          searchPlaceholder="Cerca fattura, incarico o cliente..."
          getSearchText={(r) => {
            const c = r.transazione.preventivo.incarico.cliente;
            return `${r.numero_fattura} ${r.transazione.preventivo.incarico.titolo} ${c.ragione_sociale ?? ''} ${c.utente.nome} ${c.utente.cognome}`;
          }}
          filters={
            <>
              <select aria-label="Filtra stato fattura" value={statoFilter} onChange={(e) => setStatoFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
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
            {
              key: 'cli',
              label: 'Cliente',
              sortValue: (r) => r.transazione.preventivo.incarico.cliente.ragione_sociale || r.transazione.preventivo.incarico.cliente.utente.cognome,
              render: (r) => {
                const c = r.transazione.preventivo.incarico.cliente;
                return c.ragione_sociale || `${c.utente.nome} ${c.utente.cognome}`;
              },
            },
            {
              key: 'tot',
              label: 'Importi (EUR)',
              sortValue: (r) => Number(r.importo_totale),
              render: (r) => (
                <span className="text-xs">
                  Imp. {Number(r.imponibile).toFixed(2)} + IVA {Number(r.importo_iva).toFixed(2)} = <strong>{Number(r.importo_totale).toFixed(2)}</strong>
                </span>
              ),
            },
            { key: 'stato', label: 'Stato', sortValue: (r) => r.stato_fattura, render: (r) => <StatusBadge value={r.stato_fattura} /> },
            {
              key: 'az',
              label: 'Azioni',
              render: (r) => (
                <div className="flex gap-3 text-xs font-semibold">
                  <a href={`/api/invoices/${r.id_fattura}/download`} className="text-blue-900 underline">
                    Scarica PDF
                  </a>
                  {r.stato_fattura === 'emessa' && (
                    <button type="button" onClick={() => storna(r.id_fattura)} className="text-rose-800 underline">
                      Storna (U*)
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
