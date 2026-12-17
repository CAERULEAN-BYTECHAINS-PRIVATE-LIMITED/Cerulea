'use client';

import { useEffect, useState } from 'react';
import { useTheme } from '@mui/material';

export default function Background() {
  const theme = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        zIndex: -1,
        backgroundColor: theme.palette.background.default,
        transition: 'background-color 150ms ease-out',
      }}
    />
  );
}
