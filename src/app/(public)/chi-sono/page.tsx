import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export default async function ChiSonoPage() {
  const mediatrice = await prisma.mediatrice.findFirst({
    select: {
      bio_professionale: true,
      lingue_lavoro: true,
      utente: { select: { nome: true, cognome: true, email: true, telefono: true } },
    },
  });

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
      <h1 className="text-2xl font-bold text-slate-900">
        Profilo Professionale — {mediatrice ? `${mediatrice.utente.nome} ${mediatrice.utente.cognome}` : 'Mediatrice'}
      </h1>
      <p className="mt-4 whitespace-pre-line text-slate-700">
        {mediatrice?.bio_professionale ?? 'Profilo in aggiornamento.'}
      </p>
      {mediatrice && (
        <dl className="mt-6 grid gap-4 border-t border-slate-200 pt-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="font-semibold text-slate-600">Lingue di lavoro (BCP-47)</dt>
            <dd className="mt-1 text-slate-900">{mediatrice.lingue_lavoro}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">Email di contatto</dt>
            <dd className="mt-1 text-slate-900">{mediatrice.utente.email}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">Telefono</dt>
            <dd className="mt-1 text-slate-900">{mediatrice.utente.telefono ?? 'Su appuntamento'}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
