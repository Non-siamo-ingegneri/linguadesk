import { prisma } from '@/lib/prisma';
import { analyticsQuerySchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

export async function GET(request: Request) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { searchParams } = new URL(request.url);
  const parsedQuery = analyticsQuerySchema.safeParse({
    from: searchParams.get('from') || undefined,
    to: searchParams.get('to') || undefined,
  });
  if (!parsedQuery.success) {
    return jsonError('Parametri temporali non validi', 400, parsedQuery.error.flatten());
  }

  const fromDate = parsedQuery.data.from ? new Date(parsedQuery.data.from) : undefined;
  let toDate: Date | undefined;
  if (parsedQuery.data.to) {
    toDate = new Date(parsedQuery.data.to);
    if (/^\d{4}-\d{2}-\d{2}$/.test(parsedQuery.data.to)) {
      toDate.setUTCHours(23, 59, 59, 999);
    }
  }

  const dateFilter =
    fromDate || toDate
      ? {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        }
      : undefined;

  const [
    totalClients,
    clientsByGeo,
    clientsByType,
    incarichi,
    fattureEmesse,
    fattureStornateCount,
  ] = await Promise.all([
    prisma.cliente.count({
      where: dateFilter ? { utente: { data_registrazione: dateFilter } } : undefined,
    }),
    prisma.cliente.groupBy({
      by: ['nazione', 'provincia', 'citta'],
      where: dateFilter ? { utente: { data_registrazione: dateFilter } } : undefined,
      _count: { id_utente: true },
      orderBy: { _count: { id_utente: 'desc' } },
    }),
    prisma.cliente.groupBy({
      by: ['tipologia_cliente'],
      where: dateFilter ? { utente: { data_registrazione: dateFilter } } : undefined,
      _count: { id_utente: true },
    }),
    prisma.incarico.findMany({
      where: {
        attivo: true,
        ...(dateFilter ? { data_creazione: dateFilter } : {}),
      },
      include: {
        servizio: { select: { id_servizio: true, nome_servizio: true, categoria: true } },
      },
    }),
    prisma.fattura.findMany({
      where: {
        stato_fattura: 'emessa',
        ...(dateFilter ? { data_emissione: dateFilter } : {}),
      },
      select: {
        imponibile: true,
        importo_iva: true,
        importo_totale: true,
        transazione: {
          select: {
            preventivo: {
              select: {
                incarico: {
                  select: {
                    servizio: {
                      select: { id_servizio: true, nome_servizio: true, categoria: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.fattura.count({
      where: {
        stato_fattura: 'stornata',
        ...(dateFilter ? { data_emissione: dateFilter } : {}),
      },
    }),
  ]);

  // Fatturato calcolato ESCLUSIVAMENTE su fatture 'emessa' (escludendo 'stornata', TC-15)
  const revenueTotal = fattureEmesse.reduce((acc, f) => acc + Number(f.importo_totale), 0);
  const revenueImponibile = fattureEmesse.reduce((acc, f) => acc + Number(f.imponibile), 0);

  const languagePairMap = new Map<string, number>();
  const serviceMap = new Map<
    number,
    { id_servizio: number; nome: string; categoria: string; count: number; revenueTotal: number }
  >();

  for (const inc of incarichi) {
    const pair = inc.lingua_destinazione
      ? `${inc.lingua_sorgente} -> ${inc.lingua_destinazione}`
      : inc.lingua_sorgente;
    languagePairMap.set(pair, (languagePairMap.get(pair) ?? 0) + 1);

    const s = inc.servizio;
    const curr = serviceMap.get(s.id_servizio) ?? {
      id_servizio: s.id_servizio,
      nome: s.nome_servizio,
      categoria: s.categoria,
      count: 0,
      revenueTotal: 0,
    };
    curr.count += 1;
    serviceMap.set(s.id_servizio, curr);
  }

  for (const f of fattureEmesse) {
    const s = f.transazione.preventivo.incarico.servizio;
    const curr = serviceMap.get(s.id_servizio) ?? {
      id_servizio: s.id_servizio,
      nome: s.nome_servizio,
      categoria: s.categoria,
      count: 0,
      revenueTotal: 0,
    };
    curr.revenueTotal = Math.round((curr.revenueTotal + Number(f.importo_totale)) * 100) / 100;
    serviceMap.set(s.id_servizio, curr);
  }

  return jsonOk({
    summary: {
      totalClients,
      totalIncarichi: incarichi.length,
      fattureEmesseCount: fattureEmesse.length,
      fattureStornateCount,
      revenueTotal: Math.round(revenueTotal * 100) / 100,
      revenueImponibile: Math.round(revenueImponibile * 100) / 100,
    },
    geography: clientsByGeo.map((g) => ({
      nazione: g.nazione,
      provincia: g.provincia,
      citta: g.citta,
      count: g._count.id_utente,
    })),
    clientTypes: clientsByType.map((t) => ({
      tipologia_cliente: t.tipologia_cliente,
      count: t._count.id_utente,
    })),
    languagePairs: Array.from(languagePairMap.entries())
      .map(([pair, count]) => ({ pair, count }))
      .sort((a, b) => b.count - a.count),
    servicesVolume: Array.from(serviceMap.values()).sort(
      (a, b) => b.revenueTotal - a.revenueTotal || b.count - a.count
    ),
  });
}
