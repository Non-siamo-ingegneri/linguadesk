import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { StatusBadge } from '@/components/StatusBadge';

export const dynamic = 'force-dynamic';

export default async function ServizioDettaglioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const serviceId = Number(id);
  if (!Number.isInteger(serviceId)) notFound();

  const service = await prisma.servizio.findFirst({
    where: { id_servizio: serviceId, attivo: true },
  });
  if (!service) notFound();

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-slate-900">{service.nome_servizio}</h1>
        <StatusBadge value={service.categoria} />
      </div>
      <p className="mt-3 text-slate-700">{service.descrizione}</p>
      <p className="mt-4 text-lg font-bold text-blue-900">
        Tariffa base: EUR {Number(service.tariffa_base).toFixed(2)} / {service.unita_tariffaria} (IVA esclusa)
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href={
            service.categoria === 'sincrono'
              ? `/cliente/booking?servizio=${service.id_servizio}`
              : `/cliente/traduzioni?servizio=${service.id_servizio}`
          }
          className="rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
        >
          {service.categoria === 'sincrono' ? 'Prenota uno slot' : 'Commissiona traduzione'}
        </Link>
        {service.categoria === 'sincrono' && (
          <Link
            href="/calendario"
            className="rounded-md border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-50"
          >
            Vedi calendario libero
          </Link>
        )}
        <Link
          href="/servizi"
          className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800"
        >
          Torna al catalogo
        </Link>
      </div>
    </section>
  );
}
