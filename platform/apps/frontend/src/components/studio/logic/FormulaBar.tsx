'use client';

import React, { useMemo } from 'react';
import { Autocomplete, Box, Chip, Stack, TextField, Typography } from '@mui/material';
import { useStudio } from '@/context/StudioContext';
import {
  buildFormulaSuggestions,
  checkAndEvaluateFormula,
  type FormulaCollectionDef,
  type FormulaType,
  type FormulaTypeDef,
} from '@/lib/blueprint-formula';

export function validateFormula(
  expr: string,
  collections: FormulaCollectionDef[] = [],
  expectedType?: FormulaType
): { valid: boolean; error?: string; inferredType?: FormulaType } {
  const res = checkAndEvaluateFormula(expr, { collections, expectedType });
  return {
    valid: res.valid,
    error: res.error,
    inferredType: res.inferredType,
  };
}

/**
 * STU-071 / BLP-019: Typed formula bar with AST type-checking against Blueprint
 * collections/fields, live evaluation, autocomplete, and inline fault reporting.
 */
export default function FormulaBar({
  label = 'Formula',
  value,
  onChange,
  suggestions,
  collections,
  expectedType,
}: {
  label?: string;
  value: string;
  onChange: (next: string) => void;
  suggestions?: string[];
  collections?: FormulaCollectionDef[];
  expectedType?: FormulaType;
}) {
  const { step2Data } = useStudio();

  const schemaCollections = useMemo<FormulaCollectionDef[]>(() => {
    if (collections && collections.length > 0) return collections;
    const rawEntities = Array.isArray(step2Data?.entities)
      ? step2Data.entities
      : Object.values(step2Data?.moduleEntities ?? {}).flat();
    return rawEntities
      .filter((e): e is { name: string; fields?: Array<{ name?: string; type?: string; kind?: string }> } =>
        Boolean(e && typeof e.name === 'string')
      )
      .map((e) => ({
        name: e.name,
        fields: Array.isArray(e.fields)
          ? e.fields
              .filter((f): f is { name: string; type?: string; kind?: string } => Boolean(f?.name))
              .map((f) => ({ name: f.name, type: String(f.type ?? f.kind ?? 'unknown') }))
          : [],
      }));
  }, [collections, step2Data]);

  const schemaTypes = useMemo<FormulaTypeDef[]>(() => {
    const rawTypes = (step2Data as { types?: Array<{ name?: string; kind?: string; fields?: Array<{ name?: string; type?: string; kind?: string }> }> } | undefined)?.types;
    if (!Array.isArray(rawTypes)) return [];
    return rawTypes
      .filter((t): t is { name: string; kind?: string; fields?: Array<{ name?: string; type?: string; kind?: string }> } => Boolean(t?.name))
      .map((t) => ({
        name: t.name,
        kind: t.kind,
        fields: Array.isArray(t.fields)
          ? t.fields
              .filter((f): f is { name: string; type?: string; kind?: string } => Boolean(f?.name))
              .map((f) => ({ name: f.name, type: String(f.type ?? f.kind ?? 'unknown') }))
          : [],
      }));
  }, [step2Data]);

  const computedSuggestions = useMemo(
    () => suggestions ?? buildFormulaSuggestions({ collections: schemaCollections, types: schemaTypes, expectedType }),
    [suggestions, schemaCollections, schemaTypes, expectedType]
  );

  const result = useMemo(
    () => checkAndEvaluateFormula(value, { collections: schemaCollections, types: schemaTypes, expectedType }),
    [value, schemaCollections, schemaTypes, expectedType]
  );

  const primaryFault = result.faults[0];
  const trimmed = value.trim();

  return (
    <Box>
      <Autocomplete
        freeSolo
        options={computedSuggestions}
        inputValue={value}
        onInputChange={(_, val) => onChange(val)}
        renderInput={(params) => (
          <TextField
            {...params}
            size="small"
            label={label}
            error={!result.valid}
            helperText={
              result.valid
                ? trimmed
                  ? 'Typed declarative formula checked live.'
                  : 'Enter a declarative Blueprint formula.'
                : primaryFault?.fix ?? result.error
            }
            InputProps={{
              ...params.InputProps,
              style: { fontFamily: 'monospace', fontSize: '0.82rem' },
            }}
          />
        )}
      />

      {!result.valid && primaryFault && (
        <Box sx={{ mt: 0.75, p: 0.75, borderRadius: 1, bgcolor: 'error.lighter', border: '1px solid', borderColor: 'error.light' }}>
          <Typography variant="caption" color="error" display="block" fontWeight={700}>
            {primaryFault.message}
          </Typography>
          <Typography
            variant="caption"
            component="pre"
            sx={{ m: 0, mt: 0.25, fontFamily: 'monospace', fontSize: '0.72rem', whiteSpace: 'pre-wrap', color: 'text.secondary' }}
          >
            {trimmed.slice(0, primaryFault.start)}
            <Box component="span" sx={{ textDecoration: 'underline wavy', color: 'error.main', fontWeight: 700 }}>
              {trimmed.slice(primaryFault.start, Math.max(primaryFault.end, primaryFault.start + 1)) || ' '}
            </Box>
            {trimmed.slice(Math.max(primaryFault.end, primaryFault.start + 1))}
          </Typography>
        </Box>
      )}

      {result.valid && trimmed.length > 0 && (
        <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.75, flexWrap: 'wrap', gap: 0.5 }}>
          {result.inferredType && (
            <Chip size="small" label={`type: ${result.inferredType}`} variant="outlined" sx={{ height: 20, fontSize: '0.68rem' }} />
          )}
          {result.evaluated && (
            <Chip
              size="small"
              color={result.evaluated.ok ? 'success' : 'warning'}
              label={
                result.evaluated.ok
                  ? `eval: ${JSON.stringify(result.evaluated.value)}`
                  : `eval error: ${result.evaluated.error}`
              }
              sx={{ height: 20, fontSize: '0.68rem', fontFamily: 'monospace' }}
            />
          )}
        </Stack>
      )}
    </Box>
  );
}
