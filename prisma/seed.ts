import { PrismaClient, categoria, unita_tariffaria, stato_slot } from '@prisma/client';
import bcrypt from 'bcryptjs';

export async function seedDatabase(client: PrismaClient) {
  const existingMediatrice = await client.mediatrice.findFirst({
    select: { id_utente: true },
  });

  let adminId: number;
  if (!existingMediatrice) {
    const passwordHash = await bcrypt.hash('AdminLinguaDesk2026!', 12);
    const created = await client.utente.create({
      data: {
        email: 'elena.rossi@linguadesk.it',
        password_hash: passwordHash,
        nome: 'Elena',
        cognome: 'Rossi',
        telefono: '+39 080 555 0192',
        attivo: true,
        mediatrice: {
          create: {
            partita_iva: '01234567890',
            bio_professionale:
              'Mediatrice linguistica e traduttrice professionista specializzata in ambito legale, tecnico-commerciale e istituzionale. Servizi di interpretariato live e traduzioni certificate con workflow sicuro e cifratura AES-256.',
            lingue_lavoro: 'it-IT,en-GB,de-DE,fr-FR,es-ES',
          },
        },
      },
    });
    adminId = created.id_utente;
  } else {
    adminId = existingMediatrice.id_utente;
  }

  const existingServices = await client.servizio.count({
    where: { id_mediatrice: adminId },
  });

  if (existingServices === 0) {
    const services: Array<{
      nome_servizio: string;
      descrizione: string;
      categoria: categoria;
      unita_tariffaria: unita_tariffaria;
      tariffa_base: string;
    }> = [
      {
        nome_servizio: 'Interpretariato Consecutivo Business',
        descrizione:
          'Sessione di interpretariato consecutivo da remoto per trattative commerciali, riunioni B2B e call internazionali.',
        categoria: 'sincrono',
        unita_tariffaria: 'ora',
        tariffa_base: '85.00',
      },
      {
        nome_servizio: 'Consulenza Linguistica e Localizzazione',
        descrizione:
          'Sessione individuale di consulenza terminologica, revisione copy multilingua e strategia di localizzazione.',
        categoria: 'sincrono',
        unita_tariffaria: 'sessione',
        tariffa_base: '70.00',
      },
      {
        nome_servizio: 'Interpretariato di Trattativa Legale',
        descrizione:
          'Assistenza linguistica sincrona per stipule, colloqui legali e mediazioni civili e commerciali.',
        categoria: 'sincrono',
        unita_tariffaria: 'ora',
        tariffa_base: '110.00',
      },
      {
        nome_servizio: 'Sessione Preparatoria Colloquio Estero',
        descrizione:
          'Coaching linguistico intensivo e simulazione colloquio professionale in lingua straniera.',
        categoria: 'sincrono',
        unita_tariffaria: 'sessione',
        tariffa_base: '60.00',
      },
      {
        nome_servizio: 'Traduzione Tecnica e Manualistica',
        descrizione:
          'Traduzione asincrona di manuali, specifiche tecniche e documentazione industriale con controllo terminologico.',
        categoria: 'asincrono',
        unita_tariffaria: 'parola',
        tariffa_base: '0.12',
      },
      {
        nome_servizio: 'Traduzione Contrattuale e Legale',
        descrizione:
          'Traduzione asincrona di contratti, statuti societari, atti notarili e informative GDPR con supporto NDA.',
        categoria: 'asincrono',
        unita_tariffaria: 'cartella',
        tariffa_base: '38.00',
      },
      {
        nome_servizio: 'Traduzione Commerciale e Marketing',
        descrizione:
          'Adattamento linguistico e transcreation di brochure, siti web, presentazioni aziendali e cataloghi.',
        categoria: 'asincrono',
        unita_tariffaria: 'parola',
        tariffa_base: '0.10',
      },
      {
        nome_servizio: 'Revisione e Proofreading Professionale',
        descrizione:
          'Revisione stilistica, ortografica e terminologica di testi già tradotti per pubblicazione.',
        categoria: 'asincrono',
        unita_tariffaria: 'cartella',
        tariffa_base: '22.00',
      },
    ];

    await client.servizio.createMany({
      data: services.map((s) => ({
        ...s,
        attivo: true,
        id_mediatrice: adminId,
      })),
    });
  }

  const existingSlots = await client.disponibilita.count({
    where: { id_mediatrice: adminId },
  });

  if (existingSlots === 0) {
    const slots: Array<{
      data_inizio: Date;
      data_fine: Date;
      stato_slot: stato_slot;
      id_mediatrice: number;
    }> = [];

    const baseDate = new Date();
    baseDate.setUTCMinutes(0, 0, 0);
    let dayOffset = 2;

    while (slots.length < 20) {
      const candidate = new Date(baseDate.getTime() + dayOffset * 86400000);
      const day = candidate.getUTCDay();
      if (day !== 0 && day !== 6) {
        const morningStart = new Date(candidate);
        morningStart.setUTCHours(9, 0, 0, 0);
        const morningEnd = new Date(candidate);
        morningEnd.setUTCHours(10, 0, 0, 0);
        slots.push({
          data_inizio: morningStart,
          data_fine: morningEnd,
          stato_slot: 'libero',
          id_mediatrice: adminId,
        });

        if (slots.length < 20) {
          const afternoonStart = new Date(candidate);
          afternoonStart.setUTCHours(14, 0, 0, 0);
          const afternoonEnd = new Date(candidate);
          afternoonEnd.setUTCHours(15, 0, 0, 0);
          slots.push({
            data_inizio: afternoonStart,
            data_fine: afternoonEnd,
            stato_slot: 'libero',
            id_mediatrice: adminId,
          });
        }
      }
      dayOffset += 1;
    }

    await client.disponibilita.createMany({ data: slots });
  }
}

async function main() {
  const prisma = new PrismaClient();
  try {
    await seedDatabase(prisma);
    const [utenti, mediatrici, servizi, disponibilita] = await Promise.all([
      prisma.utente.count(),
      prisma.mediatrice.count(),
      prisma.servizio.count(),
      prisma.disponibilita.count(),
    ]);
    console.log(
      `Seed completato: ${utenti} UTENTE, ${mediatrici} MEDIATRICE, ${servizi} SERVIZIO, ${disponibilita} DISPONIBILITA (totale: ${utenti + mediatrici + servizi + disponibilita} record)`
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Errore durante il seeding:', err);
    process.exit(1);
  });
}
