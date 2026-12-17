'use client';
import { createTheme, responsiveFontSizes } from '@mui/material/styles';
import { CERULEA_THEMES } from '../../../../packages/ui-tokens/src';

const commonSettings = {
  typography: {
    fontFamily: ['"Instrument Sans"', 'Inter', 'sans-serif'].join(','),
    h1: { fontFamily: ['"Red Hat Text"', 'sans-serif'].join(','), fontWeight: 700, letterSpacing: '-0.5px' },
    h2: { fontFamily: ['"Red Hat Text"', 'sans-serif'].join(','), fontWeight: 700, letterSpacing: '-0.25px' },
    h3: { fontFamily: ['"Red Hat Text"', 'sans-serif'].join(','), fontWeight: 700, letterSpacing: '-0.2px' },
    h4: { fontFamily: ['"Red Hat Text"', 'sans-serif'].join(','), fontWeight: 700, letterSpacing: '-0.15px' },
    h5: { fontFamily: ['"Red Hat Text"', 'sans-serif'].join(','), fontWeight: 600, letterSpacing: '-0.1px' },
    h6: { fontFamily: ['"Red Hat Text"', 'sans-serif'].join(','), fontWeight: 600 },
    subtitle1: { fontFamily: ['"Instrument Sans"', 'sans-serif'].join(','), fontWeight: 600 },
    subtitle2: { fontFamily: ['"Instrument Sans"', 'sans-serif'].join(','), fontWeight: 600 },
    button: { fontFamily: ['"Instrument Sans"', 'sans-serif'].join(','), fontWeight: 600, textTransform: 'none' as const },
  },
  shape: { borderRadius: 12 },
};

// --- Stitch Material 3 Light Theme (Primary) ---
let lightTheme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#004AAD',
      dark: '#00357F',
      light: '#E2EFFF',
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: '#EEC000',
      dark: '#735C00',
      light: '#FFCF20',
      contrastText: '#231A00',
    },
    success: {
      main: '#30B700',
      dark: '#0C4300',
      contrastText: '#FFFFFF',
    },
    error: {
      main: '#BA1A1A',
      light: '#FFDAD6',
      contrastText: '#FFFFFF',
    },
    divider: CERULEA_THEMES.light.border,
    background: {
      default: CERULEA_THEMES.light.surface,
      paper: CERULEA_THEMES.light.surfaceLowest,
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
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: CERULEA_THEMES.light.surfaceLowest,
          color: CERULEA_THEMES.light.textPrimary,
          borderBottom: `1px solid ${CERULEA_THEMES.light.border}`,
          boxShadow: 'none',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundColor: CERULEA_THEMES.light.surfaceLowest,
          border: `1px solid ${CERULEA_THEMES.light.border}`,
          borderRadius: 12,
          boxShadow: 'none',
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          borderRadius: 8,
          boxShadow: 'none',
          '&:hover': { boxShadow: 'none' },
        },
        containedPrimary: {
          backgroundColor: '#004AAD',
          color: '#FFFFFF',
          '&:hover': { backgroundColor: '#00357F' },
        },
        outlined: {
          borderColor: CERULEA_THEMES.light.border,
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
          borderRadius: 9999,
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
        },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          backgroundColor: '#15334A',
          color: '#E8F2FF',
          border: `1px solid ${CERULEA_THEMES.light.border}`,
          boxShadow: '0 8px 24px rgba(0, 29, 50, 0.16)',
          borderRadius: 8,
          fontSize: '0.78rem',
          padding: '8px 12px',
        },
        arrow: { color: '#15334A' },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          backgroundColor: CERULEA_THEMES.light.surfaceLowest,
          border: `1px solid ${CERULEA_THEMES.light.border}`,
          borderRadius: 16,
          backgroundImage: 'none',
        },
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: {
          backgroundColor: CERULEA_THEMES.light.surfaceLowest,
          border: `1px solid ${CERULEA_THEMES.light.border}`,
          backgroundImage: 'none',
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          backgroundColor: CERULEA_THEMES.light.surfaceLowest,
          border: `1px solid ${CERULEA_THEMES.light.border}`,
          backgroundImage: 'none',
        },
      },
    },
  },
});

// --- Stitch Material 3 Dark Theme ---
let darkTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: {
      main: '#B0C6FF',
      dark: '#004AAD',
      light: '#0D2C43',
      contrastText: '#002D6E',
    },
    secondary: {
      main: '#EEC000',
      dark: '#ECBF00',
      light: '#FFDD77',
      contrastText: '#231A00',
    },
    success: {
      main: '#5EE139',
      dark: '#145D00',
      contrastText: '#093900',
    },
    error: {
      main: '#FFB4AB',
      dark: '#93000A',
      contrastText: '#690005',
    },
    divider: CERULEA_THEMES.dark.border,
    background: {
      default: CERULEA_THEMES.dark.surface,
      paper: CERULEA_THEMES.dark.surfaceLow,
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
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: CERULEA_THEMES.dark.surfaceLow,
          color: CERULEA_THEMES.dark.textPrimary,
          borderBottom: `1px solid ${CERULEA_THEMES.dark.border}`,
          boxShadow: 'none',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundColor: CERULEA_THEMES.dark.surfaceLow,
          border: `1px solid ${CERULEA_THEMES.dark.border}`,
          borderRadius: 12,
          boxShadow: 'none',
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          borderRadius: 8,
          boxShadow: 'none',
          '&:hover': { boxShadow: 'none' },
        },
        containedPrimary: {
          backgroundColor: '#B0C6FF',
          color: '#002D6E',
          '&:hover': { backgroundColor: '#CDE5FF' },
        },
        outlined: {
          borderColor: CERULEA_THEMES.dark.border,
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
          borderRadius: 9999,
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
        },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          backgroundColor: CERULEA_THEMES.dark.surfaceHigh,
          color: CERULEA_THEMES.dark.textPrimary,
          border: `1px solid ${CERULEA_THEMES.dark.border}`,
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.45)',
          borderRadius: 8,
          fontSize: '0.78rem',
          padding: '8px 12px',
        },
        arrow: { color: CERULEA_THEMES.dark.surfaceHigh },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          backgroundColor: CERULEA_THEMES.dark.surfaceLow,
          border: `1px solid ${CERULEA_THEMES.dark.border}`,
          borderRadius: 16,
          backgroundImage: 'none',
        },
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: {
          backgroundColor: CERULEA_THEMES.dark.surfaceLow,
          border: `1px solid ${CERULEA_THEMES.dark.border}`,
          backgroundImage: 'none',
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          backgroundColor: CERULEA_THEMES.dark.surfaceLow,
          border: `1px solid ${CERULEA_THEMES.dark.border}`,
          backgroundImage: 'none',
        },
      },
    },
  },
});

export const finalLightTheme = responsiveFontSizes(lightTheme);
export const finalDarkTheme = responsiveFontSizes(darkTheme);
