'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const EMPTY_FORM = {
  email: '',
  password: '',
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
  nazione: 'Italia',
  codice_sdi_pec: '',
};

export default function RegistrazionePage() {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.user?.role) {
          router.replace(j.user.role === 'mediatrice' ? '/admin/dashboard' : '/cliente/dashboard');
        }
      })
      .catch(() => {});
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Errore registrazione');
        return;
      }
      router.push('/cliente/dashboard');
      router.refresh();
    } catch {
      setError('Errore di connessione durante la registrazione.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      <h1 className="text-2xl font-bold text-slate-900">Registrazione Cliente</h1>
      {error && (
        <p role="alert" className="mt-3 rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">
          {error}
        </p>
      )}
      <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="nome" className="block text-sm font-medium text-slate-700">Nome *</label>
          <input id="nome" autoComplete="given-name" required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="cognome" className="block text-sm font-medium text-slate-700">Cognome *</label>
          <input id="cognome" autoComplete="family-name" required value={form.cognome} onChange={(e) => setForm({ ...form, cognome: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">Email *</label>
          <input id="email" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-700">Password (min 8) *</label>
          <input id="password" type="password" autoComplete="new-password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="tipologia" className="block text-sm font-medium text-slate-700">Tipologia *</label>
          <select id="tipologia" value={form.tipologia_cliente} onChange={(e) => setForm({ ...form, tipologia_cliente: e.target.value as 'privato' | 'azienda' })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="privato">Privato</option>
            <option value="azienda">Azienda</option>
          </select>
        </div>
        {form.tipologia_cliente === 'azienda' && (
          <div>
            <label htmlFor="ragione_sociale" className="block text-sm font-medium text-slate-700">Ragione Sociale *</label>
            <input id="ragione_sociale" autoComplete="organization" required value={form.ragione_sociale} onChange={(e) => setForm({ ...form, ragione_sociale: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
        )}
        <div>
          <label htmlFor="cf_piva" className="block text-sm font-medium text-slate-700">CF / Partita IVA *</label>
          <input id="cf_piva" required value={form.cf_partita_iva} onChange={(e) => setForm({ ...form, cf_partita_iva: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="telefono" className="block text-sm font-medium text-slate-700">Telefono</label>
          <input id="telefono" autoComplete="tel" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="indirizzo" className="block text-sm font-medium text-slate-700">Indirizzo Fiscale *</label>
          <input id="indirizzo" autoComplete="street-address" required value={form.indirizzo_fiscale} onChange={(e) => setForm({ ...form, indirizzo_fiscale: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="cap" className="block text-sm font-medium text-slate-700">CAP *</label>
          <input id="cap" autoComplete="postal-code" required value={form.cap} onChange={(e) => setForm({ ...form, cap: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="citta" className="block text-sm font-medium text-slate-700">Città *</label>
          <input id="citta" autoComplete="address-level2" required value={form.citta} onChange={(e) => setForm({ ...form, citta: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="provincia" className="block text-sm font-medium text-slate-700">Provincia (2 lett.)</label>
          <input id="provincia" maxLength={2} value={form.provincia} onChange={(e) => setForm({ ...form, provincia: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="nazione" className="block text-sm font-medium text-slate-700">Nazione *</label>
          <input id="nazione" autoComplete="country-name" required value={form.nazione} onChange={(e) => setForm({ ...form, nazione: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="sdi" className="block text-sm font-medium text-slate-700">Codice SDI / PEC</label>
          <input id="sdi" value={form.codice_sdi_pec} onChange={(e) => setForm({ ...form, codice_sdi_pec: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" disabled={loading} className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50">
            {loading ? 'Registrazione in corso...' : 'Crea Account Cliente'}
          </button>
          <button type="button" onClick={() => setForm(EMPTY_FORM)} className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100">
            Svuota form
          </button>
          <Link href="/auth/login" className="ml-auto text-xs font-semibold text-blue-900 underline">
            Hai già un account? Accedi
          </Link>
        </div>
      </form>
    </section>
  );
}
