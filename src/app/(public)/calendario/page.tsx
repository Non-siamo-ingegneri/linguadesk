import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { StatusBadge } from '@/components/StatusBadge';

export const dynamic = 'force-dynamic';

export default async function CalendarioPublicPage() {
  const slots = await prisma.disponibilita.findMany({
    where: { stato_slot: 'libero', data_inizio: { gte: new Date() } },
    orderBy: { data_inizio: 'asc' },
  });

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Calendario Disponibilità Pubblico</h1>
          <p className="text-sm text-slate-600">
            Slot liberi prenotabili per sessioni di interpretariato e consulenza linguistica.
          </p>
        </div>
        <Link
          href="/cliente/booking"
          className="rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Accedi per prenotare
        </Link>
      </div>

      <div
        role="region"
        aria-label="Calendario slot disponibili"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {slots.length === 0 && (
          <p className="text-sm text-slate-600">Nessuno slot libero disponibile al momento.</p>
        )}
        {slots.map((slot) => (
          <div key={slot.id_disponibilita} className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">
                {new Date(slot.data_inizio).toLocaleDateString('it-IT')}
              </span>
              <StatusBadge value={slot.stato_slot} />
            </div>
            <p className="mt-1 text-sm text-slate-700">
              {new Date(slot.data_inizio).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} –{' '}
              {new Date(slot.data_fine).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
            </p>
            <Link
              href={`/cliente/booking?slot=${slot.id_disponibilita}`}
              className="mt-3 inline-block text-xs font-semibold text-blue-900 underline"
            >
              Prenota questo slot
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
