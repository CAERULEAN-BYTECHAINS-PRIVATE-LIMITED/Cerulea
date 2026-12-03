/**
 * Cerulea Brand & Theme Tokens (SRS §2.7(13), STU-166, EXP-001).
 * Light theme is primary; dark mode is available.
 */
export const CERULEA_BRAND_COLORS = {
  sharedBlue: '#004AAD',
  ceruleaGold: '#EEC000',
  ceruleaGreen: '#30B700',
  lightPanel: '#9BB7D4',
  white: '#FFFFFF',
} as const;

export const CERULEA_THEMES = {
  light: {
    background: '#FFFFFF',
    surface: '#F6F9FC',
    panel: '#9BB7D4',
    textPrimary: '#0B1220',
    textSecondary: '#475569',
    accent: '#004AAD',
    gold: '#EEC000',
    success: '#30B700',
    border: '#D8E2EE',
    focusRing: '2px solid #004AAD',
  },
  dark: {
    background: '#080B12',
    surface: '#0F1624',
    panel: '#172236',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    accent: '#3B82F6',
    gold: '#EEC000',
    success: '#30B700',
    border: '#1E293B',
    focusRing: '2px solid #EEC000',
  },
} as const;

export type CeruleaThemeMode = keyof typeof CERULEA_THEMES;
