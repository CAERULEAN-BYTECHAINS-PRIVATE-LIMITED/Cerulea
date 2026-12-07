import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Cerulea Explorer',
  description: 'Live chain, block, transaction, record, validator, and governance explorer for Cerulea.',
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
        {children}
      </body>
    </html>
  );
}
