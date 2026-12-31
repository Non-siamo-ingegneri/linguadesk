import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { SessionPayload } from './jwt';

/**
 * Strato applicativo Row-Level Security (Sez. 3.4 & 6).
 * Garantisce che un Cliente acceda esclusivamente ai propri record diretti
 * (UTENTE, CLIENTE, INCARICO, NOTIFICA) e transitivi via JOIN su INCARICO.
 */
export function scopedPrisma(session: SessionPayload) {
  const isAdmin = session.role === 'mediatrice';
  const uid = session.userId;

  const incaricoFilter: Prisma.IncaricoWhereInput = isAdmin ? {} : { id_cliente: uid };
  const incaricoRelationFilter: Prisma.IncaricoWhereInput = isAdmin ? {} : { id_cliente: uid };

  return {
    isAdmin,
    userId: uid,

    utenteWhere(extra: Prisma.UtenteWhereInput = {}): Prisma.UtenteWhereInput {
      if (isAdmin) return extra;
      return { AND: [extra, { id_utente: uid }] };
    },

    clienteWhere(extra: Prisma.ClienteWhereInput = {}): Prisma.ClienteWhereInput {
      if (isAdmin) return extra;
      return { AND: [extra, { id_utente: uid }] };
    },

    incaricoWhere(extra: Prisma.IncaricoWhereInput = {}): Prisma.IncaricoWhereInput {
      if (isAdmin) return extra;
      return { AND: [extra, incaricoFilter] };
    },

    prenotazioneWhere(
      extra: Prisma.PrenotazioneSincronaWhereInput = {}
    ): Prisma.PrenotazioneSincronaWhereInput {
      if (isAdmin) return extra;
      return { AND: [extra, { incarico: incaricoRelationFilter }] };
    },

    traduzioneWhere(
      extra: Prisma.TraduzioneAsincronaWhereInput = {}
    ): Prisma.TraduzioneAsincronaWhereInput {
      if (isAdmin) return extra;
      return { AND: [extra, { incarico: incaricoRelationFilter }] };
    },

    documentoWhere(extra: Prisma.DocumentoWhereInput = {}): Prisma.DocumentoWhereInput {
      if (isAdmin) return extra;
      return { AND: [extra, { incarico: incaricoRelationFilter }] };
    },

    ndaWhere(extra: Prisma.AccordoNdaWhereInput = {}): Prisma.AccordoNdaWhereInput {
      if (isAdmin) return extra;
      return { AND: [extra, { incarico: incaricoRelationFilter }] };
    },

    preventivoWhere(extra: Prisma.PreventivoWhereInput = {}): Prisma.PreventivoWhereInput {
      if (isAdmin) return extra;
      return { AND: [extra, { incarico: incaricoRelationFilter }] };
    },

    transazioneWhere(
      extra: Prisma.TransazionePagamentoWhereInput = {}
    ): Prisma.TransazionePagamentoWhereInput {
      if (isAdmin) return extra;
      return { AND: [extra, { preventivo: { incarico: incaricoRelationFilter } }] };
    },

    fatturaWhere(extra: Prisma.FatturaWhereInput = {}): Prisma.FatturaWhereInput {
      if (isAdmin) return extra;
      return {
        AND: [extra, { transazione: { preventivo: { incarico: incaricoRelationFilter } } }],
      };
    },

    notificaWhere(extra: Prisma.NotificaWhereInput = {}): Prisma.NotificaWhereInput {
      if (isAdmin) return extra;
      return { AND: [extra, { id_utente: uid }] };
    },

    raw: prisma,
  };
}
