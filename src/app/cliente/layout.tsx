import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import { AppShell } from '@/components/AppShell';

export const dynamic = 'force-dynamic';

export default async function ClienteLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect('/auth/login');
  if (session.role !== 'cliente') redirect('/admin/dashboard');

  return (
    <AppShell
      role="cliente"
      title="Area Cliente"
      userName={`${session.nome} ${session.cognome}`}
    >
      {children}
    </AppShell>
  );
}
