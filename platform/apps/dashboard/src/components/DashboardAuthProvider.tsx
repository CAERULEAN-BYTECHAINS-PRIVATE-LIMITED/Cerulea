'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import SignInScreen from './screens/SignInScreen';

export type DashboardThemeMode = 'light' | 'dark';

interface DashboardAuthContextValue {
  token: string | undefined;
  themeMode: DashboardThemeMode;
  toggleTheme: () => void;
  setToken: (token: string | undefined) => void;
  signOut: () => void;
}

let inMemoryAccessToken: string | undefined;
const THEME_STORAGE_KEY = 'cerulea-dashboard-theme';

const DashboardAuthContext = createContext<DashboardAuthContextValue | null>(null);

export function DashboardAuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setTokenState] = useState<string | undefined>(inMemoryAccessToken);
  const [themeMode, setThemeMode] = useState<DashboardThemeMode>('light');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') {
        setThemeMode(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', themeMode);
    if (themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // ignore storage errors
    }
  }, [themeMode]);

  const setToken = (next: string | undefined) => {
    inMemoryAccessToken = next;
    setTokenState(next);
  };

  const signOut = () => {
    setToken(undefined);
  };

  const toggleTheme = () => {
    setThemeMode((m) => (m === 'light' ? 'dark' : 'light'));
  };

  return (
    <DashboardAuthContext.Provider value={{ token, themeMode, toggleTheme, setToken, signOut }}>
      {children}
    </DashboardAuthContext.Provider>
  );
}

export function useDashboardAuth(): DashboardAuthContextValue {
  const ctx = useContext(DashboardAuthContext);
  if (!ctx) {
    throw new Error('useDashboardAuth must be used within DashboardAuthProvider');
  }
  return ctx;
}

export function DashboardSignInView({ subtitle }: { subtitle?: string }) {
  const { themeMode, toggleTheme, setToken } = useDashboardAuth();
  return (
    <SignInScreen
      subtitle={subtitle}
      themeMode={themeMode}
      onToggleTheme={toggleTheme}
      onAuthenticated={(accessToken) => setToken(accessToken)}
    />
  );
}
