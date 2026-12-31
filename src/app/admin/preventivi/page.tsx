'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface QuoteAdminRow {
  id_preventivo: number;
  numero_preventivo: string;
  importo_netto: number;
  aliquota_iva: number;
  importo_totale: number;
  data_validita: string;
  stato_approvazione: string;
  id_incarico: number;
  incarico: { id_incarico: number; titolo: string };
  transazioni: Array<{ stato_transazione: string }>;
}

interface IncOpt {
  id_incarico: number;
  titolo: string;
  attivo: boolean;
}

export default function AdminPreventiviPage() {
  const [rows, setRows] = useState<QuoteAdminRow[]>([]);
  const [incarichi, setIncarichi] = useState<IncOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');

  const [idIncarico, setIdIncarico] = useState(0);
  const [netto, setNetto] = useState('');
  const [iva, setIva] = useState('22');
  const [validita, setValidita] = useState('');
  const [statoInit, setStatoInit] = useState<'inviato' | 'bozza'>('inviato');

  const load = () => {
    setLoading(true);
    Promise.all([
      fetch('/api/quotes').then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch('/api/incarichi').then((r) => (r.ok ? r.json() : { incarichi: [] })),
    ])
      .then(([q, inc]) => {
        setRows(q.quotes ?? []);
        const activeInc: IncOpt[] = (inc.incarichi ?? []).filter((i: IncOpt) => i.attivo);
        setIncarichi(activeInc);
        if (activeInc[0] && !idIncarico) setIdIncarico(activeInc[0].id_incarico);
      })
      .catch(() => setError('Errore caricamento preventivi.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setValidita(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createQuote(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    try {
      const res = await fetch('/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_incarico: idIncarico,
          ...(netto ? { importo_netto: Number(netto) } : {}),
          aliquota_iva: Number(iva),
          data_validita: validita,
          stato_approvazione: statoInit,
        }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Errore creazione preventivo');
      else {
        setMsg(`Preventivo ${json.quote.numero_preventivo} creato.`);
        setNetto('');
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  async function actionQuote(id: number, action: 'send' | 'cancel') {
    if (action === 'cancel' && !confirm('Annullare logicamente (DL) il preventivo?')) return;
    setError(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/quotes/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Operazione non riuscita');
      else {
        setMsg(action === 'send' ? 'Preventivo inviato.' : 'Preventivo annullato.');
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  function copyQuote(q: QuoteAdminRow) {
    setIdIncarico(q.id_incarico);
    setNetto(String(q.importo_netto));
    setIva(String(q.aliquota_iva));
    setStatoInit('bozza');
  }

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_approvazione === statoFilter) : rows;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h1 className="text-xl font-bold text-slate-900">Preventivazione</h1>
        {msg && <p role="status" aria-live="polite" className="mt-2 rounded border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-900">{msg}</p>}
        <form onSubmit={createQuote} className="mt-3 grid gap-3 sm:grid-cols-5">
          <div className="sm:col-span-2">
            <label htmlFor="pq-inc" className="block text-xs font-medium text-slate-700">Incarico *</label>
            <select id="pq-inc" value={idIncarico} onChange={(e) => setIdIncarico(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
              {incarichi.map((i) => (
                <option key={i.id_incarico} value={i.id_incarico}>
                  #{i.id_incarico} — {i.titolo}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pq-net" className="block text-xs font-medium text-slate-700">Netto EUR (opz. per trad.)</label>
            <input id="pq-net" type="number" step="0.01" value={netto} onChange={(e) => setNetto(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="pq-iva" className="block text-xs font-medium text-slate-700">IVA % *</label>
            <input id="pq-iva" type="number" step="0.01" required value={iva} onChange={(e) => setIva(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="pq-val" className="block text-xs font-medium text-slate-700">Validità *</label>
            <input id="pq-val" type="date" required value={validita} onChange={(e) => setValidita(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="pq-st" className="block text-xs font-medium text-slate-700">Stato</label>
            <select id="pq-st" value={statoInit} onChange={(e) => setStatoInit(e.target.value as 'inviato' | 'bozza')} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
              <option value="inviato">Invia subito</option>
              <option value="bozza">Salva bozza</option>
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={!idIncarico} className="rounded-md bg-blue-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
              Crea preventivo
            </button>
          </div>
        </form>
      </section>

      <section>
        <SimpleTable
          rows={visibleRows}
          loading={loading}
          error={error}
          getRowKey={(r) => r.id_preventivo}
          searchPlaceholder="Cerca preventivo..."
          getSearchText={(r) => `${r.numero_preventivo} ${r.incarico.titolo}`}
          filters={
            <select aria-label="Filtra stato preventivo" value={statoFilter} onChange={(e) => setStatoFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
              <option value="">Tutti gli stati</option>
              <option value="bozza">bozza</option>
              <option value="inviato">inviato</option>
              <option value="approvato">approvato</option>
              <option value="rifiutato">rifiutato</option>
              <option value="scaduto">scaduto</option>
              <option value="annullato">annullato</option>
            </select>
          }
          columns={[
            { key: 'num', label: 'Numero', sortValue: (r) => r.numero_preventivo, render: (r) => r.numero_preventivo },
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
            {
              key: 'tot',
              label: 'Importi (EUR)',
              sortValue: (r) => Number(r.importo_totale),
              render: (r) => (
                <span className="text-xs">
                  Netto {Number(r.importo_netto).toFixed(2)} + IVA {Number(r.aliquota_iva)}% = <strong>{Number(r.importo_totale).toFixed(2)}</strong>
                </span>
              ),
            },
            { key: 'val', label: 'Validità', sortValue: (r) => r.data_validita, render: (r) => new Date(r.data_validita).toLocaleDateString('it-IT') },
            { key: 'stato', label: 'Stato', sortValue: (r) => r.stato_approvazione, render: (r) => <StatusBadge value={r.stato_approvazione} /> },
            {
              key: 'az',
              label: 'Azioni',
              render: (r) => {
                const paid = r.transazioni.some((t) => t.stato_transazione === 'completata');
                return (
                  <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    <a href={`/api/quotes/${r.id_preventivo}/download`} className="text-blue-900 underline">PDF</a>
                    <button type="button" onClick={() => copyQuote(r)} className="text-teal-800 underline">Copia</button>
                    {r.stato_approvazione === 'bozza' && (
                      <button type="button" onClick={() => actionQuote(r.id_preventivo, 'send')} className="text-blue-900 underline">Invia</button>
                    )}
                    {!paid && r.stato_approvazione !== 'annullato' && (
                      <button type="button" onClick={() => actionQuote(r.id_preventivo, 'cancel')} className="text-rose-800 underline">Annulla (DL)</button>
                    )}
                  </div>
                );
              },
            },
          ]}
        />
      </section>
    </div>
  );
}
