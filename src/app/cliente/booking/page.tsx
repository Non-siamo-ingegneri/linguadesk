'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

interface Slot {
  id_disponibilita: number;
  data_inizio: string;
  data_fine: string;
}
interface Service {
  id_servizio: number;
  nome_servizio: string;
  categoria: string;
  unita_tariffaria: string;
  tariffa_base: number;
}

export default function ClienteBookingPage() {
  const router = useRouter();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<number>(0);
  const [selectedService, setSelectedService] = useState<number>(0);
  const [titolo, setTitolo] = useState('');
  const [linguaSorgente, setLinguaSorgente] = useState('it-IT');
  const [linguaDest, setLinguaDest] = useState('en-GB');
  const [providerVideo, setProviderVideo] = useState<'google_meet' | 'zoom'>('google_meet');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qSlot = Number(params.get('slot'));
    const qServ = Number(params.get('servizio'));

    Promise.all([
      fetch('/api/public/availability').then((r) => r.json()),
      fetch('/api/public/services?categoria=sincrono').then((r) => r.json()),
    ])
      .then(([a, s]) => {
        const slotList: Slot[] = a.slots ?? [];
        const svcList: Service[] = s.services ?? [];
        setSlots(slotList);
        setServices(svcList);
        setSelectedSlot(
          slotList.some((x) => x.id_disponibilita === qSlot)
            ? qSlot
            : (slotList[0]?.id_disponibilita ?? 0)
        );
        setSelectedService(
          svcList.some((x) => x.id_servizio === qServ)
            ? qServ
            : (svcList[0]?.id_servizio ?? 0)
        );
      })
      .catch(() => setErr('Errore nel caricamento di slot e servizi.'))
      .finally(() => setLoading(false));
  }, []);

  const quotePreview = useMemo(() => {
    const svc = services.find((s) => s.id_servizio === selectedService);
    const slot = slots.find((s) => s.id_disponibilita === selectedSlot);
    if (!svc || !slot) return null;
    const mins = Math.max(
      15,
      Math.round((new Date(slot.data_fine).getTime() - new Date(slot.data_inizio).getTime()) / 60000)
    );
    const net = Math.round(Number(svc.tariffa_base) * (svc.unita_tariffaria === 'ora' ? mins / 60 : 1) * 100) / 100;
    const iva = Math.round(net * 22) / 100;
    return { mins, net, iva, total: Math.round((net + iva) * 100) / 100 };
  }, [services, slots, selectedService, selectedSlot]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_disponibilita: selectedSlot,
          id_servizio: selectedService,
          titolo,
          lingua_sorgente: linguaSorgente,
          lingua_destinazione: linguaDest || null,
          provider_video: providerVideo,
          note_richiesta: note || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'Errore prenotazione');
      else router.push(`/cliente/incarichi/${json.incarico.id_incarico}`);
    } catch {
      setErr('Errore di rete durante la prenotazione.');
    }
  }

  return (
    <section className="max-w-2xl rounded-lg border border-slate-200 bg-white p-6">
      <h1 className="text-2xl font-bold text-slate-900">Prenotazione Sessione Live</h1>
      <p className="mt-1 text-sm text-slate-600">
        Seleziona uno slot libero e il servizio sincrono: il preventivo viene generato automaticamente.
      </p>
      {loading && <p className="mt-3 text-sm text-slate-600">Caricamento disponibilità...</p>}
      {err && <p role="alert" className="mt-3 rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">{err}</p>}
      {!loading && (
        <form onSubmit={submit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="bk-service" className="block text-sm font-medium">Servizio sincrono *</label>
            <select id="bk-service" value={selectedService} onChange={(e) => setSelectedService(Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
              {services.map((s) => (
                <option key={s.id_servizio} value={s.id_servizio}>
                  {s.nome_servizio} — EUR {Number(s.tariffa_base).toFixed(2)} / {s.unita_tariffaria}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="bk-slot" className="block text-sm font-medium">Slot disponibile *</label>
            <select
              id="bk-slot"
              disabled={slots.length === 0}
              value={selectedSlot}
              onChange={(e) => setSelectedSlot(Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            >
              {slots.length === 0 && (
                <option value={0}>Nessuno slot libero disponibile</option>
              )}
              {slots.map((sl) => (
                <option key={sl.id_disponibilita} value={sl.id_disponibilita}>
                  {new Date(sl.data_inizio).toLocaleString('it-IT')} → {new Date(sl.data_fine).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="bk-title" className="block text-sm font-medium">Titolo sessione *</label>
            <input id="bk-title" required value={titolo} onChange={(e) => setTitolo(e.target.value)} placeholder="Es. Trattativa fornitore DE" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="bk-ls" className="block text-sm font-medium">Lingua sorgente *</label>
              <input id="bk-ls" required value={linguaSorgente} onChange={(e) => setLinguaSorgente(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="bk-ld" className="block text-sm font-medium">Lingua dest. (opz.)</label>
              <input id="bk-ld" value={linguaDest} onChange={(e) => setLinguaDest(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="bk-pv" className="block text-sm font-medium">Piattaforma</label>
              <select id="bk-pv" value={providerVideo} onChange={(e) => setProviderVideo(e.target.value as 'google_meet' | 'zoom')} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="google_meet">Google Meet</option>
                <option value="zoom">Zoom</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="bk-note" className="block text-sm font-medium">Note pre-carico</label>
            <textarea id="bk-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>

          {quotePreview && (
            <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">
              <p className="font-semibold">Anteprima Preventivo Automatico ({quotePreview.mins} min)</p>
              <p>
                Imponibile: EUR {quotePreview.net.toFixed(2)} + IVA 22%: EUR {quotePreview.iva.toFixed(2)} ={' '}
                <strong>Totale EUR {quotePreview.total.toFixed(2)}</strong>
              </p>
            </div>
          )}

          <button type="submit" disabled={!selectedSlot || !selectedService} className="rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            Conferma prenotazione e genera preventivo
          </button>
        </form>
      )}
    </section>
  );
}
