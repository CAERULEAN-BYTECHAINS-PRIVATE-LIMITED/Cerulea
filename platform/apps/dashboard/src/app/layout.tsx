import type { Metadata } from 'next';
import React from 'react';
import { DashboardAuthProvider } from '../components/DashboardAuthProvider';

export const metadata: Metadata = {
  title: 'Cerulea Dashboard',
  description: 'Operational control surface for deployed systems on Cerulea.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: "Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          WebkitFontSmoothing: 'antialiased',
          MozOsxFontSmoothing: 'grayscale',
          lineHeight: 1.5,
        }}
      >
        <style>{`
          *, *::before, *::after { box-sizing: border-box; }
          button:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible, a:focus-visible {
            outline: 2px solid #004AAD;
            outline-offset: 2px;
          }
          @media (prefers-reduced-motion: reduce) {
            *, *::before, *::after { transition: none !important; animation: none !important; }
          }
        `}</style>
        <DashboardAuthProvider>{children}</DashboardAuthProvider>
      </body>
    </html>
  );
}
