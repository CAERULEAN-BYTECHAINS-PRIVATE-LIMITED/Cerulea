'use client';

import React, { useMemo } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Divider,
  IconButton,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import MemoryIcon from '@mui/icons-material/Memory';
import { useStudio } from '@/context/StudioContext';

interface SmartContractsScreenProps {
  onClose?: () => void;
  onGoToBlueprint?: () => void;
  fullPage?: boolean;
}

const SUBSTRATES = [
  {
    id: 'native',
    title: 'Native Blueprint Interpreter',
    badge: 'Default',
    description:
      'The Cerulea Blockchain interprets the twelve-section Blueprint directly through the schema, state, and logic runtime modules. Edits round-trip without a compile cycle.',
  },
  {
    id: 'wasm',
    title: 'WebAssembly',
    badge: 'Unbounded Computation',
    description:
      'Portable binary instruction format used when a module requires unbounded custom computation, still bounded by the Access Manifest at execution.',
  },
  {
    id: 'evm',
    title: 'Ethereum Virtual Machine',
    badge: 'Ecosystem Interoperation',
    description:
      'Bytecode execution environment used when a deployment requires compatibility with external EVM tooling and contracts, enforced by the same Access Manifest.',
  },
] as const;

/**
 * STU-034: Execution substrate screen showing the three substrates, the choice
 * held by the project and its reason, and the WebAssembly and EVM artefacts.
 */
export default function SmartContractsScreen({ onClose, onGoToBlueprint }: SmartContractsScreenProps) {
  const studio = useStudio();
  const selectedSubstrate: string = (studio as any).substrate || 'native';
  const substrateReason: string =
    (studio as any).substrateReason ||
    'Native interpretation of the Blueprint is the default so edits round-trip directly and deployment completes in seconds.';

  const artefacts = useMemo(() => {
    const raw = (studio as any).substrateArtefacts;
    if (Array.isArray(raw)) return raw as Array<{ id: string; name: string; kind: 'wasm' | 'evm'; hash?: string }>;
    return [];
  }, [studio]);

  const wasmArtefacts = artefacts.filter((a) => a.kind === 'wasm');
  const evmArtefacts = artefacts.filter((a) => a.kind === 'evm');

  return (
    <Box sx={{ py: 4, minHeight: '100%' }}>
      <Container maxWidth="lg">
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={3}>
          <Stack spacing={0.5}>
            <Stack direction="row" spacing={1} alignItems="center">
              <MemoryIcon color="primary" />
              <Typography variant="h5" fontWeight={800}>
                Execution Substrate
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              The Blueprint stays the single source of truth across all three execution substrates.
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1.5} alignItems="center">
            {onGoToBlueprint && (
              <Button variant="outlined" size="small" onClick={onGoToBlueprint}>
                Open Blueprint
              </Button>
            )}
            {onClose && (
              <IconButton onClick={onClose} aria-label="Close execution substrate screen">
                <CloseIcon />
              </IconButton>
            )}
          </Stack>
        </Stack>

        {/* Active project substrate choice and reason */}
        <Paper variant="outlined" sx={{ p: 3, mb: 4, borderRadius: 3 }}>
          <Typography variant="overline" fontWeight={800} color="primary">
            PROJECT SUBSTRATE CHOICE
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} mt={0.5}>
            <Chip
              icon={<CheckCircleIcon />}
              label={SUBSTRATES.find((s) => s.id === selectedSubstrate)?.title || 'Native Blueprint Interpreter'}
              color="primary"
              sx={{ fontWeight: 700 }}
            />
            <Typography variant="body2" color="text.secondary">
              {substrateReason}
            </Typography>
          </Stack>
        </Paper>

        {/* Three substrates */}
        <Typography variant="subtitle1" fontWeight={800} mb={2}>
          Available Substrates
        </Typography>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
            gap: 2.5,
            mb: 4,
          }}
        >
          {SUBSTRATES.map((sub) => {
            const active = sub.id === selectedSubstrate;
            return (
              <Card
                key={sub.id}
                variant="outlined"
                sx={{
                  borderRadius: 3,
                  borderColor: active ? 'primary.main' : 'divider',
                }}
              >
                <CardContent sx={{ p: 3 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                    <Chip label={sub.badge} size="small" color={active ? 'primary' : 'default'} variant="outlined" />
                    {active && <CheckCircleIcon color="primary" fontSize="small" />}
                  </Stack>
                  <Typography variant="h6" fontWeight={800} gutterBottom>
                    {sub.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {sub.description}
                  </Typography>
                </CardContent>
              </Card>
            );
          })}
        </Box>

        <Divider sx={{ my: 3 }} />

        {/* WebAssembly and EVM artefacts */}
        <Typography variant="subtitle1" fontWeight={800} mb={2}>
          Project Execution Artefacts
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2.5 }}>
          <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
            <Typography variant="subtitle2" fontWeight={800} gutterBottom>
              WebAssembly Artefacts ({wasmArtefacts.length})
            </Typography>
            {wasmArtefacts.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No WebAssembly artefacts are attached to this project. The Native Blueprint Interpreter handles all modules.
              </Typography>
            ) : (
              <Stack spacing={1}>
                {wasmArtefacts.map((a) => (
                  <Stack key={a.id} direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="body2" fontWeight={600}>{a.name}</Typography>
                    {a.hash && <Chip label={a.hash.slice(0, 12)} size="small" sx={{ fontFamily: 'monospace' }} />}
                  </Stack>
                ))}
              </Stack>
            )}
          </Paper>

          <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
            <Typography variant="subtitle2" fontWeight={800} gutterBottom>
              Ethereum Virtual Machine Artefacts ({evmArtefacts.length})
            </Typography>
            {evmArtefacts.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No Ethereum Virtual Machine artefacts are attached to this project.
              </Typography>
            ) : (
              <Stack spacing={1}>
                {evmArtefacts.map((a) => (
                  <Stack key={a.id} direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="body2" fontWeight={600}>{a.name}</Typography>
                    {a.hash && <Chip label={a.hash.slice(0, 12)} size="small" sx={{ fontFamily: 'monospace' }} />}
                  </Stack>
                ))}
              </Stack>
            )}
          </Paper>
        </Box>
      </Container>
    </Box>
  );
}
