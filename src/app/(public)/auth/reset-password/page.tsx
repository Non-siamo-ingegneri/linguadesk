'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

export default function ResetPasswordPage() {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('token');
    if (t) setToken(t);
  }, []);

  async function requestReset(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Errore richiesta');
      else setMessage(json.message ?? 'Richiesta inviata.');
    } catch {
      setError('Errore di connessione.');
    } finally {
      setLoading(false);
    }
  }

  async function confirmReset(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setMessage(null);
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: newPassword }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Errore aggiornamento password');
      else setMessage(json.message ?? 'Password aggiornata.');
    } catch {
      setError('Errore di connessione.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6">
      <h1 className="text-2xl font-bold text-slate-900">Recupero Password</h1>
      {message && (
        <p role="status" aria-live="polite" className="mt-3 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">
          {error}
        </p>
      )}
      {!token ? (
        <form onSubmit={requestReset} className="mt-4 space-y-4">
          <div>
            <label htmlFor="reset-email" className="block text-sm font-medium text-slate-700">Email</label>
            <input id="reset-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button type="submit" disabled={loading} className="w-full rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            {loading ? 'Invio in corso...' : 'Invia link di ripristino'}
          </button>
        </form>
      ) : (
        <form onSubmit={confirmReset} className="mt-4 space-y-4">
          <div>
            <label htmlFor="new-password" className="block text-sm font-medium text-slate-700">Nuova password (min 8 caratteri)</label>
            <input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button type="submit" disabled={loading} className="w-full rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            {loading ? 'Salvataggio...' : 'Imposta nuova password'}
          </button>
        </form>
      )}
      <p className="mt-4 text-xs text-slate-600">
        <Link href="/auth/login" className="font-semibold text-blue-900 underline">Torna al login</Link>
      </p>
    </section>
  );
}
