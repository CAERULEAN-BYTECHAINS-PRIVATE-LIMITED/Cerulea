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
    background: '#F7F9FF',
    surface: '#F7F9FF',
    surfaceLowest: '#FFFFFF',
    surfaceLow: '#EDF4FF',
    surfaceContainer: '#E2EFFF',
    surfaceHigh: '#D8EAFF',
    surfaceHighest: '#CDE5FF',
    panel: '#9BB7D4',
    textPrimary: '#001D32',
    textSecondary: '#434653',
    accent: '#004AAD',
    primary: '#00357F',
    onPrimary: '#FFFFFF',
    gold: '#EEC000',
    success: '#30B700',
    error: '#BA1A1A',
    border: '#C3C6D5',
    outline: '#737784',
    focusRing: '2px solid #004AAD',
  },
  dark: {
    background: '#001525',
    surface: '#001525',
    surfaceLowest: '#000F1D',
    surfaceLow: '#001D32',
    surfaceContainer: '#002238',
    surfaceHigh: '#0D2C43',
    surfaceHighest: '#1A374F',
    panel: '#172236',
    textPrimary: '#CDE5FF',
    textSecondary: '#C3C6D5',
    accent: '#B0C6FF',
    primary: '#B0C6FF',
    onPrimary: '#002D6E',
    gold: '#EEC000',
    success: '#5EE139',
    error: '#FFB4AB',
    border: '#434653',
    outline: '#8D909E',
    focusRing: '2px solid #EEC000',
  },
} as const;

export type CeruleaThemeMode = keyof typeof CERULEA_THEMES;
