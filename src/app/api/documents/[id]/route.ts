import { prisma } from '@/lib/prisma';
import { deleteStoredFile } from '@/lib/crypto/storage';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const docId = Number(id);
  if (!Number.isInteger(docId) || docId <= 0) {
    return jsonError('ID documento non valido', 400);
  }

  const doc = await prisma.documento.findUnique({ where: { id_documento: docId } });
  if (!doc) return jsonError('Documento non trovato', 404);

  // Regola Sez. 3.4 & TC-09: DP consentita SOLO su tipo_ruolo = 'bozza'
  if (doc.tipo_ruolo !== 'bozza') {
    return jsonError(
      'Eliminazione fisica (DP) consentita solo per documenti in ruolo bozza',
      403
    );
  }

  try {
    await deleteStoredFile(doc.percorso_storage);
  } catch (err) {
    console.error('Errore rimozione file da Object Storage:', err);
    return jsonError('Impossibile rimuovere il file cifrato dallo storage', 500);
  }

  await prisma.documento.delete({ where: { id_documento: docId } });
  return jsonOk({ deleted: true, id_documento: docId });
}
