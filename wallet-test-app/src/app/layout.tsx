import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Cerulea Wallet — External Consumer dApp',
  description: 'Standalone Next.js consumer wallet connected to Cerulea Surface API with a scoped API key.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
