'use client';

import { createContext, useState, useMemo, ReactNode, useContext, useEffect } from 'react';
import { SessionProvider } from 'next-auth/react';

export const ThemeContext = createContext({
  mode: 'light' as 'light' | 'dark',
  toggleTheme: () => {},
});

export const useThemeToggle = () => useContext(ThemeContext);

export function Providers({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('cerulea-theme');
      if (saved === 'dark' || saved === 'light') {
        setMode(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (mode === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.add('light');
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('cerulea-theme', mode);
    } catch {
      // ignore storage errors
    }
  }, [mode]);

  const themeToggle = useMemo(
    () => ({
      mode,
      toggleTheme: () => {
        setMode((prevMode) => (prevMode === 'light' ? 'dark' : 'light'));
      },
    }),
    [mode]
  );

  return (
    <SessionProvider refetchOnWindowFocus={false} refetchInterval={0}>
      <ThemeContext.Provider value={themeToggle}>
        {children}
      </ThemeContext.Provider>
    </SessionProvider>
  );
}
