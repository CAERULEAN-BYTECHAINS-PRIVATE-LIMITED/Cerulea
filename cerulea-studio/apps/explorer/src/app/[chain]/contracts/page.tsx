'use client';

import {
  Box, Typography, Paper, TextField, Button,
  InputAdornment, Divider, Table, TableHead, TableRow,
  TableCell, TableBody, Chip, Skeleton, TablePagination,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { alpha, useTheme } from '@mui/material/styles';
import HashChip from '@/components/HashChip';
import ErrorState from '@/components/ErrorState';
import { useChainContext } from '@/context/ChainContext';
import { fetchContractList } from '@/lib/api/contracts';
import type { ContractInfo } from '@cerulea/types';

export default function ContractsPage() {
  const { chain } = useChainContext();
  const router = useRouter();
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [contracts, setContracts] = useState<ContractInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchContractList(chain, { page: page + 1, limit: 25 });
      setContracts(result.items);
      setTotal(result.total);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load contracts');
    } finally {
      setLoading(false);
    }
  }, [chain, page]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSearch = () => {
    const trimmed = query.trim();
    if (trimmed) router.push(`/${chain}/contracts/${trimmed}`);
  };

  return (
    <Box sx={{ maxWidth: 1400, mx: 'auto', px: { xs: 2, sm: 3, md: 4 }, py: 4 }}>
      <Typography variant="h5" fontWeight={700} sx={{ mb: 1 }}>Contracts</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Browse deployed and verified contracts on {chain}, or look up any contract by address.
      </Typography>

      <Paper variant="outlined" sx={{ borderRadius: 3, p: 3, mb: 3 }}>
        <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>
          Contract Lookup
        </Typography>
        <Box sx={{ display: 'flex', gap: 1.5 }}>
          <TextField
            fullWidth
            size="small"
            placeholder="Enter contract address (0x… or SS58)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                </InputAdornment>
              ),
              sx: { borderRadius: 999, fontFamily: 'monospace', fontSize: '0.85rem' },
            }}
          />
          <Button
            variant="contained"
            onClick={handleSearch}
            disabled={!query.trim()}
            sx={{ borderRadius: 999, fontWeight: 700, px: 3, textTransform: 'none', whiteSpace: 'nowrap' }}
          >
            Look Up
          </Button>
        </Box>

        <Box sx={{ mt: 3 }}>
          <Divider sx={{ mb: 2 }} />
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <Box
              component={Link}
              href={`/${chain}/contracts/verify`}
              sx={{
                display: 'inline-flex', alignItems: 'center', gap: 0.75,
                px: 2, py: 0.75, borderRadius: 999,
                border: `1px solid ${theme.palette.divider}`,
                textDecoration: 'none', color: 'primary.main',
                fontSize: '0.82rem', fontWeight: 600,
                '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.06) },
              }}
            >
              Verify a Contract →
            </Box>
          </Box>
        </Box>
      </Paper>

      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <>
            <Box sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Address</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Name</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Compiler</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Deploy Block</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading
                    ? Array.from({ length: 5 }).map((_, i) => (
                        <TableRow key={i}>
                          {Array.from({ length: 5 }).map((__, j) => (
                            <TableCell key={j}><Skeleton /></TableCell>
                          ))}
                        </TableRow>
                      ))
                    : contracts.length === 0
                      ? (
                          <TableRow>
                            <TableCell colSpan={5} align="center" sx={{ py: 5 }}>
                              <Typography variant="body2" color="text.secondary">
                                No verified or indexed contracts yet on {chain}. Use &ldquo;Verify a Contract&rdquo; to register one.
                              </Typography>
                            </TableCell>
                          </TableRow>
                        )
                      : contracts.map((c) => (
                          <TableRow
                            key={c.address}
                            hover
                            sx={{ '&:hover': { bgcolor: alpha(theme.palette.action.hover, 0.5) } }}
                          >
                            <TableCell>
                              <Typography
                                component={Link}
                                href={`/${chain}/contracts/${c.address}`}
                                variant="caption"
                                sx={{ color: 'primary.main', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
                              >
                                <HashChip value={c.address} compact head={10} tail={8} />
                              </Typography>
                            </TableCell>
                            <TableCell><Typography variant="body2">{c.contractName ?? 'Unnamed'}</Typography></TableCell>
                            <TableCell><Typography variant="body2" color="text.secondary">{c.compilerVersion ?? 'n/a'}</Typography></TableCell>
                            <TableCell><Typography variant="body2">{c.deployBlock ?? 'n/a'}</Typography></TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                label={c.isVerified ? 'Verified' : 'Unverified'}
                                color={c.isVerified ? 'success' : 'default'}
                                variant="outlined"
                                sx={{ fontSize: '0.7rem', height: 22 }}
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                </TableBody>
              </Table>
            </Box>
            <TablePagination
              component="div"
              count={total}
              page={page}
              onPageChange={(_, p) => setPage(p)}
              rowsPerPage={25}
              rowsPerPageOptions={[25]}
            />
          </>
        )}
      </Paper>
    </Box>
  );
}
