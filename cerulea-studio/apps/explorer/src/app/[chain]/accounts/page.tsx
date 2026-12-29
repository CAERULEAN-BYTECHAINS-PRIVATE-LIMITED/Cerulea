'use client';

import {
  Box, Typography, Paper, TextField, Button, InputAdornment,
  Table, TableHead, TableRow, TableCell, TableBody, Skeleton,
  Chip, TablePagination,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { alpha, useTheme } from '@mui/material/styles';
import HashChip from '@/components/HashChip';
import ErrorState from '@/components/ErrorState';
import { useChainContext } from '@/context/ChainContext';
import { fetchAccountList } from '@/lib/api/accounts';
import { formatNumber, formatToken } from '@/lib/format';
import type { AccountInfo } from '@cerulea/types';

export default function AccountsPage() {
  const { chain } = useChainContext();
  const router = useRouter();
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAccountList(chain, { page: page + 1, limit: 25 });
      setAccounts(result.items);
      setTotal(result.total);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load accounts');
    } finally {
      setLoading(false);
    }
  }, [chain, page]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSearch = () => {
    const trimmed = query.trim();
    if (trimmed) router.push(`/${chain}/accounts/${trimmed}`);
  };

  return (
    <Box sx={{ maxWidth: 1400, mx: 'auto', px: { xs: 2, sm: 3, md: 4 }, py: 4 }}>
      <Typography variant="h5" fontWeight={700} sx={{ mb: 1 }}>Accounts</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Browse indexed accounts on {chain} or look up any address directly.
      </Typography>

      <Paper variant="outlined" sx={{ borderRadius: 3, p: 2.5, mb: 3 }}>
        <Box sx={{ display: 'flex', gap: 1.5 }}>
          <TextField
            fullWidth
            size="small"
            placeholder="Enter account address (SS58 or 0x…)"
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
                    <TableCell sx={{ fontWeight: 700 }}>#</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Address</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Free Balance</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Reserved</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Total</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Nonce</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Type</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading
                    ? Array.from({ length: 6 }).map((_, i) => (
                        <TableRow key={i}>
                          {Array.from({ length: 7 }).map((__, j) => (
                            <TableCell key={j}><Skeleton /></TableCell>
                          ))}
                        </TableRow>
                      ))
                    : accounts.length === 0
                      ? (
                          <TableRow>
                            <TableCell colSpan={7} align="center" sx={{ py: 5 }}>
                              <Typography variant="body2" color="text.secondary">
                                No indexed accounts yet on {chain}. Use the lookup bar above to inspect any address.
                              </Typography>
                            </TableCell>
                          </TableRow>
                        )
                      : accounts.map((a, idx) => (
                          <TableRow
                            key={a.address}
                            hover
                            sx={{ '&:hover': { bgcolor: alpha(theme.palette.action.hover, 0.5) } }}
                          >
                            <TableCell>
                              <Typography variant="body2" color="text.secondary">{page * 25 + idx + 1}</Typography>
                            </TableCell>
                            <TableCell>
                              <Typography
                                component={Link}
                                href={`/${chain}/accounts/${a.address}`}
                                variant="caption"
                                sx={{ color: 'primary.main', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
                              >
                                <HashChip value={a.address} compact head={10} tail={8} />
                              </Typography>
                            </TableCell>
                            <TableCell><Typography variant="body2">{formatToken(a.balance.free)}</Typography></TableCell>
                            <TableCell><Typography variant="body2">{formatToken(a.balance.reserved)}</Typography></TableCell>
                            <TableCell><Typography variant="body2" fontWeight={600}>{formatToken(a.balance.total)}</Typography></TableCell>
                            <TableCell><Typography variant="body2">{formatNumber(a.nonce)}</Typography></TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                label={a.isContract ? 'Contract' : 'Account'}
                                color={a.isContract ? 'secondary' : 'default'}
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
