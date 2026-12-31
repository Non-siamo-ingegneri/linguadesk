'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/datetime';

interface IncaricoAdminRow {
  id_incarico: number;
  titolo: string;
  lingua_sorgente: string;
  lingua_destinazione: string | null;
  data_creazione: string;
  attivo: boolean;
  servizio: { nome_servizio: string; categoria: string };
  cliente: { ragione_sociale: string | null; utente: { nome: string; cognome: string } };
  prenotazione: { stato_prenotazione: string } | null;
  traduzione: { stato_workflow: string } | null;
}

interface ClientOpt {
  id_utente: number;
  ragione_sociale: string | null;
  utente: { nome: string; cognome: string; attivo: boolean };
}
interface ServiceOpt {
  id_servizio: number;
  nome_servizio: string;
  categoria: 'sincrono' | 'asincrono';
  attivo: boolean;
}
interface SlotOpt {
  id_disponibilita: number;
  data_inizio: string;
}

export default function AdminIncarichiPage() {
  const [rows, setRows] = useState<IncaricoAdminRow[]>([]);
  const [clients, setClients] = useState<ClientOpt[]>([]);
  const [services, setServices] = useState<ServiceOpt[]>([]);
  const [slots, setSlots] = useState<SlotOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [catFilter, setCatFilter] = useState('');
  const [showManual, setShowManual] = useState(false);

  const [idCliente, setIdCliente] = useState(0);
  const [idServizio, setIdServizio] = useState(0);
  const [idSlot, setIdSlot] = useState(0);
  const [titolo, setTitolo] = useState('');
  const [ls, setLs] = useState('it-IT');
  const [ld, setLd] = useState('en-GB');
  const [qty, setQty] = useState(1000);
  const [scadenza, setScadenza] = useState('');

  const loadSlots = () => {
    fetch('/api/public/availability')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((a) => {
        const sl: SlotOpt[] = a.slots ?? [];
        setSlots(sl);
        setIdSlot((prev) => (sl.some((x) => x.id_disponibilita === prev) ? prev : (sl[0]?.id_disponibilita ?? 0)));
      })
      .catch(() => {});
  };

  const load = () => {
    setLoading(true);
    fetch('/api/incarichi')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.incarichi ?? []))
      .catch(() => setError('Errore caricamento incarichi.'))
      .finally(() => setLoading(false));
    loadSlots();
  };

  useEffect(() => {
    setScadenza(toLocalDateTimeInput(new Date(Date.now() + 7 * 86400000)));
    load();
    Promise.all([
      fetch('/api/admin/clients?attivo=true').then((r) => r.json()),
      fetch('/api/admin/services').then((r) => r.json()),
    ])
      .then(([c, s]) => {
        const cl: ClientOpt[] = c.clients ?? [];
        const sv: ServiceOpt[] = (s.services ?? []).filter((x: ServiceOpt) => x.attivo);
        setClients(cl);
        setServices(sv);
        if (cl[0]) setIdCliente(cl[0].id_utente);
        if (sv[0]) setIdServizio(sv[0].id_servizio);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedService = services.find((s) => s.id_servizio === idServizio);

  async function createManual(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedService) return;
    setError(null);
    setMsg(null);
    try {
      const isSync = selectedService.categoria === 'sincrono';
      const res = await fetch(isSync ? '/api/bookings' : '/api/translations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isSync
            ? {
                id_cliente: idCliente,
                id_servizio: idServizio,
                id_disponibilita: idSlot,
                titolo,
                lingua_sorgente: ls,
                lingua_destinazione: ld || null,
                provider_video: 'google_meet',
              }
            : {
                id_cliente: idCliente,
                id_servizio: idServizio,
                titolo,
                lingua_sorgente: ls,
                lingua_destinazione: ld,
                quantita_metrica: qty,
                scadenza_consegna: localDateTimeToIso(scadenza),
              }
        ),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Errore creazione incarico manuale');
      else {
        setMsg('Incarico manuale creato.');
        setTitolo('');
        setShowManual(false);
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  const visibleRows = catFilter ? rows.filter((r) => r.servizio.categoria === catFilter) : rows;

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Console Incarichi & KPI</h1>
        <div className="flex gap-2">
          <Link href="/admin/dashboard" className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800">
            Dashboard KPI F6
          </Link>
          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800"
          >
            {showManual ? 'Chiudi modulo' : '+ Nuovo Incarico Manuale'}
          </button>
        </div>
      </section>

      {msg && <p role="status" aria-live="polite" className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{msg}</p>}

      {showManual && (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-bold text-slate-900">Inserimento Manuale Incarico</h2>
          <form onSubmit={createManual} className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="mi-cli" className="block text-xs font-medium">Cliente *</label>
              <select id="mi-cli" value={idCliente} onChange={(e) => setIdCliente(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
                {clients.map((c) => (
                  <option key={c.id_utente} value={c.id_utente}>
                    {c.ragione_sociale || `${c.utente.nome} ${c.utente.cognome}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mi-svc" className="block text-xs font-medium">Servizio *</label>
              <select id="mi-svc" value={idServizio} onChange={(e) => setIdServizio(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
                {services.map((s) => (
                  <option key={s.id_servizio} value={s.id_servizio}>
                    [{s.categoria}] {s.nome_servizio}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mi-tit" className="block text-xs font-medium">Titolo *</label>
              <input id="mi-tit" required value={titolo} onChange={(e) => setTitolo(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="mi-ls" className="block text-xs font-medium">Lingua sorgente *</label>
              <input id="mi-ls" required value={ls} onChange={(e) => setLs(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="mi-ld" className="block text-xs font-medium">Lingua destinazione</label>
              <input id="mi-ld" required={selectedService?.categoria === 'asincrono'} value={ld} onChange={(e) => setLd(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            {selectedService?.categoria === 'sincrono' ? (
              <div>
                <label htmlFor="mi-slot" className="block text-xs font-medium">Slot libero *</label>
                <select
                  id="mi-slot"
                  disabled={slots.length === 0}
                  value={idSlot}
                  onChange={(e) => setIdSlot(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {slots.length === 0 && (
                    <option value={0}>Nessuno slot libero disponibile in agenda</option>
                  )}
                  {slots.map((sl) => (
                    <option key={sl.id_disponibilita} value={sl.id_disponibilita}>
                      {new Date(sl.data_inizio).toLocaleString('it-IT')}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="mi-qty" className="block text-xs font-medium">Quantità *</label>
                  <input id="mi-qty" type="number" min={1} required value={qty} onChange={(e) => setQty(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="mi-scad" className="block text-xs font-medium">Scadenza *</label>
                  <input id="mi-scad" type="datetime-local" required value={scadenza} onChange={(e) => setScadenza(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
                </div>
              </>
            )}
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={!idCliente || !idServizio || (selectedService?.categoria === 'sincrono' && !idSlot)}
                className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                Crea incarico
              </button>
            </div>
          </form>
        </section>
      )}

      <section>
        <SimpleTable
          rows={visibleRows}
          loading={loading}
          error={error}
          getRowKey={(r) => r.id_incarico}
          searchPlaceholder="Cerca incarico, cliente o lingua..."
          getSearchText={(r) =>
            `${r.titolo} ${r.cliente.ragione_sociale ?? ''} ${r.cliente.utente.nome} ${r.cliente.utente.cognome} ${r.lingua_sorgente} ${r.lingua_destinazione ?? ''}`
          }
          filters={
            <select aria-label="Filtra categoria incarico" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
              <option value="">Tutte le categorie</option>
              <option value="sincrono">sincrono</option>
              <option value="asincrono">asincrono</option>
            </select>
          }
          columns={[
            { key: 'id', label: 'ID', sortValue: (r) => r.id_incarico, render: (r) => `#${r.id_incarico}` },
            {
              key: 'titolo',
              label: 'Titolo',
              sortValue: (r) => r.titolo,
              render: (r) => (
                <Link href={`/admin/incarichi/${r.id_incarico}`} className="font-semibold text-blue-900 underline">
                  {r.titolo}
                </Link>
              ),
            },
            { key: 'cli', label: 'Cliente', sortValue: (r) => r.cliente.ragione_sociale || r.cliente.utente.cognome, render: (r) => r.cliente.ragione_sociale || `${r.cliente.utente.nome} ${r.cliente.utente.cognome}` },
            { key: 'serv', label: 'Servizio', render: (r) => r.servizio.nome_servizio },
            { key: 'lingue', label: 'Lingue', render: (r) => `${r.lingua_sorgente}${r.lingua_destinazione ? ` → ${r.lingua_destinazione}` : ''}` },
            { key: 'data', label: 'Creato', sortValue: (r) => r.data_creazione, render: (r) => new Date(r.data_creazione).toLocaleDateString('it-IT') },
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
    </div>
  );
}
