'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

interface TxSummary {
  id_transazione: number;
  importo: number;
  valuta: string;
  stato_transazione: string;
  preventivo: { numero_preventivo: string; incarico: { id_incarico: number; titolo: string } };
}

export default function LocalCheckoutPage() {
  const params = useParams<{ txId: string }>();
  const router = useRouter();
  const [tx, setTx] = useState<TxSummary | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/payments')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const found = (j?.payments ?? []).find(
          (p: TxSummary) => p.id_transazione === Number(params.txId)
        );
        if (found) setTx(found);
      })
      .catch(() => {});
  }, [params.txId]);

  async function simulate(outcome: 'succeeded' | 'failed') {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch('/api/payments/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_transazione: Number(params.txId),
          outcome,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatus(json.error ?? 'Errore durante la simulazione');
        return;
      }
      if (outcome === 'succeeded') {
        router.push('/cliente/fatture');
      } else {
        setStatus('Pagamento simulato come rifiutato. Puoi riprovare entro i termini di validità.');
      }
    } catch {
      setStatus('Errore di rete durante la comunicazione con il gateway sandbox.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-6">
      <h1 className="text-xl font-bold text-slate-900">
        Gateway Pagamenti Locale (Sandbox) — Transazione #{params.txId}
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        Simulazione locale del checkout PCI-DSS: nessun dato carta viene salvato sui server LinguaDesk. L’esito invia un webhook firmato HMAC.
      </p>
      {tx && (
        <div className="mt-3 rounded-md bg-slate-50 p-3 text-sm">
          <p><strong>Preventivo:</strong> {tx.preventivo.numero_preventivo} — {tx.preventivo.incarico.titolo}</p>
          <p><strong>Importo:</strong> {tx.valuta} {Number(tx.importo).toFixed(2)}</p>
        </div>
      )}
      {status && (
        <p role="alert" className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {status}
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => simulate('succeeded')}
          className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
        >
          Simula Pagamento Riuscito
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => simulate('failed')}
          className="rounded-md border border-rose-300 px-4 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-50"
        >
          Simula Pagamento Fallito
        </button>
        <Link href="/cliente/preventivi" className="ml-auto self-center text-xs font-semibold text-blue-900 underline">
          Torna ai preventivi
        </Link>
      </div>
    </section>
  );
}
