import { prisma } from '@/lib/prisma';
import { jsonOk, requireAuth } from '@/lib/api-helpers';

export async function POST(request: Request) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const holdMinutes = Number(process.env.QUOTE_HOLD_MINUTES ?? '30');
  const cutoff = new Date(Date.now() - holdMinutes * 60_000);

  const candidates = await prisma.prenotazioneSincrona.findMany({
    where: {
      stato_prenotazione: 'in_attesa',
      incarico: {
        attivo: true,
        data_creazione: { lt: cutoff },
      },
    },
    select: { id_incarico: true },
  });

  let expiredCount = 0;

  for (const item of candidates) {
    const released = await prisma.$transaction(async (tx) => {
      // Ordine globale dei lock: INCARICO -> PRENOTAZIONE_SINCRONA -> DISPONIBILITA
      const lockedInc = await tx.$queryRaw<Array<{ attivo: number | boolean }>>`
        SELECT attivo FROM INCARICO WHERE id_incarico = ${item.id_incarico} FOR UPDATE
      `;
      if (!lockedInc[0] || !Boolean(lockedInc[0].attivo)) return false;

      const lockedPren = await tx.$queryRaw<
        Array<{ stato_prenotazione: string; id_disponibilita: number }>
      >`
        SELECT stato_prenotazione, id_disponibilita FROM PRENOTAZIONE_SINCRONA
        WHERE id_incarico = ${item.id_incarico}
        FOR UPDATE
      `;
      const pren = lockedPren[0];
      if (!pren || pren.stato_prenotazione !== 'in_attesa') return false;

      const paidCount = await tx.transazionePagamento.count({
        where: {
          stato_transazione: 'completata',
          preventivo: { id_incarico: item.id_incarico },
        },
      });
      if (paidCount > 0) return false;

      await tx.$queryRaw`
        SELECT id_disponibilita FROM DISPONIBILITA WHERE id_disponibilita = ${pren.id_disponibilita} FOR UPDATE
      `;

      await tx.prenotazioneSincrona.update({
        where: { id_incarico: item.id_incarico },
        data: { stato_prenotazione: 'annullata' },
      });
      await tx.incarico.update({
        where: { id_incarico: item.id_incarico },
        data: { attivo: false },
      });
      await tx.disponibilita.update({
        where: { id_disponibilita: pren.id_disponibilita },
        data: { stato_slot: 'libero' },
      });
      await tx.preventivo.updateMany({
        where: {
          id_incarico: item.id_incarico,
          stato_approvazione: { in: ['bozza', 'inviato', 'approvato'] },
        },
        data: { stato_approvazione: 'scaduto' },
      });
      return true;
    });

    if (released) expiredCount += 1;
  }

  return jsonOk({ expiredCount });
}
