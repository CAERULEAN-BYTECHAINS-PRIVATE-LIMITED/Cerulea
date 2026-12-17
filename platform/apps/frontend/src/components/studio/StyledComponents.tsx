// FILE: apps/frontend/src/components/studio/StyledComponents.tsx
import { Paper } from '@mui/material';
import { styled } from '@mui/material/styles';

export const GlassPaper = styled(Paper)(({ theme }) => ({
  padding: theme.spacing(3),
  borderRadius: 12,
  backgroundColor: 'var(--c-surface-lowest)',
  border: '1px solid var(--c-outline-variant)',
  boxShadow: '0 1px 2px rgba(0, 29, 50, 0.04)',
  color: 'var(--c-on-surface)',
}));
