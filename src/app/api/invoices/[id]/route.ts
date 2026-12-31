import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { dispatchNotification } from '@/lib/integrations/email';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

const stornoSchema = z.object({
  action: z.literal('storna'),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const invoiceId = Number(id);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
    return jsonError('ID fattura non valido', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = stornoSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      'Operazione ammessa su fattura: solo storno contabile (action: "storna")',
      400
    );
  }

  const invoice = await prisma.fattura.findUnique({
    where: { id_fattura: invoiceId },
    include: {
      transazione: {
        include: {
          preventivo: {
            include: {
              incarico: { include: { cliente: { include: { utente: true } } } },
            },
          },
        },
      },
    },
  });
  if (!invoice) return jsonError('Fattura non trovata', 404);
  if (invoice.stato_fattura === 'stornata') {
    return jsonError('Fattura già stornata', 409);
  }

  // Solo storno contabile (U*): preserva la tupla storica e il PDF fiscale
  const updated = await prisma.fattura.update({
    where: { id_fattura: invoiceId },
    data: { stato_fattura: 'stornata' },
  });

  const inc = invoice.transazione.preventivo.incarico;
  await dispatchNotification(prisma, {
    idUtente: inc.cliente.id_utente,
    idIncarico: inc.id_incarico,
    tipoEvento: 'FATTURA_STORNATA',
    destinatarioEmail: inc.cliente.utente.email,
    oggetto: `Storno contabile Fattura ${invoice.numero_fattura}`,
    corpo: `La fattura ${invoice.numero_fattura} relativa a "${inc.titolo}" è stata stornata contabilmente. Il documento storico rimane disponibile in archivio.`,
  });

  return jsonOk({ invoice: updated });
}

export async function DELETE(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;
  // Integrità fiscale (Sez. 3.4 & TC-12): nessuna cancellazione fisica (DP) su FATTURA
  return jsonError(
    'Eliminazione fisica delle fatture vietata dalla normativa contabile (usare solo storno)',
    403
  );
}
