import { notFound } from 'next/navigation';
import { IncaricoVmd } from '@/components/IncaricoVmd';

export default async function AdminIncaricoDettaglioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const incaricoId = Number(id);
  if (!Number.isInteger(incaricoId) || incaricoId <= 0) notFound();
  return <IncaricoVmd incaricoId={incaricoId} role="mediatrice" />;
}
