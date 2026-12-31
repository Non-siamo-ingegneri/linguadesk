import Link from 'next/link';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [mediatrice, servizi, slots] = await Promise.all([
    prisma.mediatrice.findFirst({
      select: {
        bio_professionale: true,
        lingue_lavoro: true,
        utente: { select: { nome: true, cognome: true, email: true, telefono: true } },
      },
    }),
    prisma.servizio.findMany({
      where: { attivo: true },
      orderBy: { id_servizio: 'asc' },
      take: 4,
    }),
    prisma.disponibilita.findMany({
      where: { stato_slot: 'libero', data_inizio: { gte: new Date() } },
      orderBy: { data_inizio: 'asc' },
      take: 4,
    }),
  ]);

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
          Mediazione Linguistica Professionale
        </p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900">
          {mediatrice ? `${mediatrice.utente.nome} ${mediatrice.utente.cognome}` : 'LinguaDesk'}
        </h1>
        <p className="mt-3 max-w-3xl text-base text-slate-700">
          {mediatrice?.bio_professionale ??
            'Servizi di interpretariato live, consulenza linguistica e traduzioni certificate con workflow sicuro.'}
        </p>
        {mediatrice && (
          <p className="mt-3 text-sm text-slate-600">
            <strong>Lingue di lavoro:</strong> {mediatrice.lingue_lavoro} |{' '}
            <strong>Contatti:</strong> {mediatrice.utente.email}
            {mediatrice.utente.telefono ? ` · ${mediatrice.utente.telefono}` : ''}
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/servizi"
            className="rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Esplora il Catalogo Servizi
          </Link>
          <Link
            href="/calendario"
            className="rounded-md border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-50"
          >
            Consulta Slot Liberi
          </Link>
          <Link
            href="/auth/registrazione"
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Registrati come Cliente
          </Link>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">Servizi in Evidenza</h2>
          <Link href="/servizi" className="text-sm font-semibold text-blue-900 underline">
            Vedi tutti i servizi
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {servizi.map((s) => (
            <article key={s.id_servizio} className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase text-teal-700">{s.categoria}</p>
              <h3 className="mt-1 font-bold text-slate-900">{s.nome_servizio}</h3>
              <p className="mt-2 text-sm font-semibold text-blue-900">
                EUR {Number(s.tariffa_base).toFixed(2)} / {s.unita_tariffaria}
              </p>
              <Link
                href={`/servizi/${s.id_servizio}`}
                className="mt-3 inline-block text-xs font-semibold text-blue-900 underline"
              >
                Dettagli servizio
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">Prossimi Slot Disponibili</h2>
          <Link href="/calendario" className="text-sm font-semibold text-blue-900 underline">
            Apri calendario completo
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {slots.map((slot) => (
            <div key={slot.id_disponibilita} className="rounded-lg border border-emerald-200 bg-white p-4">
              <p className="text-sm font-semibold text-slate-900">
                {new Date(slot.data_inizio).toLocaleDateString('it-IT', {
                  weekday: 'short',
                  day: '2-digit',
                  month: 'short',
                })}
              </p>
              <p className="text-sm text-slate-700">
                {new Date(slot.data_inizio).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} –{' '}
                {new Date(slot.data_fine).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
              </p>
              <Link
                href={`/cliente/booking?slot=${slot.id_disponibilita}`}
                className="mt-2 inline-block text-xs font-semibold text-teal-800 underline"
              >
                Prenota sessione
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
