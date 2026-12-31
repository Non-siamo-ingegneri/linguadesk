'use client';

import { useEffect, useState } from 'react';

export default function AdminProfiloPage() {
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    email: '',
    nome: '',
    cognome: '',
    telefono: '',
    partita_iva: '',
    bio_professionale: '',
    lingue_lavoro: '',
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/admin/profile')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => {
        if (j.profile) {
          setForm({
            email: j.profile.email,
            nome: j.profile.nome,
            cognome: j.profile.cognome,
            telefono: j.profile.telefono ?? '',
            partita_iva: j.profile.mediatrice.partita_iva,
            bio_professionale: j.profile.mediatrice.bio_professionale ?? '',
            lingue_lavoro: j.profile.mediatrice.lingue_lavoro,
          });
        }
      })
      .catch(() => setErr('Impossibile caricare il profilo professionale.'))
      .finally(() => setLoading(false));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch('/api/admin/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'Errore aggiornamento profilo');
      else setMsg('Profilo professionale aggiornato.');
    } catch {
      setErr('Errore di rete durante il salvataggio.');
    }
  }

  return (
    <section className="max-w-2xl rounded-lg border border-slate-200 bg-white p-6">
      <h1 className="text-2xl font-bold text-slate-900">Profilo Professionale Mediatrice</h1>
      {loading && <p className="mt-3 text-sm text-slate-600">Caricamento profilo...</p>}
      {msg && <p role="status" aria-live="polite" className="mt-3 rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{msg}</p>}
      {err && <p role="alert" className="mt-3 rounded border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">{err}</p>}
      {!loading && (
        <form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="adm-email" className="block text-sm font-medium">Email account</label>
            <input id="adm-email" value={form.email} disabled className="mt-1 w-full rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="adm-nome" className="block text-sm font-medium">Nome *</label>
            <input id="adm-nome" autoComplete="given-name" required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="adm-cognome" className="block text-sm font-medium">Cognome *</label>
            <input id="adm-cognome" autoComplete="family-name" required value={form.cognome} onChange={(e) => setForm({ ...form, cognome: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="adm-piva" className="block text-sm font-medium">Partita IVA (11 cifre) *</label>
            <input id="adm-piva" required value={form.partita_iva} onChange={(e) => setForm({ ...form, partita_iva: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="adm-tel" className="block text-sm font-medium">Telefono</label>
            <input id="adm-tel" autoComplete="tel" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="adm-lingue" className="block text-sm font-medium">Lingue di lavoro (BCP-47 separate da virgola) *</label>
            <input id="adm-lingue" required value={form.lingue_lavoro} onChange={(e) => setForm({ ...form, lingue_lavoro: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="adm-bio" className="block text-sm font-medium">Biografia professionale</label>
            <textarea id="adm-bio" rows={4} value={form.bio_professionale} onChange={(e) => setForm({ ...form, bio_professionale: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className="rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
              Salva profilo
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
