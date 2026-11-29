import { redirect } from 'next/navigation';
import { connection } from 'next/server';

export const instant = false;

interface PageProps {
  params: Promise<{ id: string }>;
}

/**
 * Prevents `/app/clients/[id]/bills/new` from being captured by `[docId]` (`docId === 'new'`).
 * Redirects directly to the client's bills workspace where the accountant upload panel lives.
 */
export default async function NewClientBillPage({ params }: PageProps) {
  await connection();
  const { id } = await params;
  redirect(`/app/clients/${encodeURIComponent(id)}/bills`);
}
