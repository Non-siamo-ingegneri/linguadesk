import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import { AppShell } from '@/components/AppShell';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect('/auth/login');
  if (session.role !== 'mediatrice') redirect('/cliente/dashboard');

  return (
    <AppShell
      role="mediatrice"
      title="Console Mediatrice (Admin)"
      userName={`${session.nome} ${session.cognome}`}
    >
      {children}
    </AppShell>
  );
}
