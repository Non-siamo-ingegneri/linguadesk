import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { StatusBadge } from '@/components/StatusBadge';

export const dynamic = 'force-dynamic';

export default async function ServiziPublicPage({
  searchParams,
}: {
  searchParams: Promise<{ categoria?: string; q?: string }>;
}) {
  const { categoria, q } = await searchParams;
  const services = await prisma.servizio.findMany({
    where: {
      attivo: true,
      ...(categoria === 'sincrono' || categoria === 'asincrono' ? { categoria } : {}),
      ...(q
        ? {
            OR: [
              { nome_servizio: { contains: q } },
              { descrizione: { contains: q } },
            ],
          }
        : {}),
    },
    orderBy: [{ categoria: 'asc' }, { nome_servizio: 'asc' }],
  });

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-slate-900">Catalogo Servizi Linguistici</h1>
        <form className="flex flex-wrap gap-2" method="GET">
          <input
            type="search"
            name="q"
            defaultValue={q ?? ''}
            placeholder="Cerca servizio..."
            aria-label="Cerca servizio"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
          />
          <select
            name="categoria"
            defaultValue={categoria ?? ''}
            aria-label="Filtra categoria"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="">Tutte le categorie</option>
            <option value="sincrono">Sincrono (Live)</option>
            <option value="asincrono">Asincrono (Traduzioni)</option>
          </select>
          <button
            type="submit"
            className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-semibold text-white"
          >
            Filtra
          </button>
        </form>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {services.length === 0 && (
          <p className="rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-600 md:col-span-2">
            Nessun servizio corrisponde ai filtri selezionati.
          </p>
        )}
        {services.map((s) => (
          <article key={s.id_servizio} className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">{s.nome_servizio}</h2>
              <StatusBadge value={s.categoria} />
            </div>
            <p className="mt-2 text-sm text-slate-700">{s.descrizione}</p>
            <div className="mt-4 flex items-center justify-between">
              <span className="text-base font-bold text-blue-900">
                EUR {Number(s.tariffa_base).toFixed(2)} / {s.unita_tariffaria}
              </span>
              <Link
                href={`/servizi/${s.id_servizio}`}
                className="rounded-md border border-blue-900 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-50"
              >
                Dettaglio e richiesta
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
