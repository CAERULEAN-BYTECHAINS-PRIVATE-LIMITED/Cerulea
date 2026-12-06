'use client';
import { createTheme, responsiveFontSizes } from '@mui/material/styles';
import { CERULEA_THEMES } from '../../../../packages/ui-tokens/src';

const commonSettings = {
  typography: { fontFamily: ['Inter', 'sans-serif'].join(',') },
  shape: { borderRadius: 16 },
};

// --- Light Glass Theme (Primary per SRS §2.7(13) & STU-166) ---
let lightTheme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: CERULEA_THEMES.light.accent },
    secondary: { main: CERULEA_THEMES.light.gold },
    success: { main: CERULEA_THEMES.light.success },
    background: {
      default: CERULEA_THEMES.light.surface,
      paper: CERULEA_THEMES.light.background,
    },
    text: {
      primary: CERULEA_THEMES.light.textPrimary,
      secondary: CERULEA_THEMES.light.textSecondary,
    },
  },
  ...commonSettings,
});

lightTheme = createTheme(lightTheme, {
  components: {
    MuiAppBar: { styleOverrides: { root: { color: lightTheme.palette.text.primary }}},
    MuiButton: { styleOverrides: { root: { textTransform: 'none', fontWeight: 600, borderRadius: '999px', boxShadow: 'none' }}},
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          backgroundColor: 'rgba(255,255,255,0.98)',
          color: '#172b4d',
          border: '1px solid rgba(0,0,0,0.12)',
          backdropFilter: 'blur(12px)',
          boxShadow: '0 8px 32px rgba(0,0,0,0.14)',
          borderRadius: 8,
          fontSize: '0.78rem',
          padding: '8px 12px',
        },
        arrow: { color: 'rgba(255,255,255,0.98)' },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          backgroundColor: '#ffffff',
          backgroundImage: 'none',
        },
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: {
          backgroundColor: '#ffffff',
          backgroundImage: 'none',
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          backgroundColor: '#ffffff',
          backgroundImage: 'none',
        },
      },
    },
  },
});

// --- Dark Glass Theme ---
let darkTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: CERULEA_THEMES.dark.accent },
    secondary: { main: CERULEA_THEMES.dark.gold },
    success: { main: CERULEA_THEMES.dark.success },
    background: {
      default: CERULEA_THEMES.dark.background,
      paper: CERULEA_THEMES.dark.surface,
    },
    text: {
      primary: CERULEA_THEMES.dark.textPrimary,
      secondary: CERULEA_THEMES.dark.textSecondary,
    },
  },
  ...commonSettings,
});

darkTheme = createTheme(darkTheme, {
  components: {
    MuiButton: { ...lightTheme.components?.MuiButton },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          backgroundColor: 'rgba(20,20,24,0.98)',
          color: '#e6edf3',
          border: '1px solid rgba(255,255,255,0.1)',
          backdropFilter: 'blur(12px)',
          boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
          borderRadius: 8,
          fontSize: '0.78rem',
          padding: '8px 12px',
        },
        arrow: { color: 'rgba(20,20,24,0.98)' },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          backgroundColor: '#1a1f2e',
          backgroundImage: 'none',
        },
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: {
          backgroundColor: '#1a1f2e',
          backgroundImage: 'none',
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          backgroundColor: '#1a1f2e',
          backgroundImage: 'none',
        },
      },
    },
  },
});

export const finalLightTheme = responsiveFontSizes(lightTheme);
export const finalDarkTheme = responsiveFontSizes(darkTheme);