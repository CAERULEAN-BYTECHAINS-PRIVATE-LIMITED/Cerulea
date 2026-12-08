'use client';

import React, { useEffect, useState } from 'react';
import {
  Avatar, Box, Chip, List, ListItem, ListItemButton, ListItemIcon, ListItemText,
  Typography, IconButton, Tooltip, Paper, FormControl, Select, MenuItem, InputLabel, Stack,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { DashboardProjectProvider, useDashboardProject } from '@/context/DashboardProjectContext';

// Icons
import DashboardIcon from '@mui/icons-material/Dashboard';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import NetworkCheckIcon from '@mui/icons-material/NetworkCheck';
import DnsIcon from '@mui/icons-material/Dns';
import KeyIcon from '@mui/icons-material/Key';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import HexagonOutlinedIcon from '@mui/icons-material/HexagonOutlined';
import DescriptionIcon from '@mui/icons-material/Description';
import SaveIcon from '@mui/icons-material/Save';
import HubIcon from '@mui/icons-material/Hub';
import SettingsIcon from '@mui/icons-material/Settings';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CeruleaLogoIcon from '@mui/icons-material/Hexagon';

const DRAWER_WIDTH = 248;
const DRAWER_COLLAPSED = 68;

interface NavItem {
  label: string;
  href: string;
  accent: string;
  icon: React.ReactNode;
}

const NAV_GROUPS: Array<{ group: string; items: NavItem[] }> = [
  {
    group: 'PLATFORM',
    items: [
      { label: 'Overview', href: '/dashboard', accent: '#3b82f6', icon: <DashboardIcon fontSize="small" /> },
      { label: 'Projects', href: '/dashboard/projects', accent: '#6366f1', icon: <FolderOpenIcon fontSize="small" /> },
    ],
  },
  {
    group: 'INFRASTRUCTURE',
    items: [
      { label: 'Networks', href: '/dashboard/networks', accent: '#10b981', icon: <NetworkCheckIcon fontSize="small" /> },
      { label: 'Nodes', href: '/dashboard/nodes', accent: '#06b6d4', icon: <DnsIcon fontSize="small" /> },
    ],
  },
  {
    group: 'DEVELOP',
    items: [
      { label: 'Keys & Access', href: '/dashboard/keys', accent: '#f59e0b', icon: <KeyIcon fontSize="small" /> },
      { label: 'Governance', href: '/dashboard/governance', accent: '#8b5cf6', icon: <AccountBalanceIcon fontSize="small" /> },
      { label: 'Smart Contracts', href: '/dashboard/contracts', accent: '#ec4899', icon: <HexagonOutlinedIcon fontSize="small" /> },
    ],
  },
  {
    group: 'MANAGE',
    items: [
      { label: 'Audit Logs', href: '/dashboard/audit', accent: '#14b8a6', icon: <DescriptionIcon fontSize="small" /> },
      { label: 'State Snapshots', href: '/dashboard/state', accent: '#64748b', icon: <SaveIcon fontSize="small" /> },
      { label: 'Integrations', href: '/dashboard/integrations', accent: '#0ea5e9', icon: <HubIcon fontSize="small" /> },
      { label: 'Billing', href: '/dashboard/billing', accent: '#22c55e', icon: <ReceiptLongIcon fontSize="small" /> },
    ],
  },
  {
    group: 'ACCOUNT',
    items: [
      { label: 'Settings', href: '/dashboard/settings', accent: '#94a3b8', icon: <SettingsIcon fontSize="small" /> },
    ],
  },
];

function ProjectSwitcher() {
  const { projects, selectedProjectId, setSelectedProjectId } = useDashboardProject();
  return (
    <Box sx={{ px: 2, pb: 1.5 }}>
      <FormControl fullWidth size="small">
        <InputLabel id="dashboard-project-label">Project Scope</InputLabel>
        <Select
          labelId="dashboard-project-label"
          label="Project Scope"
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(String(e.target.value))}
          sx={{ fontSize: '0.78rem', fontWeight: 700, borderRadius: 2 }}
        >
          <MenuItem value="all">All Projects ({projects.length})</MenuItem>
          {projects.map((p) => (
            <MenuItem key={p.id} value={p.id}>
              {p.name} ({p.status === 'active' ? 'Live' : 'Draft'})
            </MenuItem>
          ))}
        </Select>
      </FormControl>
    </Box>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <DashboardProjectProvider>
      <DashboardLayoutInner>{children}</DashboardLayoutInner>
    </DashboardProjectProvider>
  );
}

function DashboardLayoutInner({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const pathname = usePathname();
  const { data: session } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [planName, setPlanName] = useState<string>('Free');
  const { selectedRpcUrl } = useDashboardProject();

  useEffect(() => {
    fetch('/api/entitlements', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.tier) setPlanName(String(d.tier));
        else if (d?.plan) setPlanName(String(d.plan));
      })
      .catch(() => {});
  }, []);

  const fullName = session?.user?.name || 'Builder';
  const firstName = fullName.split(' ')[0] || 'Builder';
  const initials = fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || 'B';

  const drawerWidth = collapsed ? DRAWER_COLLAPSED : DRAWER_WIDTH;

  return (
    <Box sx={{ display: 'flex', minHeight: 'calc(100vh - 64px)', bgcolor: 'background.default', position: 'relative' }}>
      {/* Production Glass Sidebar (248px -> 68px) */}
      <Box
        component="nav"
        sx={{
          width: drawerWidth,
          flexShrink: 0,
          transition: 'width 0.2s ease',
          position: 'fixed',
          top: 64,
          left: 0,
          height: 'calc(100vh - 64px)',
          zIndex: 1200,
          bgcolor: theme.palette.mode === 'dark' ? 'rgba(10,12,18,0.88)' : 'rgba(255,255,255,0.9)',
          backdropFilter: 'blur(20px)',
          borderRight: `1px solid ${theme.palette.divider}`,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Top Accent Gradient */}
        <Box sx={{ height: 3, width: '100%', background: 'linear-gradient(90deg, #004AAD, #7c3aed, #10b981)', flexShrink: 0 }} />

        {/* Logo */}
        <Box
          sx={{
            height: 60,
            display: 'flex',
            alignItems: 'center',
            px: collapsed ? 1.5 : 2.5,
            gap: 1.5,
            borderBottom: `1px solid ${theme.palette.divider}`,
            flexShrink: 0,
          }}
        >
          <CeruleaLogoIcon sx={{ color: 'primary.main', fontSize: 26 }} />
          {!collapsed && (
            <Typography variant="h6" fontWeight={900} sx={{ letterSpacing: -0.5 }}>
              Cerulea
            </Typography>
          )}
          <Box sx={{ flex: 1 }} />
          <IconButton size="small" onClick={() => setCollapsed((c) => !c)}>
            {collapsed ? <ChevronRightIcon fontSize="small" /> : <ChevronLeftIcon fontSize="small" />}
          </IconButton>
        </Box>

        {/* Gradient New Project Card */}
        {!collapsed && (
          <Box sx={{ px: 2, py: 1.5 }}>
            <Paper
              onClick={() => {
                const isLocal = window.location.hostname.includes('localhost');
                window.location.href = isLocal ? 'http://studio.localhost:3000' : 'https://studio.cerulea.app';
              }}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                px: 2,
                py: 1.1,
                borderRadius: 2.5,
                cursor: 'pointer',
                background: 'linear-gradient(135deg, #004AAD 0%, #7c3aed 100%)',
                color: '#fff',
                fontWeight: 800,
                fontSize: '0.8rem',
                boxShadow: '0 6px 18px rgba(0, 74, 173, 0.25)',
                transition: 'transform 0.15s',
                '&:hover': { transform: 'translateY(-1px)' },
              }}
              elevation={0}
            >
              <AddCircleOutlineIcon fontSize="small" />
              New Project
            </Paper>
          </Box>
        )}

        {!collapsed && <ProjectSwitcher />}

        {/* Grouped Nav Items */}
        <List sx={{ flex: 1, overflowY: 'auto', py: 0.5 }}>
          {NAV_GROUPS.map((grp) => (
            <Box key={grp.group} sx={{ mb: 1 }}>
              {!collapsed && (
                <Typography
                  variant="overline"
                  sx={{
                    px: 2.5,
                    py: 0.5,
                    display: 'block',
                    fontSize: '0.64rem',
                    fontWeight: 800,
                    letterSpacing: 1,
                    color: 'text.disabled',
                  }}
                >
                  {grp.group}
                </Typography>
              )}
              {grp.items.map((item) => {
                const isActive =
                  item.href === '/dashboard'
                    ? pathname === '/dashboard'
                    : pathname?.startsWith(item.href);
                const href =
                  item.href === '/explorer' && selectedRpcUrl
                    ? `/explorer?rpc=${encodeURIComponent(selectedRpcUrl)}`
                    : item.href;
                return (
                  <Tooltip key={item.href} title={collapsed ? item.label : ''} placement="right">
                    <ListItem disablePadding>
                      <ListItemButton
                        component={Link}
                        href={href}
                        selected={isActive}
                        sx={{
                          mx: 1,
                          borderRadius: 2,
                          minHeight: 38,
                          px: collapsed ? 1.75 : 2,
                          color: isActive ? item.accent : 'text.secondary',
                          fontWeight: isActive ? 700 : 500,
                          '&.Mui-selected': {
                            bgcolor: alpha(item.accent, 0.12),
                            '&:hover': { bgcolor: alpha(item.accent, 0.18) },
                          },
                          '&:hover': {
                            bgcolor: alpha(item.accent, 0.08),
                            color: 'text.primary',
                          },
                        }}
                      >
                        <ListItemIcon
                          sx={{
                            minWidth: collapsed ? 0 : 34,
                            color: item.accent,
                          }}
                        >
                          {item.icon}
                        </ListItemIcon>
                        {!collapsed && (
                          <ListItemText
                            primary={item.label}
                            primaryTypographyProps={{ fontSize: '0.82rem', fontWeight: isActive ? 700 : 500 }}
                          />
                        )}
                      </ListItemButton>
                    </ListItem>
                  </Tooltip>
                );
              })}
            </Box>
          ))}
        </List>

        {/* Footer with initials, first name & real plan chip */}
        <Box sx={{ p: collapsed ? 1.25 : 1.75, borderTop: `1px solid ${theme.palette.divider}` }}>
          <Stack direction="row" alignItems="center" justifyContent={collapsed ? 'center' : 'space-between'} spacing={1}>
            <Stack direction="row" alignItems="center" spacing={1}>
              <Avatar sx={{ width: 30, height: 30, fontSize: '0.78rem', fontWeight: 800, bgcolor: 'primary.main' }}>
                {initials}
              </Avatar>
              {!collapsed && (
                <Typography variant="caption" fontWeight={700} noWrap>
                  {firstName}
                </Typography>
              )}
            </Stack>
            {!collapsed && (
              <Chip
                size="small"
                label={planName}
                color="primary"
                variant="outlined"
                sx={{ height: 20, fontSize: '0.64rem', fontWeight: 800, textTransform: 'capitalize' }}
              />
            )}
          </Stack>
        </Box>
      </Box>

      {/* Main Content with Dot Grid */}
      <Box
        component="main"
        sx={{
          flex: 1,
          ml: `${drawerWidth}px`,
          transition: 'margin-left 0.2s ease',
          minHeight: '100%',
          display: 'flex',
          flexDirection: 'column',
          backgroundImage:
            theme.palette.mode === 'light'
              ? 'radial-gradient(rgba(0,0,0,0.08) 1px, transparent 1px)'
              : 'radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
