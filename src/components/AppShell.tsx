'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Menu, X, LogOut, ShieldCheck } from 'lucide-react';

type ShellRole = 'public' | 'cliente' | 'mediatrice';

const NAV_LINKS: Record<ShellRole, Array<{ href: string; label: string }>> = {
  public: [
    { href: '/', label: 'Home' },
    { href: '/chi-sono', label: 'Chi Sono' },
    { href: '/servizi', label: 'Servizi' },
    { href: '/calendario', label: 'Calendario' },
    { href: '/auth/login', label: 'Accedi' },
    { href: '/auth/registrazione', label: 'Registrati' },
  ],
  cliente: [
    { href: '/cliente/dashboard', label: 'Dashboard' },
    { href: '/chi-sono', label: 'Vetrina' },
    { href: '/servizi', label: 'Servizi' },
    { href: '/cliente/booking', label: 'Prenota' },
    { href: '/cliente/incarichi', label: 'Incarichi' },
    { href: '/cliente/prenotazioni', label: 'Prenotazioni' },
    { href: '/cliente/traduzioni', label: 'Traduzioni' },
    { href: '/cliente/documenti', label: 'Documenti' },
    { href: '/cliente/nda', label: 'NDA' },
    { href: '/cliente/preventivi', label: 'Preventivi' },
    { href: '/cliente/pagamenti', label: 'Pagamenti' },
    { href: '/cliente/fatture', label: 'Fatture' },
    { href: '/cliente/notifiche', label: 'Notifiche' },
    { href: '/cliente/profilo', label: 'Profilo' },
  ],
  mediatrice: [
    { href: '/admin/dashboard', label: 'Dashboard KPI' },
    { href: '/admin/clienti', label: 'Clienti' },
    { href: '/admin/listino', label: 'Listino' },
    { href: '/admin/agenda', label: 'Agenda' },
    { href: '/admin/incarichi', label: 'Incarichi' },
    { href: '/admin/sessioni', label: 'Sessioni' },
    { href: '/admin/traduzioni', label: 'Traduzioni' },
    { href: '/admin/documenti', label: 'Documenti' },
    { href: '/admin/nda', label: 'NDA' },
    { href: '/admin/preventivi', label: 'Preventivi' },
    { href: '/admin/incassi', label: 'Incassi' },
    { href: '/admin/fatture', label: 'Fatture' },
    { href: '/admin/notifiche', label: 'Notifiche' },
    { href: '/admin/profilo', label: 'Profilo' },
  ],
};

export function AppShell({
  role,
  title,
  userName,
  children,
}: {
  role: ShellRole;
  title: string;
  userName?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  async function handleLogout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Anche in caso di errore di rete, forza il rientro su login
    } finally {
      router.push('/auth/login');
      router.refresh();
    }
  }

  const links = NAV_LINKS[role];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <a href="#main-content" tabIndex={0} className="sr-only sr-only-focusable">
        Salta al contenuto principale
      </a>

      <header className="border-b border-slate-200 bg-white shadow-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href={
                role === 'mediatrice'
                  ? '/admin/dashboard'
                  : role === 'cliente'
                    ? '/cliente/dashboard'
                    : '/'
              }
              className="flex items-center gap-2 text-lg font-bold text-blue-900"
            >
              <ShieldCheck className="h-6 w-6 text-teal-700" aria-hidden="true" />
              <span>LinguaDesk</span>
            </Link>
            <span className="hidden text-sm text-slate-500 sm:inline" aria-hidden="true">|</span>
            <span className="hidden text-sm font-medium text-slate-700 sm:inline">{title}</span>
          </div>

          <div className="flex items-center gap-3">
            {userName && (
              <span className="hidden text-sm text-slate-700 md:inline">
                {userName} ({role === 'mediatrice' ? 'Admin' : 'Cliente'})
              </span>
            )}
            {role !== 'public' && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Esci</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="main-nav"
              aria-label={menuOpen ? 'Chiudi menu di navigazione' : 'Apri menu di navigazione'}
              className="rounded-md border border-slate-300 p-1.5 text-slate-700 lg:hidden"
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <nav
          id="main-nav"
          aria-label="Navigazione principale"
          className={`border-t border-slate-200 bg-slate-100 ${menuOpen ? 'block' : 'hidden'} lg:block`}
        >
          <ul className="mx-auto flex max-w-7xl flex-wrap gap-1 px-4 py-2 sm:px-6">
            {links.map((item) => {
              const active =
                pathname === item.href ||
                (item.href !== '/' && pathname.startsWith(`${item.href}/`));
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`inline-block rounded-md px-2.5 py-1.5 text-sm font-medium transition ${
                      active
                        ? 'bg-blue-900 text-white'
                        : 'text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-600">
        <div className="mx-auto max-w-7xl px-4">
          LinguaDesk — Gestione Servizi Linguistici, Sicurezza AES-256-GCM e Conformità GDPR
        </div>
      </footer>
    </div>
  );
}
