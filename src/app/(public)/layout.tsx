import { getSession } from '@/lib/auth/session';
import { AppShell } from '@/components/AppShell';

export const dynamic = 'force-dynamic';

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  const role = session?.role ?? 'public';
  const title =
    role === 'mediatrice'
      ? 'Console Mediatrice (Admin)'
      : role === 'cliente'
        ? 'Area Cliente'
        : 'Vetrina Professionale';

  return (
    <AppShell
      role={role}
      title={title}
      userName={session ? `${session.nome} ${session.cognome}` : undefined}
    >
      {children}
    </AppShell>
  );
}
