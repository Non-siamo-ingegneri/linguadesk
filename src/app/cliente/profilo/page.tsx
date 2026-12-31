'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function ClienteProfiloPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    email: '',
    nome: '',
    cognome: '',
    telefono: '',
    tipologia_cliente: 'privato' as 'privato' | 'azienda',
    ragione_sociale: '',
    cf_partita_iva: '',
    indirizzo_fiscale: '',
    cap: '',
    citta: '',
    provincia: '',
    nazione: '',
    codice_sdi_pec: '',
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/cliente/profile')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => {
        if (j.profile) {
          const p = j.profile;
          setForm({
            email: p.email,
            nome: p.nome,
            cognome: p.cognome,
            telefono: p.telefono ?? '',
            tipologia_cliente: p.cliente.tipologia_cliente,
            ragione_sociale: p.cliente.ragione_sociale ?? '',
            cf_partita_iva: p.cliente.cf_partita_iva,
            indirizzo_fiscale: p.cliente.indirizzo_fiscale,
            cap: p.cliente.cap,
            citta: p.cliente.citta,
            provincia: p.cliente.provincia ?? '',
            nazione: p.cliente.nazione,
            codice_sdi_pec: p.cliente.codice_sdi_pec ?? '',
          });
        }
      })
      .catch(() => setErr('Impossibile caricare il profilo.'))
      .finally(() => setLoading(false));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch('/api/cliente/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'Errore salvataggio');
      else setMsg('Profilo aggiornato con successo.');
    } catch {
      setErr('Errore di rete durante il salvataggio.');
    }
  }

  async function deactivate() {
    if (!confirm('Vuoi davvero disattivare il tuo account? I documenti fiscali storici saranno conservati.')) return;
    setErr(null);
    try {
      const res = await fetch('/api/cliente/profile', { method: 'DELETE' });
      if (res.ok) {
        router.push('/auth/login');
        router.refresh();
      } else {
        const json = await res.json().catch(() => ({}));
        setErr(json.error ?? 'Impossibile disattivare account.');
      }
    } catch {
      setErr('Errore di rete durante la disattivazione.');
    }
  }

  return (
    <section className="max-w-2xl rounded-lg border border-slate-200 bg-white p-6">
      <h1 className="text-2xl font-bold text-slate-900">Profilo Personale e Dati Fiscali</h1>
      {loading && <p className="mt-3 text-sm text-slate-600">Caricamento profilo...</p>}
      {msg && <p role="status" aria-live="polite" className="mt-3 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{msg}</p>}
      {err && <p role="alert" className="mt-3 rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">{err}</p>}
      {!loading && (
        <form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="prof-email" className="block text-sm font-medium">Email</label>
            <input id="prof-email" value={form.email} disabled className="mt-1 w-full rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="prof-cf" className="block text-sm font-medium">CF / P.IVA (immutabile)</label>
            <input id="prof-cf" value={form.cf_partita_iva} disabled className="mt-1 w-full rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="prof-nome" className="block text-sm font-medium">Nome</label>
            <input id="prof-nome" autoComplete="given-name" required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="prof-cognome" className="block text-sm font-medium">Cognome</label>
            <input id="prof-cognome" autoComplete="family-name" required value={form.cognome} onChange={(e) => setForm({ ...form, cognome: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="prof-tipo" className="block text-sm font-medium">Tipologia cliente</label>
            <select id="prof-tipo" value={form.tipologia_cliente} onChange={(e) => setForm({ ...form, tipologia_cliente: e.target.value as 'privato' | 'azienda' })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="privato">Privato</option>
              <option value="azienda">Azienda</option>
            </select>
          </div>
          <div>
            <label htmlFor="prof-ragione" className="block text-sm font-medium">
              Ragione Sociale {form.tipologia_cliente === 'azienda' ? '*' : '(opz.)'}
            </label>
            <input id="prof-ragione" autoComplete="organization" required={form.tipologia_cliente === 'azienda'} value={form.ragione_sociale} onChange={(e) => setForm({ ...form, ragione_sociale: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="prof-tel" className="block text-sm font-medium">Telefono</label>
            <input id="prof-tel" autoComplete="tel" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="prof-sdi" className="block text-sm font-medium">Codice SDI / PEC</label>
            <input id="prof-sdi" value={form.codice_sdi_pec} onChange={(e) => setForm({ ...form, codice_sdi_pec: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="prof-ind" className="block text-sm font-medium">Indirizzo Fiscale</label>
            <input id="prof-ind" autoComplete="street-address" required value={form.indirizzo_fiscale} onChange={(e) => setForm({ ...form, indirizzo_fiscale: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="prof-cap" className="block text-sm font-medium">CAP</label>
            <input id="prof-cap" autoComplete="postal-code" required value={form.cap} onChange={(e) => setForm({ ...form, cap: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="prof-citta" className="block text-sm font-medium">Città</label>
            <input id="prof-citta" autoComplete="address-level2" required value={form.citta} onChange={(e) => setForm({ ...form, citta: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="prof-prov" className="block text-sm font-medium">Provincia (2 lett.)</label>
            <input id="prof-prov" maxLength={2} value={form.provincia} onChange={(e) => setForm({ ...form, provincia: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="prof-naz" className="block text-sm font-medium">Nazione</label>
            <input id="prof-naz" autoComplete="country-name" required value={form.nazione} onChange={(e) => setForm({ ...form, nazione: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="flex items-center justify-between sm:col-span-2">
            <button type="submit" className="rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
              Salva modifiche
            </button>
            <button type="button" onClick={deactivate} className="rounded-md border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-50">
              Disattiva account (DL)
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
