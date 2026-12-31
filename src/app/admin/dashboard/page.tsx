'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

interface AnalyticsData {
  summary: {
    totalClients: number;
    totalIncarichi: number;
    fattureEmesseCount: number;
    fattureStornateCount: number;
    revenueTotal: number;
    revenueImponibile: number;
  };
  geography: Array<{ nazione: string; provincia: string | null; citta: string; count: number }>;
  clientTypes: Array<{ tipologia_cliente: string; count: number }>;
  languagePairs: Array<{ pair: string; count: number }>;
  servicesVolume: Array<{ nome: string; categoria: string; count: number; revenueTotal: number }>;
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const load = useCallback(async (f?: string, t?: string) => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (f) params.set('from', f);
    if (t) params.set('to', t);
    const qs = params.toString() ? `?${params.toString()}` : '';
    try {
      const res = await fetch(`/api/analytics${qs}`);
      const json = await res.json();
      if (!res.ok || !json.summary) {
        setError(json.error ?? 'Impossibile caricare i KPI.');
        setData(null);
      } else {
        setData(json);
      }
    } catch {
      setError('Errore di rete nel caricamento dei KPI.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function applyFilter(e: React.FormEvent) {
    e.preventDefault();
    load(from, to);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Dashboard Admin & KPI CRM (F6)</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/agenda" className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800">
            Agenda Slot
          </Link>
          <Link href="/admin/traduzioni" className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-800">
            Workflow Traduzioni
          </Link>
          <Link href="/admin/clienti" className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-100">
            CRM Clienti
          </Link>
        </div>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <form onSubmit={applyFilter} className="flex flex-wrap items-end gap-3 text-sm">
          <div>
            <label htmlFor="kpi-from" className="block text-xs font-medium text-slate-700">Dal</label>
            <input id="kpi-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="kpi-to" className="block text-xs font-medium text-slate-700">Al</label>
            <input id="kpi-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <button type="submit" className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800">
            Filtra periodo
          </button>
          {(from || to) && (
            <button
              type="button"
              onClick={() => {
                setFrom('');
                setTo('');
                load('', '');
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
            >
              Reset
            </button>
          )}
        </form>
      </section>

      {error && (
        <p role="alert" className="rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">
          {error}
        </p>
      )}

      {loading && <p className="text-sm text-slate-600">Caricamento KPI...</p>}

      {!loading && data && (
        <>
          <section aria-label="Indicatori principali" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Clienti CRM</p>
              <p className="mt-1 text-2xl font-bold text-blue-900">{data.summary.totalClients}</p>
              <p className="mt-1 text-xs text-slate-600">
                {data.clientTypes.map((c) => `${c.tipologia_cliente}: ${c.count}`).join(' · ') || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Incarichi Attivi</p>
              <p className="mt-1 text-2xl font-bold text-blue-900">{data.summary.totalIncarichi}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Fatturato Emesse (Lordo / Imp.)</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                EUR {data.summary.revenueTotal.toFixed(2)}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Imponibile: EUR {data.summary.revenueImponibile.toFixed(2)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Fatture Emesse / Stornate</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {data.summary.fattureEmesseCount} / {data.summary.fattureStornateCount}
              </p>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="font-bold text-slate-900">Distribuzione Geografica</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {data.geography.length === 0 && <li className="text-slate-500">Nessun dato.</li>}
                {data.geography.map((g, idx) => (
                  <li key={idx} className="flex justify-between">
                    <span>
                      {g.citta}
                      {g.provincia ? ` (${g.provincia})` : ''}, {g.nazione}
                    </span>
                    <strong>{g.count}</strong>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="font-bold text-slate-900">Coppie Linguistiche (BCP-47)</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {data.languagePairs.length === 0 && <li className="text-slate-500">Nessun dato.</li>}
                {data.languagePairs.map((lp) => (
                  <li key={lp.pair} className="flex justify-between">
                    <span>{lp.pair}</span>
                    <strong>{lp.count}</strong>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="font-bold text-slate-900">Volumi e Redditività per Servizio</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {data.servicesVolume.length === 0 && <li className="text-slate-500">Nessun dato.</li>}
                {data.servicesVolume.map((sv) => (
                  <li key={sv.nome} className="flex justify-between gap-2">
                    <span>{sv.nome} ({sv.count})</span>
                    <strong>EUR {Number(sv.revenueTotal ?? 0).toFixed(2)}</strong>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
