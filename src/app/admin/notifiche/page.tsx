'use client';

import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface NotificaAdminRow {
  id_notifica: number;
  tipo_evento: string;
  destinatario_email: string;
  oggetto: string;
  stato_invio: string;
  data_invio: string;
}

interface ClientOpt {
  id_utente: number;
  utente: { nome: string; cognome: string; email: string };
}
interface IncOpt {
  id_incarico: number;
  titolo: string;
}

export default function AdminNotifichePage() {
  const [rows, setRows] = useState<NotificaAdminRow[]>([]);
  const [clients, setClients] = useState<ClientOpt[]>([]);
  const [incarichi, setIncarichi] = useState<IncOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');

  const [idUtente, setIdUtente] = useState(0);
  const [idIncarico, setIdIncarico] = useState<number>(0);
  const [tipoEvento, setTipoEvento] = useState('SOLLECITO_MANUALE');
  const [oggetto, setOggetto] = useState('');
  const [messaggio, setMessaggio] = useState('');

  const load = () => {
    setLoading(true);
    fetch('/api/notifications')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.notifications ?? []))
      .catch(() => setError('Errore caricamento log notifiche.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    Promise.all([
      fetch('/api/admin/clients').then((r) => r.json()),
      fetch('/api/incarichi').then((r) => r.json()),
    ])
      .then(([c, inc]) => {
        setClients(c.clients ?? []);
        setIncarichi(inc.incarichi ?? []);
        if (c.clients?.[0]) setIdUtente(c.clients[0].id_utente);
      })
      .catch(() => {});
  }, []);

  async function sendManual(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    try {
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_utente: idUtente,
          ...(idIncarico ? { id_incarico: idIncarico } : {}),
          tipo_evento: tipoEvento,
          oggetto,
          messaggio,
        }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Errore invio notifica');
      else {
        setMsg('Notifica inviata e registrata nel log.');
        setOggetto('');
        setMessaggio('');
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_invio === statoFilter) : rows;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h1 className="text-xl font-bold text-slate-900">Invia Sollecito / Notifica Manuale</h1>
        {msg && <p role="status" aria-live="polite" className="mt-2 rounded border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-900">{msg}</p>}
        <form onSubmit={sendManual} className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="not-dest" className="block text-xs font-medium text-slate-700">Destinatario *</label>
            <select id="not-dest" value={idUtente} onChange={(e) => setIdUtente(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
              {clients.map((c) => (
                <option key={c.id_utente} value={c.id_utente}>
                  {c.utente.nome} {c.utente.cognome} ({c.utente.email})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="not-inc" className="block text-xs font-medium text-slate-700">Incarico (opz.)</label>
            <select id="not-inc" value={idIncarico} onChange={(e) => setIdIncarico(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value={0}>Nessun incarico specifico</option>
              {incarichi.map((i) => (
                <option key={i.id_incarico} value={i.id_incarico}>
                  #{i.id_incarico} — {i.titolo}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="not-ev" className="block text-xs font-medium text-slate-700">Tipo evento *</label>
            <input id="not-ev" required value={tipoEvento} onChange={(e) => setTipoEvento(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="not-ogg" className="block text-xs font-medium text-slate-700">Oggetto *</label>
            <input id="not-ogg" required value={oggetto} onChange={(e) => setOggetto(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="not-msg" className="block text-xs font-medium text-slate-700">Messaggio *</label>
            <textarea id="not-msg" required rows={2} value={messaggio} onChange={(e) => setMessaggio(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-3">
            <button type="submit" disabled={!idUtente} className="rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
              Invia notifica
            </button>
          </div>
        </form>
      </section>

      <section>
        <SimpleTable
          rows={visibleRows}
          loading={loading}
          error={error}
          getRowKey={(r) => r.id_notifica}
          searchPlaceholder="Cerca log notifiche..."
          getSearchText={(r) => `${r.destinatario_email} ${r.oggetto} ${r.tipo_evento}`}
          filters={
            <select aria-label="Filtra stato invio" value={statoFilter} onChange={(e) => setStatoFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
              <option value="">Tutti gli stati</option>
              <option value="inviata">inviata</option>
              <option value="in_coda">in_coda</option>
              <option value="fallita">fallita</option>
            </select>
          }
          columns={[
            { key: 'data', label: 'Data', sortValue: (r) => r.data_invio, render: (r) => new Date(r.data_invio).toLocaleString('it-IT') },
            { key: 'dest', label: 'Destinatario', sortValue: (r) => r.destinatario_email, render: (r) => r.destinatario_email },
            { key: 'ev', label: 'Evento', sortValue: (r) => r.tipo_evento, render: (r) => r.tipo_evento },
            { key: 'ogg', label: 'Oggetto', render: (r) => r.oggetto },
            { key: 'stato', label: 'Stato', sortValue: (r) => r.stato_invio, render: (r) => <StatusBadge value={r.stato_invio} /> },
          ]}
        />
      </section>
    </div>
  );
}
