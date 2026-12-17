import type { Metadata } from 'next';
import { ReactNode } from 'react';
import { Providers } from './providers';
import { StudioProvider } from '@/context/StudioContext';
import NavBar from '../components/NavBar';
import Background from '@/components/Theme/Background';
import ClientAssistant from '@/components/AI/ClientAssistant';
import './globals.css';

export const metadata: Metadata = {
  title: 'Cerulea Studio',
  description: 'The AI Layer 1 for the next internet',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="light">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Red+Hat+Text:wght@500;600;700&family=Source+Code+Pro:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block"
          rel="stylesheet"
        />
      </head>
      <body suppressHydrationWarning>
        <Providers>
          <StudioProvider>
            <Background />
            <NavBar />
            {children}
            <ClientAssistant />
          </StudioProvider>
        </Providers>
      </body>
    </html>
  );
}
