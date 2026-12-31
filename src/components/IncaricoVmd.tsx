'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { StatusBadge } from './StatusBadge';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/datetime';

interface IncaricoDetailData {
  id_incarico: number;
  titolo: string;
  note_richiesta: string | null;
  lingua_sorgente: string;
  lingua_destinazione: string | null;
  data_creazione: string;
  attivo: boolean;
  servizio: { nome_servizio: string; categoria: string; unita_tariffaria: string; tariffa_base: number };
  cliente: {
    tipologia_cliente: string;
    ragione_sociale: string | null;
    cf_partita_iva: string;
    utente: { nome: string; cognome: string; email: string };
  };
  prenotazione: {
    data_ora_inizio: string;
    durata_minuti: number;
    provider_video: string;
    url_meeting: string | null;
    id_meeting_esterno: string | null;
    stato_prenotazione: string;
    id_disponibilita: number;
  } | null;
  traduzione: {
    unita_misura: string;
    quantita_metrica: number;
    scadenza_consegna: string;
    stato_workflow: string;
  } | null;
  documenti: Array<{
    id_documento: number;
    nome_file: string;
    tipo_ruolo: string;
    caricato_da: string;
    hash_sha256: string;
    dimensione_byte: number;
    data_upload: string;
  }>;
  accordo_nda: {
    id_nda: number;
    stato_firma: string;
    timestamp_firma_cliente: string | null;
    ip_firmatario_cliente: string | null;
    timestamp_controfirma_mediatrice: string | null;
    hash_doc_firmato: string | null;
  } | null;
  preventivi: Array<{
    id_preventivo: number;
    numero_preventivo: string;
    importo_netto: number;
    aliquota_iva: number;
    importo_totale: number;
    data_validita: string;
    stato_approvazione: string;
    transazioni: Array<{
      id_transazione: number;
      stato_transazione: string;
      importo: number;
      codice_ricevuta: string | null;
      fattura: { id_fattura: number; numero_fattura: string; stato_fattura: string } | null;
    }>;
  }>;
}

interface FreeSlot {
  id_disponibilita: number;
  data_inizio: string;
  data_fine: string;
}

export function IncaricoVmd({
  incaricoId,
  role,
}: {
  incaricoId: number;
  role: 'cliente' | 'mediatrice';
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [data, setData] = useState<IncaricoDetailData | null>(null);
  const [freeSlots, setFreeSlots] = useState<FreeSlot[]>([]);
  const [newSlotId, setNewSlotId] = useState<number>(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [nextStatus, setNextStatus] = useState('');
  const [scadenzaEdit, setScadenzaEdit] = useState('');
  const [uploadRole, setUploadRole] = useState('sorgente');
  const [file, setFile] = useState<File | null>(null);
  const [quoteNet, setQuoteNet] = useState('');
  const [quoteVat, setQuoteVat] = useState('22');
  const [quoteStatus, setQuoteStatus] = useState<'inviato' | 'bozza'>('inviato');
  const [quoteValidita, setQuoteValidita] = useState('');
  const [signerName, setSignerName] = useState('');
  const [ndaAccepted, setNdaAccepted] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/incarichi/${incaricoId}`);
      if (!res.ok) {
        setErr('Impossibile caricare il dettaglio incarico.');
        return;
      }
      const json = await res.json();
      const inc: IncaricoDetailData = json.incarico;
      setData(inc);
      setNotes(inc.note_richiesta ?? '');
      if (inc.traduzione) {
        setNextStatus(inc.traduzione.stato_workflow);
        setScadenzaEdit(toLocalDateTimeInput(inc.traduzione.scadenza_consegna));
        setQuoteNet((Number(inc.servizio.tariffa_base) * inc.traduzione.quantita_metrica).toFixed(2));
      }
      if (inc.prenotazione) {
        const avRes = await fetch('/api/public/availability');
        if (avRes.ok) {
          const avJson = await avRes.json();
          const list: FreeSlot[] = avJson.slots ?? [];
          setFreeSlots(list);
          if (list[0]) setNewSlotId(list[0].id_disponibilita);
        }
      }
    } catch {
      setErr('Errore di rete nel caricamento incarico.');
    }
  }, [incaricoId]);

  useEffect(() => {
    setQuoteValidita(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    load();
  }, [load]);

  if (err && !data) {
    return (
      <p role="alert" className="rounded-md border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">
        {err}
      </p>
    );
  }
  if (!data) {
    return <p className="text-sm text-slate-600">Caricamento dettaglio incarico...</p>;
  }

  const isAdmin = role === 'mediatrice';

  async function apiCall(url: string, init: RequestInit, successMsg: string) {
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(url, init);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(json.error ?? 'Operazione non riuscita');
        return null;
      }
      setMsg(successMsg);
      await load();
      return json;
    } catch {
      setErr('Errore di rete durante la richiesta.');
      return null;
    }
  }

  async function saveNotes() {
    const endpoint = data?.traduzione
      ? `/api/translations/${incaricoId}`
      : `/api/bookings/${incaricoId}`;
    const payload = data?.traduzione
      ? { note_richiesta: notes }
      : { action: 'update_notes', note_richiesta: notes };
    await apiCall(
      endpoint,
      { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
      'Note aggiornate.'
    );
  }

  async function updateTranslationAdmin() {
    await apiCall(
      `/api/translations/${incaricoId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stato_workflow: nextStatus,
          ...(scadenzaEdit ? { scadenza_consegna: localDateTimeToIso(scadenzaEdit) } : {}),
        }),
      },
      'Traduzione aggiornata.'
    );
  }

  async function handleBookingAction(action: 'cancel' | 'complete' | 'confirm' | 'reschedule') {
    if (action === 'cancel' && !confirm('Confermi l’annullamento della prenotazione?')) return;
    await apiCall(
      `/api/bookings/${incaricoId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          action === 'reschedule' ? { action, new_id_disponibilita: newSlotId } : { action }
        ),
      },
      action === 'reschedule' ? 'Prenotazione riprogrammata.' : 'Prenotazione aggiornata.'
    );
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('id_incarico', String(incaricoId));
    fd.append('tipo_ruolo', uploadRole);
    const ok = await apiCall('/api/documents', { method: 'POST', body: fd }, 'Documento cifrato AES-256-GCM caricato.');
    if (ok) {
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleDeleteDraft(docId: number) {
    if (!confirm('Confermi l’eliminazione fisica della bozza temporanea?')) return;
    await apiCall(`/api/documents/${docId}`, { method: 'DELETE' }, 'Bozza eliminata definitivamente.');
  }

  async function handleCreateQuote(e: React.FormEvent) {
    e.preventDefault();
    const ok = await apiCall(
      '/api/quotes',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_incarico: incaricoId,
          ...(quoteNet ? { importo_netto: Number(quoteNet) } : {}),
          aliquota_iva: Number(quoteVat),
          data_validita: quoteValidita,
          stato_approvazione: quoteStatus,
        }),
      },
      quoteStatus === 'bozza' ? 'Bozza preventivo salvata.' : 'Preventivo emesso e inviato.'
    );
    if (ok && !data?.traduzione) setQuoteNet('');
  }

  async function handleCheckout(quoteId: number) {
    setErr(null);
    try {
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_preventivo: quoteId }),
      });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'Errore avvio checkout');
      else router.push(json.checkoutUrl);
    } catch {
      setErr('Errore di rete avvio checkout.');
    }
  }

  return (
    <div className="space-y-6">
      {msg && (
        <p role="status" aria-live="polite" className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
          {msg}
        </p>
      )}
      {err && (
        <p role="alert" className="rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">
          {err}
        </p>
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Incarico #{data.id_incarico}: {data.titolo}
            </h1>
            <p className="text-sm text-slate-600">
              Servizio: {data.servizio.nome_servizio} ({data.servizio.categoria}) | Coppia:{' '}
              {data.lingua_sorgente}
              {data.lingua_destinazione ? ` → ${data.lingua_destinazione}` : ''}
            </p>
            <p className="text-sm text-slate-600">
              Cliente: {data.cliente.ragione_sociale || `${data.cliente.utente.nome} ${data.cliente.utente.cognome}`} ({data.cliente.cf_partita_iva})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge value={data.attivo ? 'attivo' : 'annullato'} />
            {data.prenotazione && <StatusBadge value={data.prenotazione.stato_prenotazione} />}
            {data.traduzione && <StatusBadge value={data.traduzione.stato_workflow} />}
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="note-incarico" className="block text-sm font-medium text-slate-700">
              Note richiesta
            </label>
            <textarea
              id="note-incarico"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
            />
            <button
              type="button"
              onClick={saveNotes}
              className="mt-2 rounded-md bg-blue-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-800"
            >
              Salva note
            </button>
          </div>

          {data.prenotazione && (
            <div className="space-y-2 rounded-md bg-slate-50 p-3 text-sm">
              <h2 className="font-semibold text-slate-900">Dettaglio Sessione Live</h2>
              <p>Data/ora: {new Date(data.prenotazione.data_ora_inizio).toLocaleString('it-IT')}</p>
              <p>
                Durata: {data.prenotazione.durata_minuti} min ({data.prenotazione.provider_video})
                {data.prenotazione.id_meeting_esterno ? ` · ID: ${data.prenotazione.id_meeting_esterno}` : ''}
              </p>
              {data.prenotazione.url_meeting && (
                <p>
                  Link Meeting:{' '}
                  <a href={data.prenotazione.url_meeting} target="_blank" rel="noreferrer" className="font-medium text-blue-800 underline">
                    {data.prenotazione.url_meeting}
                    <span className="sr-only"> (apre in una nuova scheda)</span>
                  </a>
                </p>
              )}

              {(data.prenotazione.stato_prenotazione === 'in_attesa' ||
                data.prenotazione.stato_prenotazione === 'confermata') &&
                freeSlots.length > 0 && (
                  <div className="flex flex-wrap items-end gap-2 pt-2">
                    <div>
                      <label htmlFor="reschedule-slot" className="block text-xs font-medium text-slate-700">
                        Riprogramma su slot libero
                      </label>
                      <select
                        id="reschedule-slot"
                        value={newSlotId}
                        onChange={(e) => setNewSlotId(Number(e.target.value))}
                        className="mt-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                      >
                        {freeSlots.map((sl) => (
                          <option key={sl.id_disponibilita} value={sl.id_disponibilita}>
                            {new Date(sl.data_inizio).toLocaleString('it-IT')}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleBookingAction('reschedule')}
                      className="rounded-md border border-blue-900 bg-white px-2.5 py-1 text-xs font-semibold text-blue-900 hover:bg-blue-50"
                    >
                      Riprogramma
                    </button>
                  </div>
                )}

              <div className="flex flex-wrap gap-2 pt-2">
                {data.prenotazione.stato_prenotazione !== 'annullata' &&
                  data.prenotazione.stato_prenotazione !== 'completata' && (
                    <button
                      type="button"
                      onClick={() => handleBookingAction('cancel')}
                      className="rounded-md border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-50"
                    >
                      Annulla prenotazione
                    </button>
                  )}
                {isAdmin && data.prenotazione.stato_prenotazione === 'in_attesa' && (
                  <button
                    type="button"
                    onClick={() => handleBookingAction('confirm')}
                    className="rounded-md bg-blue-900 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    Conferma sessione
                  </button>
                )}
                {isAdmin && data.prenotazione.stato_prenotazione === 'confermata' && (
                  <button
                    type="button"
                    onClick={() => handleBookingAction('complete')}
                    className="rounded-md bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    Segna completata
                  </button>
                )}
              </div>
            </div>
          )}

          {data.traduzione && (
            <div className="space-y-2 rounded-md bg-slate-50 p-3 text-sm">
              <h2 className="font-semibold text-slate-900">Workflow Traduzione</h2>
              <p>
                Metrica: {data.traduzione.quantita_metrica} {data.traduzione.unita_misura}
              </p>
              <p>Scadenza: {new Date(data.traduzione.scadenza_consegna).toLocaleString('it-IT')}</p>
              {isAdmin &&
                data.traduzione.stato_workflow !== 'consegnato' &&
                data.traduzione.stato_workflow !== 'annullato' && (
                  <div className="flex flex-wrap items-end gap-2 pt-2">
                    <div>
                      <label htmlFor="wf-status" className="block text-xs font-medium text-slate-700">
                        Stato workflow
                      </label>
                      <select
                        id="wf-status"
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value)}
                        className="mt-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
                      >
                        <option value="da_prendere_in_carico">da_prendere_in_carico</option>
                        <option value="in_traduzione">in_traduzione</option>
                        <option value="in_revisione">in_revisione</option>
                        <option value="consegnato">consegnato</option>
                        <option value="annullato">annullato</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="wf-scadenza" className="block text-xs font-medium text-slate-700">
                        Scadenza consegna
                      </label>
                      <input
                        id="wf-scadenza"
                        type="datetime-local"
                        value={scadenzaEdit}
                        onChange={(e) => setScadenzaEdit(e.target.value)}
                        className="mt-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={updateTranslationAdmin}
                      className="rounded-md bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      Aggiorna traduzione
                    </button>
                  </div>
                )}
            </div>
          )}
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-bold text-slate-900">Documenti Cifrati (AES-256-GCM)</h2>
        <form onSubmit={handleUpload} className="mt-3 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="doc-file" className="block text-xs font-medium text-slate-700">
              File da cifrare (max 25 MB)
            </label>
            <input
              ref={fileInputRef}
              id="doc-file"
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="mt-1 text-sm"
            />
          </div>
          <div>
            <label htmlFor="doc-role" className="block text-xs font-medium text-slate-700">
              Ruolo documento
            </label>
            <select
              id="doc-role"
              value={uploadRole}
              onChange={(e) => setUploadRole(e.target.value)}
              className="mt-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
            >
              <option value="sorgente">sorgente</option>
              <option value="allegato">allegato</option>
              {isAdmin && <option value="tradotto">tradotto</option>}
              {isAdmin && <option value="bozza">bozza</option>}
            </select>
          </div>
          <button
            type="submit"
            disabled={!file}
            className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
          >
            Carica e cifra
          </button>
        </form>

        <ul className="mt-4 divide-y divide-slate-200 text-sm">
          {data.documenti.length === 0 && <li className="py-2 text-slate-500">Nessun documento caricato.</li>}
          {data.documenti.map((doc) => (
            <li key={doc.id_documento} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <span className="font-medium text-slate-900">{doc.nome_file}</span>{' '}
                <StatusBadge value={doc.tipo_ruolo} />{' '}
                <span className="text-xs text-slate-600">
                  ({doc.caricato_da}, {doc.dimensione_byte} B, {new Date(doc.data_upload).toLocaleDateString('it-IT')}, SHA-256: {doc.hash_sha256.slice(0, 12)}…)
                </span>
              </div>
              <div className="flex gap-2">
                <a
                  href={`/api/documents/${doc.id_documento}/download`}
                  className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-slate-100"
                >
                  Scarica (verifica SHA-256)
                </a>
                {isAdmin && doc.tipo_ruolo === 'bozza' && (
                  <button
                    type="button"
                    onClick={() => handleDeleteDraft(doc.id_documento)}
                    className="rounded-md border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-800 hover:bg-rose-50"
                  >
                    Elimina bozza
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-bold text-slate-900">Accordo di Non Divulgazione (NDA)</h2>
        {!data.accordo_nda ? (
          <div className="mt-2 flex items-center justify-between">
            <p className="text-sm text-slate-600">Nessun accordo NDA generato per questo incarico.</p>
            {isAdmin && (
              <button
                type="button"
                onClick={() =>
                  apiCall(
                    '/api/nda',
                    {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ id_incarico: incaricoId }),
                    },
                    'NDA generato e inviato al cliente.'
                  )
                }
                className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-800"
              >
                Genera NDA PDF
              </button>
            )}
          </div>
        ) : (
          <div className="mt-3 space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge value={data.accordo_nda.stato_firma} />
              <a
                href={`/api/nda/${data.accordo_nda.id_nda}/download?inline=1`}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-teal-800 underline"
              >
                Anteprima PDF<span className="sr-only"> (apre in una nuova scheda)</span>
              </a>
              <a
                href={`/api/nda/${data.accordo_nda.id_nda}/download`}
                className="font-medium text-blue-900 underline"
              >
                Scarica PDF NDA
              </a>
            </div>
            <dl className="grid gap-2 rounded bg-slate-50 p-3 text-xs sm:grid-cols-2">
              <div>
                <dt className="font-semibold text-slate-600">Firma Cliente</dt>
                <dd>
                  {data.accordo_nda.timestamp_firma_cliente
                    ? `${new Date(data.accordo_nda.timestamp_firma_cliente).toLocaleString('it-IT')} (IP: ${data.accordo_nda.ip_firmatario_cliente ?? 'N/D'})`
                    : 'In attesa'}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-600">Controfirma Mediatrice</dt>
                <dd>
                  {data.accordo_nda.timestamp_controfirma_mediatrice
                    ? new Date(data.accordo_nda.timestamp_controfirma_mediatrice).toLocaleString('it-IT')
                    : 'In attesa'}
                </dd>
              </div>
              {data.accordo_nda.hash_doc_firmato && (
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-slate-600">Impronta probatoria SHA-256</dt>
                  <dd className="break-all font-mono">{data.accordo_nda.hash_doc_firmato}</dd>
                </div>
              )}
            </dl>
            {!isAdmin && data.accordo_nda.stato_firma === 'in_attesa_cliente' && (
              <div className="space-y-2 rounded-md border border-slate-200 p-3">
                <div>
                  <label htmlFor="nda-signer" className="block text-xs font-medium text-slate-700">
                    Nome e Cognome firmatario *
                  </label>
                  <input
                    id="nda-signer"
                    type="text"
                    placeholder={`${data.cliente.utente.nome} ${data.cliente.utente.cognome}`}
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    className="mt-1 w-full max-w-sm rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={ndaAccepted}
                    onChange={(e) => setNdaAccepted(e.target.checked)}
                  />
                  <span>Dichiaro di aver letto e accettato integralmente le clausole dell’NDA.</span>
                </label>
                <button
                  type="button"
                  disabled={!ndaAccepted}
                  onClick={() =>
                    apiCall(
                      `/api/nda/${data.accordo_nda!.id_nda}/sign`,
                      {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          accettato: true,
                          firmatario_nome:
                            signerName.trim() || `${data.cliente.utente.nome} ${data.cliente.utente.cognome}`,
                        }),
                      },
                      'NDA firmato digitalmente.'
                    )
                  }
                  className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  Accetta e Firma Digitalmente
                </button>
              </div>
            )}
            {isAdmin && data.accordo_nda.stato_firma === 'firmato_cliente' && (
              <button
                type="button"
                onClick={() =>
                  apiCall(
                    `/api/nda/${data.accordo_nda!.id_nda}/countersign`,
                    { method: 'POST' },
                    'NDA controfirmato e sigillato.'
                  )
                }
                className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-800"
              >
                Controfirma e Sigilla NDA
              </button>
            )}
          </div>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-bold text-slate-900">Preventivi, Pagamenti e Fatture</h2>
        {isAdmin && (
          <form onSubmit={handleCreateQuote} className="mt-3 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="quote-net" className="block text-xs font-medium text-slate-700">
                Imponibile (EUR)
              </label>
              <input
                id="quote-net"
                type="number"
                step="0.01"
                required={!data.traduzione}
                value={quoteNet}
                onChange={(e) => setQuoteNet(e.target.value)}
                className="mt-1 w-32 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="quote-vat" className="block text-xs font-medium text-slate-700">
                IVA (%)
              </label>
              <input
                id="quote-vat"
                type="number"
                step="0.01"
                required
                value={quoteVat}
                onChange={(e) => setQuoteVat(e.target.value)}
                className="mt-1 w-20 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="quote-val" className="block text-xs font-medium text-slate-700">
                Validità
              </label>
              <input
                id="quote-val"
                type="date"
                required
                value={quoteValidita}
                onChange={(e) => setQuoteValidita(e.target.value)}
                className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="quote-st" className="block text-xs font-medium text-slate-700">
                Stato iniziale
              </label>
              <select
                id="quote-st"
                value={quoteStatus}
                onChange={(e) => setQuoteStatus(e.target.value as 'inviato' | 'bozza')}
                className="mt-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
              >
                <option value="inviato">Invia subito</option>
                <option value="bozza">Salva bozza</option>
              </select>
            </div>
            <button
              type="submit"
              className="rounded-md bg-blue-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-800"
            >
              Crea preventivo
            </button>
          </form>
        )}

        <div className="mt-4 space-y-3">
          {data.preventivi.length === 0 && (
            <p className="text-sm text-slate-500">Nessun preventivo associato.</p>
          )}
          {data.preventivi.map((prev) => {
            const paidTx = prev.transazioni.find((t) => t.stato_transazione === 'completata');
            return (
              <div key={prev.id_preventivo} className="rounded-md border border-slate-200 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold">{prev.numero_preventivo}</span> — Netto EUR{' '}
                    {Number(prev.importo_netto).toFixed(2)} + IVA {Number(prev.aliquota_iva)}% ={' '}
                    <strong>EUR {Number(prev.importo_totale).toFixed(2)}</strong>{' '}
                    <span className="text-xs text-slate-600">
                      (Valido fino al {new Date(prev.data_validita).toLocaleDateString('it-IT')})
                    </span>
                  </div>
                  <StatusBadge value={prev.stato_approvazione} />
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <a
                    href={`/api/quotes/${prev.id_preventivo}/download`}
                    className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-slate-100"
                  >
                    Scarica PDF Preventivo
                  </a>
                  {!isAdmin && prev.stato_approvazione === 'inviato' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          apiCall(
                            `/api/quotes/${prev.id_preventivo}`,
                            {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ action: 'accept' }),
                            },
                            'Preventivo accettato.'
                          )
                        }
                        className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        Accetta
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          apiCall(
                            `/api/quotes/${prev.id_preventivo}`,
                            {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ action: 'reject' }),
                            },
                            'Preventivo rifiutato.'
                          )
                        }
                        className="rounded-md border border-rose-300 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-50"
                      >
                        Rifiuta
                      </button>
                    </>
                  )}
                  {!isAdmin &&
                    !paidTx &&
                    (prev.stato_approvazione === 'approvato' ||
                      (!data.traduzione && prev.stato_approvazione === 'inviato')) && (
                      <button
                        type="button"
                        onClick={() => handleCheckout(prev.id_preventivo)}
                        className="rounded-md bg-blue-900 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800"
                      >
                        Paga ora online
                      </button>
                    )}
                  {isAdmin && prev.stato_approvazione === 'bozza' && (
                    <button
                      type="button"
                      onClick={() =>
                        apiCall(
                          `/api/quotes/${prev.id_preventivo}`,
                          {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'send' }),
                          },
                          'Preventivo inviato al cliente.'
                        )
                      }
                      className="rounded-md bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      Invia bozza
                    </button>
                  )}
                  {isAdmin && !paidTx && prev.stato_approvazione !== 'annullato' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!confirm('Confermi l’annullamento (DL) del preventivo?')) return;
                        apiCall(
                          `/api/quotes/${prev.id_preventivo}`,
                          {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'cancel' }),
                          },
                          'Preventivo annullato.'
                        );
                      }}
                      className="rounded-md border border-rose-300 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-50"
                    >
                      Annulla preventivo
                    </button>
                  )}
                </div>

                {prev.transazioni.length > 0 && (
                  <div className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-600">
                    {prev.transazioni.map((tx) => (
                      <div key={tx.id_transazione} className="flex flex-wrap items-center gap-2 py-1">
                        <span>Transazione #{tx.id_transazione}:</span>
                        <StatusBadge value={tx.stato_transazione} />
                        {tx.codice_ricevuta && <span>Ricevuta: {tx.codice_ricevuta}</span>}
                        {tx.fattura && (
                          <>
                            <a
                              href={`/api/invoices/${tx.fattura.id_fattura}/download`}
                              className="font-semibold text-blue-900 underline"
                            >
                              Scarica Fattura {tx.fattura.numero_fattura} ({tx.fattura.stato_fattura})
                            </a>
                            {isAdmin && tx.fattura.stato_fattura === 'emessa' && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!confirm('Confermi lo storno contabile della fattura?')) return;
                                  apiCall(
                                    `/api/invoices/${tx.fattura!.id_fattura}`,
                                    {
                                      method: 'PATCH',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ action: 'storna' }),
                                    },
                                    'Fattura stornata contabilmente.'
                                  );
                                }}
                                className="font-semibold text-rose-800 underline"
                              >
                                Storna (U*)
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
