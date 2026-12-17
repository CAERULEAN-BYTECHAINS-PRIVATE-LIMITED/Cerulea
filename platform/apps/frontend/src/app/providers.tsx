'use client';

import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { createContext, useState, useMemo, ReactNode, useContext, useEffect } from 'react';
import { SessionProvider } from 'next-auth/react';
import { finalLightTheme, finalDarkTheme } from '@/theme/theme';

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

  const theme = useMemo(() => (mode === 'light' ? finalLightTheme : finalDarkTheme), [mode]);

  return (
    <SessionProvider refetchOnWindowFocus={false} refetchInterval={0}>
      <ThemeContext.Provider value={themeToggle}>
        <ThemeProvider theme={theme}>
          <CssBaseline />
          {children}
        </ThemeProvider>
      </ThemeContext.Provider>
    </SessionProvider>
  );
}
