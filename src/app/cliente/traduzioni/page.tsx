'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/datetime';

interface TranslationRow {
  id_incarico: number;
  unita_misura: string;
  quantita_metrica: number;
  scadenza_consegna: string;
  stato_workflow: string;
  incarico: { titolo: string; lingua_sorgente: string; lingua_destinazione: string | null };
}

interface Service {
  id_servizio: number;
  nome_servizio: string;
  unita_tariffaria: string;
  tariffa_base: number;
}

export default function ClienteTraduzioniPage() {
  const [rows, setRows] = useState<TranslationRow[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [statoFilter, setStatoFilter] = useState('');
  const [idServizio, setIdServizio] = useState(0);
  const [titolo, setTitolo] = useState('');
  const [ls, setLs] = useState('en-GB');
  const [ld, setLd] = useState('it-IT');
  const [qty, setQty] = useState(1000);
  const [scadenza, setScadenza] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    fetch('/api/translations')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.translations ?? []))
      .catch(() => setErr('Errore nel caricamento traduzioni.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const defaultDue = new Date(Date.now() + 5 * 86400000);
    setScadenza(toLocalDateTimeInput(defaultDue));
    load();
    const qServ = Number(new URLSearchParams(window.location.search).get('servizio'));
    fetch('/api/public/services?categoria=asincrono')
      .then((r) => r.json())
      .then((j) => {
        const list: Service[] = j.services ?? [];
        setServices(list);
        setIdServizio(
          list.some((s) => s.id_servizio === qServ) ? qServ : (list[0]?.id_servizio ?? 0)
        );
      })
      .catch(() => {});
  }, []);

  async function createTranslation(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch('/api/translations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_servizio: idServizio,
          titolo,
          lingua_sorgente: ls,
          lingua_destinazione: ld,
          quantita_metrica: qty,
          scadenza_consegna: localDateTimeToIso(scadenza),
          note_richiesta: note || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'Errore creazione traduzione');
      else {
        setTitolo('');
        setNote('');
        setMsg('Richiesta di traduzione inviata.');
        load();
      }
    } catch {
      setErr('Errore di rete nella creazione traduzione.');
    }
  }

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_workflow === statoFilter) : rows;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h1 className="text-xl font-bold text-slate-900">Commissiona Nuova Traduzione</h1>
        {msg && <p role="status" aria-live="polite" className="mt-2 rounded border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-900">{msg}</p>}
        {err && <p role="alert" className="mt-2 rounded border border-rose-300 bg-rose-50 p-2 text-sm text-rose-900">{err}</p>}
        <form onSubmit={createTranslation} className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="tr-servizio" className="block text-xs font-medium text-slate-700">Servizio di traduzione *</label>
            <select id="tr-servizio" value={idServizio} onChange={(e) => setIdServizio(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
              {services.map((s) => (
                <option key={s.id_servizio} value={s.id_servizio}>
                  {s.nome_servizio} (EUR {Number(s.tariffa_base).toFixed(2)}/{s.unita_tariffaria})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tr-qty" className="block text-xs font-medium text-slate-700">Quantità (parole/cartelle) *</label>
            <input id="tr-qty" type="number" min={1} required value={qty} onChange={(e) => setQty(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="tr-titolo" className="block text-xs font-medium text-slate-700">Titolo documento *</label>
            <input id="tr-titolo" required value={titolo} onChange={(e) => setTitolo(e.target.value)} placeholder="Es. Manuale d'uso" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="tr-scadenza" className="block text-xs font-medium text-slate-700">Scadenza consegna *</label>
            <input id="tr-scadenza" type="datetime-local" required value={scadenza} onChange={(e) => setScadenza(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="tr-ls" className="block text-xs font-medium text-slate-700">Lingua sorgente (BCP-47) *</label>
            <input id="tr-ls" required value={ls} onChange={(e) => setLs(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="tr-ld" className="block text-xs font-medium text-slate-700">Lingua destinazione (BCP-47) *</label>
            <input id="tr-ld" required value={ld} onChange={(e) => setLd(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="tr-note" className="block text-xs font-medium text-slate-700">Note opzionali</label>
            <input id="tr-note" value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-3">
            <button type="submit" className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">
              Invia richiesta di traduzione
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold text-slate-900">Le Mie Traduzioni</h2>
        <SimpleTable
          rows={visibleRows}
          loading={loading}
          getRowKey={(r) => r.id_incarico}
          searchPlaceholder="Cerca traduzione..."
          getSearchText={(r) => `${r.incarico.titolo} ${r.stato_workflow}`}
          filters={
            <select
              aria-label="Filtra per stato workflow"
              value={statoFilter}
              onChange={(e) => setStatoFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
            >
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
              label: 'Titolo',
              sortValue: (r) => r.incarico.titolo,
              render: (r) => (
                <Link href={`/cliente/incarichi/${r.id_incarico}`} className="font-semibold text-blue-900 underline">
                  {r.incarico.titolo}
                </Link>
              ),
            },
            { key: 'coppia', label: 'Lingue', render: (r) => `${r.incarico.lingua_sorgente} → ${r.incarico.lingua_destinazione}` },
            { key: 'metrica', label: 'Metrica', sortValue: (r) => r.quantita_metrica, render: (r) => `${r.quantita_metrica} ${r.unita_misura}` },
            { key: 'scadenza', label: 'Scadenza', sortValue: (r) => r.scadenza_consegna, render: (r) => new Date(r.scadenza_consegna).toLocaleDateString('it-IT') },
            { key: 'stato', label: 'Workflow', sortValue: (r) => r.stato_workflow, render: (r) => <StatusBadge value={r.stato_workflow} /> },
          ]}
        />
      </section>
    </div>
  );
}
