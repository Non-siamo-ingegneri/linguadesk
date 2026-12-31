import nodemailer from 'nodemailer';
import type { PrismaClient, stato_invio } from '@prisma/client';

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export async function sendEmail(params: {
  to: string;
  subject: string;
  text: string;
  attachments?: EmailAttachment[];
}): Promise<{ ok: boolean; error?: string }> {
  const provider = process.env.EMAIL_PROVIDER || 'smtp';
  if (provider === 'mock' || process.env.NODE_ENV === 'test') {
    return { ok: true };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || '127.0.0.1',
      port: Number(process.env.SMTP_PORT || '1025'),
      secure: false,
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || 'noreply@linguadesk.local',
      to: params.to,
      subject: params.subject,
      text: params.text,
      attachments: params.attachments?.map((a) => ({
        filename: a.filename,
        content: a.content,
        contentType: a.contentType ?? 'application/pdf',
      })),
    });

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Errore SMTP sconosciuto',
    };
  }
}

export async function dispatchNotification(
  client: PrismaClient,
  params: {
    idUtente: number;
    idIncarico?: number | null;
    tipoEvento: string;
    destinatarioEmail: string;
    oggetto: string;
    corpo: string;
    attachments?: EmailAttachment[];
  }
) {
  const notifica = await client.notifica.create({
    data: {
      tipo_evento: params.tipoEvento,
      destinatario_email: params.destinatarioEmail,
      oggetto: params.oggetto.slice(0, 150),
      stato_invio: 'in_coda',
      id_utente: params.idUtente,
      id_incarico: params.idIncarico ?? null,
    },
  });

  const result = await sendEmail({
    to: params.destinatarioEmail,
    subject: params.oggetto,
    text: params.corpo,
    attachments: params.attachments,
  });

  const statoFinale: stato_invio = result.ok ? 'inviata' : 'fallita';
  return client.notifica.update({
    where: { id_notifica: notifica.id_notifica },
    data: { stato_invio: statoFinale },
  });
}
