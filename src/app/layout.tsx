import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'LinguaDesk — Servizi Linguistici, Booking e Gestione Documentale',
  description:
    'Piattaforma gestionale per la mediazione linguistica: vetrina, booking sincrono, workflow traduzioni, documenti cifrati AES-256, NDA e fatturazione.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="it">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
