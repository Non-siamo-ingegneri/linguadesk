'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface NotificaRow {
  id_notifica: number;
  tipo_evento: string;
  destinatario_email: string;
  oggetto: string;
  stato_invio: string;
  data_invio: string;
  incarico: { id_incarico: number; titolo: string } | null;
}

export default function ClienteNotifichePage() {
  const [rows, setRows] = useState<NotificaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statoFilter, setStatoFilter] = useState('');

  useEffect(() => {
    fetch('/api/notifications')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.notifications ?? []))
      .catch(() => setError('Errore caricamento notifiche.'))
      .finally(() => setLoading(false));
  }, []);

  const visibleRows = statoFilter ? rows.filter((r) => r.stato_invio === statoFilter) : rows;

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Centro Notifiche</h1>
      <SimpleTable
        rows={visibleRows}
        loading={loading}
        error={error}
        getRowKey={(r) => r.id_notifica}
        searchPlaceholder="Cerca notifica..."
        getSearchText={(r) => `${r.oggetto} ${r.tipo_evento} ${r.destinatario_email}`}
        filters={
          <select
            aria-label="Filtra per stato invio"
            value={statoFilter}
            onChange={(e) => setStatoFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="">Tutti gli stati</option>
            <option value="inviata">inviata</option>
            <option value="in_coda">in_coda</option>
            <option value="fallita">fallita</option>
          </select>
        }
        columns={[
          { key: 'data', label: 'Data', sortValue: (r) => r.data_invio, render: (r) => new Date(r.data_invio).toLocaleString('it-IT') },
          { key: 'evento', label: 'Evento', sortValue: (r) => r.tipo_evento, render: (r) => r.tipo_evento },
          { key: 'oggetto', label: 'Oggetto', render: (r) => r.oggetto },
          {
            key: 'inc',
            label: 'Incarico',
            render: (r) =>
              r.incarico ? (
                <Link href={`/cliente/incarichi/${r.incarico.id_incarico}`} className="text-blue-900 underline">
                  #{r.incarico.id_incarico} {r.incarico.titolo}
                </Link>
              ) : (
                '—'
              ),
          },
          { key: 'stato', label: 'Invio', sortValue: (r) => r.stato_invio, render: (r) => <StatusBadge value={r.stato_invio} /> },
        ]}
      />
    </section>
  );
}
