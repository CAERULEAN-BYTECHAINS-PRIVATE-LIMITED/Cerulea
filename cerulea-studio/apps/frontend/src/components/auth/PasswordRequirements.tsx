'use client';

import { Box, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import { PASSWORD_RULES, PASSWORD_SYMBOLS, PASSWORD_MAX_LENGTH } from '@/lib/passwordPolicy';

/**
 * Live checklist shown under a password box. Each rule turns green as it is
 * met; the full list of accepted symbols is always visible.
 */
export default function PasswordRequirements({ value, id }: { value: string; id?: string }) {
  const tooLong = value.length > PASSWORD_MAX_LENGTH;
  return (
    <Box
      id={id}
      aria-live="polite"
      sx={{
        mt: 0.5, px: 1.5, py: 1.25, borderRadius: 1.5,
        border: '1px solid', borderColor: 'divider', bgcolor: 'action.hover',
      }}
    >
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', display: 'block', mb: 0.75 }}>
        Your password needs
      </Typography>
      <Stack spacing={0.5} component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {PASSWORD_RULES.map((rule) => {
          const met = rule.test(value);
          return (
            <Stack key={rule.id} component="li" direction="row" spacing={0.75} alignItems="center">
              {met
                ? <CheckCircleIcon sx={{ fontSize: 16, color: 'success.main' }} />
                : <RadioButtonUncheckedIcon sx={{ fontSize: 16, color: 'text.disabled' }} />}
              <Typography variant="caption" sx={{ color: met ? 'success.main' : 'text.secondary', fontWeight: met ? 600 : 400 }}>
                {rule.label}
                <Box component="span" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
                  {met ? ' (done)' : ' (not yet)'}
                </Box>
              </Typography>
            </Stack>
          );
        })}
        {tooLong && (
          <Stack component="li" direction="row" spacing={0.75} alignItems="center">
            <ErrorOutlineIcon sx={{ fontSize: 16, color: 'error.main' }} />
            <Typography variant="caption" sx={{ color: 'error.main', fontWeight: 600 }}>
              No more than {PASSWORD_MAX_LENGTH} characters
            </Typography>
          </Stack>
        )}
      </Stack>
      <Typography variant="caption" sx={{ display: 'block', mt: 1, mb: 0.5, color: 'text.secondary' }}>
        Accepted symbols
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }} aria-label={`Accepted symbols: ${PASSWORD_SYMBOLS.split('').join(' ')}`}>
        {PASSWORD_SYMBOLS.split('').map((c) => (
          <Box
            key={c}
            component="span"
            sx={{
              minWidth: 22, height: 22, px: 0.5, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 12, fontWeight: 600,
              borderRadius: 1, border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', color: 'text.primary',
            }}
          >
            {c}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
