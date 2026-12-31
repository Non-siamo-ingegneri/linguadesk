'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface QuoteRow {
  id_preventivo: number;
  numero_preventivo: string;
  importo_netto: number;
  aliquota_iva: number;
  importo_totale: number;
  data_validita: string;
  stato_approvazione: string;
  incarico: { id_incarico: number; titolo: string; traduzione: { id_incarico: number } | null };
  transazioni: Array<{ stato_transazione: string }>;
}

export default function ClientePreventiviPage() {
  const router = useRouter();
  const [rows, setRows] = useState<QuoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');

  const load = () => {
    setLoading(true);
    fetch('/api/quotes')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.quotes ?? []))
      .catch(() => setError('Errore caricamento preventivi.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  async function decide(id: number, action: 'accept' | 'reject') {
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
        setMsg(action === 'accept' ? 'Preventivo accettato.' : 'Preventivo rifiutato.');
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  async function checkout(id: number) {
    setError(null);
    try {
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_preventivo: id }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Impossibile avviare il pagamento');
      else router.push(json.checkoutUrl);
    } catch {
      setError('Errore di rete.');
    }
  }

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_approvazione === statoFilter) : rows;

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Preventivi Ricevuti</h1>
      {msg && <p role="status" aria-live="polite" className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{msg}</p>}
      <SimpleTable
        rows={visibleRows}
        loading={loading}
        error={error}
        getRowKey={(r) => r.id_preventivo}
        searchPlaceholder="Cerca preventivo..."
        getSearchText={(r) => `${r.numero_preventivo} ${r.incarico.titolo}`}
        filters={
          <select
            aria-label="Filtra per stato preventivo"
            value={statoFilter}
            onChange={(e) => setStatoFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="">Tutti gli stati</option>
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
              <Link href={`/cliente/incarichi/${r.incarico.id_incarico}`} className="font-semibold text-blue-900 underline">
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
                Netto {Number(r.importo_netto).toFixed(2)} + IVA {Number(r.aliquota_iva)}% ={' '}
                <strong>{Number(r.importo_totale).toFixed(2)}</strong>
              </span>
            ),
          },
          { key: 'val', label: 'Validità', sortValue: (r) => r.data_validita, render: (r) => new Date(r.data_validita).toLocaleDateString('it-IT') },
          { key: 'stato', label: 'Stato', sortValue: (r) => r.stato_approvazione, render: (r) => <StatusBadge value={r.stato_approvazione} /> },
          {
            key: 'azioni',
            label: 'Azioni',
            render: (r) => {
              const paid = r.transazioni.some((t) => t.stato_transazione === 'completata');
              const canPay =
                !paid &&
                (r.stato_approvazione === 'approvato' ||
                  (!r.incarico.traduzione && r.stato_approvazione === 'inviato'));
              return (
                <div className="flex flex-wrap items-center gap-2">
                  <a href={`/api/quotes/${r.id_preventivo}/download`} className="text-xs font-medium text-blue-900 underline">
                    PDF
                  </a>
                  {r.stato_approvazione === 'inviato' && (
                    <>
                      <button type="button" onClick={() => decide(r.id_preventivo, 'accept')} className="rounded bg-emerald-700 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-800">
                        Accetta
                      </button>
                      <button type="button" onClick={() => decide(r.id_preventivo, 'reject')} className="rounded border border-rose-300 px-2 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-50">
                        Rifiuta
                      </button>
                    </>
                  )}
                  {canPay && (
                    <button type="button" onClick={() => checkout(r.id_preventivo)} className="rounded bg-blue-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-800">
                      Paga
                    </button>
                  )}
                </div>
              );
            },
          },
        ]}
      />
    </section>
  );
}
