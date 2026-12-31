'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

function resolvePostLoginPath(role: 'cliente' | 'mediatrice'): string {
  const next = new URLSearchParams(window.location.search).get('next');
  if (
    next &&
    next.startsWith('/') &&
    !next.startsWith('//') &&
    ((role === 'cliente' && next.startsWith('/cliente')) ||
      (role === 'mediatrice' && next.startsWith('/admin')))
  ) {
    return next;
  }
  return role === 'mediatrice' ? '/admin/dashboard' : '/cliente/dashboard';
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.user?.role === 'cliente' || j?.user?.role === 'mediatrice') {
          router.replace(resolvePostLoginPath(j.user.role));
        }
      })
      .catch(() => {});
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Errore durante l’accesso');
        return;
      }

      const role = json.user.role as 'cliente' | 'mediatrice';
      router.push(resolvePostLoginPath(role));
      router.refresh();
    } catch {
      setError('Errore di connessione. Riprova tra qualche istante.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      <h1 className="text-2xl font-bold text-slate-900">Accedi a LinguaDesk</h1>
      {error && (
        <p role="alert" className="mt-3 rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">
          {error}
        </p>
      )}
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-700">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {loading ? 'Accesso in corso...' : 'Accedi'}
        </button>
      </form>
      <div className="mt-4 flex justify-between text-xs text-slate-600">
        <Link href="/auth/registrazione" className="font-semibold text-blue-900 underline">
          Crea un account cliente
        </Link>
        <Link href="/auth/reset-password" className="font-semibold text-blue-900 underline">
          Password dimenticata?
        </Link>
      </div>
    </section>
  );
}
