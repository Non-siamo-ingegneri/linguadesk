import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth/session';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { StatusBadge } from '@/components/StatusBadge';

export const dynamic = 'force-dynamic';

export default async function ClienteDashboardPage() {
  const session = (await getSession())!;
  const db = scopedPrisma(session);

  const [
    incarichiCount,
    prenotazioniCount,
    prenotazioni,
    preventiviCount,
    ndaPendingCount,
    notifiche,
  ] = await Promise.all([
    prisma.incarico.count({ where: db.incaricoWhere({ attivo: true }) }),
    prisma.prenotazioneSincrona.count({
      where: db.prenotazioneWhere({ stato_prenotazione: { in: ['in_attesa', 'confermata'] } }),
    }),
    prisma.prenotazioneSincrona.findMany({
      where: db.prenotazioneWhere({ stato_prenotazione: { in: ['in_attesa', 'confermata'] } }),
      include: { incarico: true },
      orderBy: { data_ora_inizio: 'asc' },
      take: 5,
    }),
    prisma.preventivo.count({
      where: db.preventivoWhere({ stato_approvazione: 'inviato' }),
    }),
    prisma.accordoNda.count({
      where: db.ndaWhere({ stato_firma: 'in_attesa_cliente' }),
    }),
    prisma.notifica.findMany({
      where: db.notificaWhere(),
      orderBy: { data_invio: 'desc' },
      take: 5,
    }),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Benvenuto, {session.nome}</h1>
        <div className="flex gap-2">
          <Link href="/cliente/booking" className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800">
            Prenota Sessione
          </Link>
          <Link href="/cliente/traduzioni" className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-800">
            Nuova Traduzione
          </Link>
        </div>
      </div>

      <section aria-label="Riepilogo personale" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Incarichi Attivi</p>
          <p className="mt-1 text-2xl font-bold text-blue-900">{incarichiCount}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Sessioni Live</p>
          <p className="mt-1 text-2xl font-bold text-blue-900">{prenotazioniCount}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Preventivi da Gestire</p>
          <p className="mt-1 text-2xl font-bold text-amber-800">{preventiviCount}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">NDA da Firmare</p>
          <p className="mt-1 text-2xl font-bold text-rose-800">{ndaPendingCount}</p>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-bold text-slate-900">Prossime Sessioni Live</h2>
          <ul className="mt-3 divide-y divide-slate-200 text-sm">
            {prenotazioni.length === 0 && <li className="py-2 text-slate-500">Nessuna sessione in programma.</li>}
            {prenotazioni.map((p) => (
              <li key={p.id_incarico} className="flex items-center justify-between py-2">
                <div>
                  <Link href={`/cliente/incarichi/${p.id_incarico}`} className="font-semibold text-blue-900 underline">
                    {p.incarico.titolo}
                  </Link>
                  <p className="text-xs text-slate-600">{new Date(p.data_ora_inizio).toLocaleString('it-IT')}</p>
                </div>
                <StatusBadge value={p.stato_prenotazione} />
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-bold text-slate-900">Ultime Notifiche</h2>
          <ul className="mt-3 divide-y divide-slate-200 text-sm">
            {notifiche.length === 0 && <li className="py-2 text-slate-500">Nessuna notifica.</li>}
            {notifiche.map((n) => (
              <li key={n.id_notifica} className="py-2">
                <p className="font-medium text-slate-900">{n.oggetto}</p>
                <p className="text-xs text-slate-500">{new Date(n.data_invio).toLocaleString('it-IT')}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
