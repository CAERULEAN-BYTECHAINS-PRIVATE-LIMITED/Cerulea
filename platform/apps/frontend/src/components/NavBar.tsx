'use client';

import {
  AppBar, Toolbar, Typography, Button, IconButton, Avatar, Box,
  Menu, MenuItem, Divider, ListItemIcon, Chip, Tooltip,
} from '@mui/material';
import { useTheme, alpha } from '@mui/material/styles';
import { useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import Brightness4Icon from '@mui/icons-material/Brightness4';
import Brightness7Icon from '@mui/icons-material/Brightness7';
import DashboardIcon from '@mui/icons-material/Dashboard';
import PersonIcon from '@mui/icons-material/Person';
import LoginIcon from '@mui/icons-material/Login';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import LogoutIcon from '@mui/icons-material/Logout';
import { useThemeToggle } from '@/app/providers';

export default function NavBar() {
  const theme = useTheme();
  const { toggleTheme } = useThemeToggle();
  const { data: session, status } = useSession();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  const user = session?.user as any;
  const initials = user?.name
    ? user.name.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2)
    : user?.email?.[0]?.toUpperCase() ?? '?';

  const navigateToDashboard = (e?: React.MouseEvent) => {
    setAnchorEl(null);
    if (typeof window !== 'undefined') {
      const { hostname, protocol, port } = window.location;
      if (hostname.startsWith('studio.') || hostname.startsWith('control.')) {
        e?.preventDefault();
        const mainHost = hostname.replace(/^(studio|control)\./, '');
        const portPart = port ? `:${port}` : '';
        window.location.href = `${protocol}//${mainHost}${portPart}/dashboard`;
        return;
      }
    }
  };

  return (
    <AppBar
      position="sticky"
      elevation={0}
      sx={{
        height: 64,
        justifyContent: 'center',
        backgroundColor: 'var(--c-surface-lowest)',
        borderBottom: '1px solid var(--c-outline-variant)',
        color: 'var(--c-on-surface)',
      }}
    >
      <Toolbar sx={{ gap: 1.5, minHeight: '64px !important', px: { xs: 2, md: 3 } }}>
        {/* Brand Mark + Logo (Stitch 64px Masthead) */}
        <Box
          component={Link}
          href="/"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.25,
            textDecoration: 'none',
            color: 'inherit',
            flexGrow: 1,
            minWidth: 0,
          }}
        >
          <Box
            sx={{
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 36,
              height: 36,
              borderRadius: '8px',
              bgcolor: '#004AAD',
              color: '#FFFFFF',
              fontFamily: '"Red Hat Text", sans-serif',
              fontWeight: 700,
              fontSize: '1rem',
              flexShrink: 0,
            }}
          >
            C
            {theme.palette.mode === 'dark' && (
              <Box
                sx={{
                  position: 'absolute',
                  bottom: -3,
                  right: -3,
                  width: 12,
                  height: 12,
                  borderRadius: '9999px',
                  bgcolor: 'var(--c-surface-high)',
                  border: '1px solid var(--c-outline-variant)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Box sx={{ width: 6, height: 6, borderRadius: '9999px', bgcolor: '#EEC000' }} />
              </Box>
            )}
          </Box>
          <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <Typography
              variant="subtitle1"
              noWrap
              sx={{
                fontFamily: '"Red Hat Text", sans-serif',
                fontWeight: 700,
                fontSize: '1rem',
                lineHeight: 1.2,
                color: 'var(--c-on-surface)',
              }}
            >
              Cerulea Studio
            </Typography>
            <Typography
              variant="caption"
              noWrap
              sx={{
                display: { xs: 'none', sm: 'block' },
                fontSize: '0.6875rem',
                fontWeight: 600,
                color: 'var(--c-on-surface-variant)',
                lineHeight: 1.2,
              }}
            >
              AI Layer 1 Platform
            </Typography>
          </Box>
        </Box>

        {/* Theme toggle (Stitch pill button) */}
        <Tooltip title={theme.palette.mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
          <Button
            onClick={toggleTheme}
            size="small"
            variant="outlined"
            startIcon={theme.palette.mode === 'dark' ? <Brightness7Icon sx={{ fontSize: 16 }} /> : <Brightness4Icon sx={{ fontSize: 16 }} />}
            sx={{
              borderRadius: '8px',
              borderColor: 'var(--c-outline-variant)',
              bgcolor: 'var(--c-surface-low)',
              color: 'var(--c-on-surface)',
              fontSize: '0.75rem',
              px: 1.5,
              py: 0.65,
              '&:hover': { bgcolor: 'var(--c-surface-container)', borderColor: 'var(--c-outline)' },
            }}
          >
            <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
              {theme.palette.mode === 'dark' ? 'Light Mode' : 'Dark Mode'}
            </Box>
          </Button>
        </Tooltip>

        {/* Auth state */}
        {status === 'loading' ? null : session ? (
          <>
            <Button
              component={Link}
              href="/dashboard"
              onClick={navigateToDashboard}
              size="small"
              variant="outlined"
              startIcon={<DashboardIcon sx={{ fontSize: 16 }} />}
              sx={{
                borderRadius: '8px',
                borderColor: 'var(--c-outline-variant)',
                bgcolor: 'var(--c-surface-lowest)',
                color: 'var(--c-on-surface)',
                fontSize: '0.75rem',
                px: 1.5,
                py: 0.65,
                '&:hover': { bgcolor: 'var(--c-surface-container)', borderColor: 'var(--c-outline)' },
              }}
            >
              Dashboard
            </Button>

            <Tooltip title={user?.name || user?.email || 'Profile'}>
              <IconButton
                size="small"
                onClick={(e) => setAnchorEl(e.currentTarget)}
                sx={{ ml: 0.5 }}
              >
                <Avatar
                  sx={{
                    width: 32,
                    height: 32,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    bgcolor: theme.palette.primary.main,
                    color: theme.palette.primary.contrastText,
                  }}
                >
                  {initials}
                </Avatar>
              </IconButton>
            </Tooltip>

            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={() => setAnchorEl(null)}
              transformOrigin={{ horizontal: 'right', vertical: 'top' }}
              anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
              PaperProps={{
                elevation: 3,
                sx: { minWidth: 220, borderRadius: 2, mt: 0.5 },
              }}
            >
              <Box sx={{ px: 2, py: 1.5 }}>
                <Typography variant="subtitle2" fontWeight={700} noWrap>
                  {user?.name || 'User'}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap>
                  {user?.email}
                </Typography>
                {user?.plan && (
                  <Chip
                    label={user.plan.toUpperCase()}
                    size="small"
                    color={user.plan === 'pro' || user.plan === 'enterprise' ? 'primary' : 'default'}
                    sx={{ mt: 0.5, height: 18, fontSize: '0.6rem' }}
                  />
                )}
              </Box>
              <Divider />
              <MenuItem
                component={Link}
                href="/settings/profile"
                onClick={() => setAnchorEl(null)}
                dense
              >
                <ListItemIcon><PersonIcon fontSize="small" /></ListItemIcon>
                My Profile
              </MenuItem>
              <MenuItem
                component={Link}
                href="/dashboard"
                onClick={navigateToDashboard}
                dense
              >
                <ListItemIcon><DashboardIcon fontSize="small" /></ListItemIcon>
                Dashboard
              </MenuItem>
              <Divider />
              <MenuItem
                onClick={() => {
                  setAnchorEl(null);
                  // Use the force-signout route which expires the httpOnly session
                  // cookie directly via Set-Cookie response headers — the only
                  // reliable way to clear httpOnly cookies from the browser.
                  const returnTo = encodeURIComponent(window.location.origin + '/');
                  window.location.href = `/api/auth/force-signout?next=${returnTo}`;
                }}
                dense
              >
                <ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>
                Sign Out
              </MenuItem>
            </Menu>
          </>
        ) : (
          <>
            <Button
              component={Link}
              href="/auth/login"
              size="small"
              startIcon={<LoginIcon />}
              color="inherit"
              sx={{ ml: 0.5 }}
            >
              Sign In
            </Button>
            <Button
              component={Link}
              href="/auth/register"
              size="small"
              startIcon={<PersonAddIcon />}
              variant="contained"
              color="primary"
              sx={{ ml: 0.5 }}
            >
              Sign Up
            </Button>
          </>
        )}
      </Toolbar>
    </AppBar>
  );
}
