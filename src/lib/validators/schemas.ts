import { z } from 'zod';

export const bcp47Schema = z
  .string()
  .trim()
  .min(2)
  .max(10)
  .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/, 'Codice lingua BCP-47 non valido (es. it-IT, en-GB)');

export const cfPartitaIvaSchema = z
  .string()
  .trim()
  .min(8, 'CF/Partita IVA deve avere almeno 8 caratteri')
  .max(20, 'CF/Partita IVA massimo 20 caratteri')
  .regex(/^[A-Za-z0-9]+$/, 'CF/Partita IVA può contenere solo caratteri alfanumerici');

const provinciaOptionalSchema = z
  .string()
  .trim()
  .length(2, 'Provincia di 2 caratteri (es. BA)')
  .optional()
  .nullable()
  .or(z.literal(''));

export const registerSchema = z
  .object({
    email: z.string().trim().email('Email non valida').max(120),
    password: z
      .string()
      .min(8, 'Password minimo 8 caratteri')
      .max(72, 'Password massimo 72 caratteri'),
    nome: z.string().trim().min(1, 'Nome obbligatorio').max(50),
    cognome: z.string().trim().min(1, 'Cognome obbligatorio').max(50),
    telefono: z.string().trim().max(25).optional().nullable(),
    tipologia_cliente: z.enum(['privato', 'azienda']),
    ragione_sociale: z.string().trim().max(100).optional().nullable(),
    cf_partita_iva: cfPartitaIvaSchema,
    indirizzo_fiscale: z.string().trim().min(2, 'Indirizzo fiscale obbligatorio').max(120),
    cap: z.string().trim().min(3, 'CAP obbligatorio').max(10),
    citta: z.string().trim().min(1, 'Città obbligatoria').max(60),
    provincia: provinciaOptionalSchema,
    nazione: z.string().trim().min(2, 'Nazione obbligatoria').max(50),
    codice_sdi_pec: z.string().trim().max(60).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (
      data.tipologia_cliente === 'azienda' &&
      (!data.ragione_sociale || data.ragione_sociale.trim().length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ragione_sociale'],
        message: 'La ragione sociale è obbligatoria per i clienti aziendali',
      });
    }
  });

export const loginSchema = z.object({
  email: z.string().trim().email('Email non valida'),
  password: z.string().min(1, 'Password obbligatoria'),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email('Email non valida'),
});

export const resetPasswordConfirmSchema = z.object({
  token: z.string().min(10, 'Token non valido'),
  password: z
    .string()
    .min(8, 'Password minimo 8 caratteri')
    .max(72, 'Password massimo 72 caratteri'),
});

export const clienteProfileUpdateSchema = z
  .object({
    nome: z.string().trim().min(1).max(50).optional(),
    cognome: z.string().trim().min(1).max(50).optional(),
    telefono: z.string().trim().max(25).optional().nullable(),
    attivo: z.boolean().optional(),
    tipologia_cliente: z.enum(['privato', 'azienda']).optional(),
    ragione_sociale: z.string().trim().max(100).optional().nullable(),
    indirizzo_fiscale: z.string().trim().min(2).max(120).optional(),
    cap: z.string().trim().min(3).max(10).optional(),
    citta: z.string().trim().min(1).max(60).optional(),
    provincia: provinciaOptionalSchema,
    nazione: z.string().trim().min(2).max(50).optional(),
    codice_sdi_pec: z.string().trim().max(60).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (
      data.tipologia_cliente === 'azienda' &&
      data.ragione_sociale !== undefined &&
      (!data.ragione_sociale || data.ragione_sociale.trim().length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ragione_sociale'],
        message: 'La ragione sociale è obbligatoria per tipologia azienda',
      });
    }
  });

export const adminProfileUpdateSchema = z.object({
  nome: z.string().trim().min(1).max(50).optional(),
  cognome: z.string().trim().min(1).max(50).optional(),
  telefono: z.string().trim().max(25).optional().nullable(),
  partita_iva: z
    .string()
    .trim()
    .regex(/^\d{11}$/, 'La Partita IVA italiana deve avere 11 cifre')
    .optional(),
  bio_professionale: z.string().trim().max(4000).optional().nullable(),
  lingue_lavoro: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .refine(
      (val) => val.split(',').every((code) => bcp47Schema.safeParse(code.trim()).success),
      'Tutte le lingue di lavoro devono essere codici BCP-47 separati da virgola'
    )
    .optional(),
});

export const serviceBaseSchema = z.object({
  nome_servizio: z.string().trim().min(2).max(80),
  descrizione: z.string().trim().max(2000).optional().nullable(),
  categoria: z.enum(['sincrono', 'asincrono']),
  unita_tariffaria: z.enum(['ora', 'sessione', 'parola', 'cartella']),
  tariffa_base: z.coerce.number().positive('La tariffa base deve essere positiva').max(999999.99),
  attivo: z.boolean().optional().default(true),
});

export const serviceSchema = serviceBaseSchema.superRefine((data, ctx) => {
  if (data.categoria === 'sincrono' && !['ora', 'sessione'].includes(data.unita_tariffaria)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['unita_tariffaria'],
      message: 'Un servizio sincrono richiede unità tariffaria ora o sessione',
    });
  }
  if (data.categoria === 'asincrono' && !['parola', 'cartella'].includes(data.unita_tariffaria)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['unita_tariffaria'],
      message: 'Un servizio asincrono richiede unità tariffaria parola o cartella',
    });
  }
});

export const availabilityCreateSchema = z.object({
  data_inizio: z.coerce.date(),
  data_fine: z.coerce.date(),
  stato_slot: z.enum(['libero', 'bloccato']).optional().default('libero'),
  repeat_weeks: z.coerce.number().int().min(1).max(12).optional().default(1),
});

export const availabilityUpdateSchema = z.object({
  data_inizio: z.coerce.date().optional(),
  data_fine: z.coerce.date().optional(),
  stato_slot: z.enum(['libero', 'bloccato']).optional(),
});

export const incaricoAdminUpdateSchema = z.object({
  titolo: z.string().trim().min(2).max(120).optional(),
  note_richiesta: z.string().trim().max(2000).optional().nullable(),
  lingua_sorgente: bcp47Schema.optional(),
  lingua_destinazione: bcp47Schema.optional().nullable().or(z.literal('')),
});

export const bookingCreateSchema = z.object({
  id_disponibilita: z.coerce.number().int().positive(),
  id_servizio: z.coerce.number().int().positive(),
  titolo: z.string().trim().min(2).max(120),
  note_richiesta: z.string().trim().max(2000).optional().nullable(),
  lingua_sorgente: bcp47Schema,
  lingua_destinazione: bcp47Schema.optional().nullable().or(z.literal('')),
  provider_video: z.enum(['google_meet', 'zoom']).default('google_meet'),
  id_cliente: z.coerce.number().int().positive().optional(),
});

export const bookingUpdateSchema = z.object({
  action: z.enum(['reschedule', 'cancel', 'complete', 'update_notes', 'confirm']).optional(),
  new_id_disponibilita: z.coerce.number().int().positive().optional(),
  note_richiesta: z.string().trim().max(2000).optional().nullable(),
  stato_prenotazione: z.enum(['in_attesa', 'confermata', 'completata', 'annullata']).optional(),
});

export const translationCreateSchema = z.object({
  id_servizio: z.coerce.number().int().positive(),
  titolo: z.string().trim().min(2).max(120),
  note_richiesta: z.string().trim().max(2000).optional().nullable(),
  lingua_sorgente: bcp47Schema,
  lingua_destinazione: bcp47Schema,
  quantita_metrica: z.coerce.number().int().positive('Quantità metrica deve essere >= 1'),
  scadenza_consegna: z.coerce.date(),
  id_cliente: z.coerce.number().int().positive().optional(),
});

export const translationUpdateSchema = z.object({
  note_richiesta: z.string().trim().max(2000).optional().nullable(),
  stato_workflow: z
    .enum(['da_prendere_in_carico', 'in_traduzione', 'in_revisione', 'consegnato', 'annullato'])
    .optional(),
  scadenza_consegna: z.coerce.date().optional(),
});

export const quoteCreateSchema = z.object({
  id_incarico: z.coerce.number().int().positive(),
  importo_netto: z.coerce.number().positive().max(9999999.99).optional(),
  aliquota_iva: z.coerce.number().min(0).max(99.99).default(22),
  data_validita: z.coerce.date(),
  stato_approvazione: z.enum(['bozza', 'inviato']).default('inviato'),
});

export const quoteUpdateSchema = z.object({
  action: z.enum(['accept', 'reject', 'send', 'cancel', 'update']).optional(),
  importo_netto: z.coerce.number().positive().max(9999999.99).optional(),
  aliquota_iva: z.coerce.number().min(0).max(99.99).optional(),
  data_validita: z.coerce.date().optional(),
});

export const ndaCreateSchema = z.object({
  id_incarico: z.coerce.number().int().positive(),
});

export const ndaSignSchema = z.object({
  accettato: z.literal(true, {
    errorMap: () => ({ message: 'È necessario accettare espressamente i termini dell’NDA' }),
  }),
  firmatario_nome: z.string().trim().min(2).max(100),
});

export const manualNotificationSchema = z.object({
  id_utente: z.coerce.number().int().positive(),
  id_incarico: z.coerce.number().int().positive().optional().nullable(),
  tipo_evento: z.string().trim().min(2).max(50).default('SOLLECITO_MANUALE'),
  oggetto: z.string().trim().min(2).max(150),
  messaggio: z.string().trim().min(2).max(4000),
});

function isValidCalendarIsoDate(value: string): boolean {
  const datePart = value.slice(0, 10);
  const dateCheck = new Date(`${datePart}T00:00:00.000Z`);
  if (Number.isNaN(dateCheck.getTime()) || dateCheck.toISOString().slice(0, 10) !== datePart) {
    return false;
  }
  const full = new Date(value);
  return !Number.isNaN(full.getTime());
}

export const analyticsQuerySchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/, 'Formato data from non valido (YYYY-MM-DD)')
    .refine(isValidCalendarIsoDate, 'Data di calendario from non valida')
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/, 'Formato data to non valido (YYYY-MM-DD)')
    .optional()
    .refine((v) => v === undefined || isValidCalendarIsoDate(v), 'Data di calendario to non valida'),
});
