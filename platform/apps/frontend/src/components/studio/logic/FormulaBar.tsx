'use client';

import React, { useMemo } from 'react';
import { Autocomplete, Box, TextField, Typography } from '@mui/material';

const FORMULA_SUGGESTIONS = [
  'record.status == "approved"',
  'actor.role == "auditor"',
  'amount > 0 && amount <= limit',
  'fold(items, 0, (acc, item) => acc + item.value)',
  'now() <= deadline',
  'hasConsent(subject, purpose)',
  'len(entries) > 0',
];

export function validateFormula(expr: string): { valid: boolean; error?: string } {
  const trimmed = expr.trim();
  if (!trimmed) return { valid: true };
  let depth = 0;
  for (const ch of trimmed) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth < 0) return { valid: false, error: 'Unexpected closing parenthesis ")".' };
  }
  if (depth !== 0) return { valid: false, error: 'Unclosed parenthesis "(".' };
  if (/\b(eval|Function|window|process|require|import)\b/.test(trimmed)) {
    return { valid: false, error: 'Imperative runtime keywords are not allowed in Blueprint formulas.' };
  }
  return { valid: true };
}

/**
 * STU-071: Typed formula bar with live checking and completion.
 */
export default function FormulaBar({
  label = 'Formula',
  value,
  onChange,
  suggestions = FORMULA_SUGGESTIONS,
}: {
  label?: string;
  value: string;
  onChange: (next: string) => void;
  suggestions?: string[];
}) {
  const check = useMemo(() => validateFormula(value), [value]);

  return (
    <Box>
      <Autocomplete
        freeSolo
        options={suggestions}
        inputValue={value}
        onInputChange={(_, val) => onChange(val)}
        renderInput={(params) => (
          <TextField
            {...params}
            size="small"
            label={label}
            error={!check.valid}
            helperText={
              check.valid
                ? 'Typed declarative formula checked live.'
                : check.error
            }
            InputProps={{
              ...params.InputProps,
              style: { fontFamily: 'monospace', fontSize: '0.82rem' },
            }}
          />
        )}
      />
      {!check.valid && (
        <Typography variant="caption" color="error">
          {check.error}
        </Typography>
      )}
    </Box>
  );
}
