const COLOR_MAP: Record<string, string> = {
  attivo: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  libero: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  confermata: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  completata: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  consegnato: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  approvato: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  emessa: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  inviata: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  controfirmato: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  tradotto: 'bg-emerald-100 text-emerald-900 border-emerald-300',

  in_attesa: 'bg-amber-100 text-amber-900 border-amber-300',
  in_attesa_cliente: 'bg-amber-100 text-amber-900 border-amber-300',
  inviato: 'bg-blue-100 text-blue-900 border-blue-300',
  prenotato: 'bg-blue-100 text-blue-900 border-blue-300',
  in_traduzione: 'bg-blue-100 text-blue-900 border-blue-300',
  sincrono: 'bg-blue-100 text-blue-900 border-blue-300',
  azienda: 'bg-blue-100 text-blue-900 border-blue-300',
  sorgente: 'bg-blue-100 text-blue-900 border-blue-300',
  in_revisione: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  firmato_cliente: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  asincrono: 'bg-teal-100 text-teal-900 border-teal-300',
  privato: 'bg-teal-100 text-teal-900 border-teal-300',
  allegato: 'bg-slate-200 text-slate-900 border-slate-300',
  iniziata: 'bg-amber-100 text-amber-900 border-amber-300',
  in_coda: 'bg-amber-100 text-amber-900 border-amber-300',
  da_prendere_in_carico: 'bg-slate-200 text-slate-900 border-slate-300',
  bozza: 'bg-slate-200 text-slate-900 border-slate-300',

  disattivo: 'bg-rose-100 text-rose-900 border-rose-300',
  annullata: 'bg-rose-100 text-rose-900 border-rose-300',
  annullato: 'bg-rose-100 text-rose-900 border-rose-300',
  bloccato: 'bg-rose-100 text-rose-900 border-rose-300',
  rifiutato: 'bg-rose-100 text-rose-900 border-rose-300',
  scaduto: 'bg-rose-100 text-rose-900 border-rose-300',
  fallita: 'bg-rose-100 text-rose-900 border-rose-300',
  stornata: 'bg-rose-100 text-rose-900 border-rose-300',
  rimborsata: 'bg-purple-100 text-purple-900 border-purple-300',
};

export function StatusBadge({ value }: { value: string }) {
  const cls = COLOR_MAP[value] ?? 'bg-slate-100 text-slate-800 border-slate-300';
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {value.replace(/_/g, ' ')}
    </span>
  );
}
