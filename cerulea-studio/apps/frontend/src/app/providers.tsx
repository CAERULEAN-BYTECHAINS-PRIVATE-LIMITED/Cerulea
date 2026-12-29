'use client';

import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { createContext, useState, useMemo, useEffect, ReactNode, useContext } from 'react';
import { SessionProvider } from 'next-auth/react';
import { finalLightTheme, finalDarkTheme } from '@/theme/theme';

const THEME_STORAGE_KEY = 'cerulea-theme-mode';

export const ThemeContext = createContext({
  toggleTheme: () => {},
});

export const useThemeToggle = () => useContext(ThemeContext);

export function Providers({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        setMode(saved);
        document.documentElement.dataset.theme = saved;
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const themeToggle = useMemo(
    () => ({
      toggleTheme: () => {
        setMode((prevMode) => {
          const next = prevMode === 'light' ? 'dark' : 'light';
          try {
            window.localStorage.setItem(THEME_STORAGE_KEY, next);
            document.documentElement.dataset.theme = next;
          } catch {
            // Ignore storage access errors
          }
          return next;
        });
      },
    }),
    []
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

