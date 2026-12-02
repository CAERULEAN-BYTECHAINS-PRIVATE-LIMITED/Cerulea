'use client';

import { useMemo } from 'react';
import { Box, Stack, Typography, Tooltip, LinearProgress } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord';
import { useStudio } from '@/context/StudioContext';

interface Section {
  label: string;
  key: string;
  shortLabel: string;
}

const SECTIONS: Section[] = [
  { key: 'type',         label: 'Division & Foundation', shortLabel: 'Division' },
  { key: 'blueprint',    label: 'Blueprint',             shortLabel: 'Blueprint' },
  { key: 'data',         label: 'Data & Logic',          shortLabel: 'Data' },
  { key: 'economics',    label: 'Consensus & Governance',shortLabel: 'Consensus' },
  { key: 'integrations', label: 'Integrations',          shortLabel: 'Integrations' },
  { key: 'interface',    label: 'Interface Builder',     shortLabel: 'Interface' },
  { key: 'deploy',       label: 'Review & Deploy',       shortLabel: 'Deploy' },
];

type SectionStatus = 'done' | 'partial' | 'empty';

interface ProjectTrackBarProps {
  currentStepKey?: string;
  onSelectStep?: (index: number) => void;
}

export default function ProjectTrackBar({ currentStepKey = 'type', onSelectStep }: ProjectTrackBarProps) {
  const theme = useTheme();
  const { projectId, projectType, selectedModules, appMetadata } = useStudio();
  const isDark = theme.palette.mode === 'dark';

  const currentIdx = Math.max(0, SECTIONS.findIndex((s) => s.key === currentStepKey));
  const hasActiveProject = Boolean(projectId || appMetadata?.appName);

  const statuses = useMemo<Record<string, SectionStatus>>(() => {
    const result: Record<string, SectionStatus> = {};
    SECTIONS.forEach((s, idx) => {
      if (!hasActiveProject && !projectType) {
        result[s.key] = 'empty';
        return;
      }
      if (idx < currentIdx) {
        result[s.key] = 'done';
      } else if (idx === currentIdx) {
        if (s.key === 'type' && projectType && !projectId) {
          result[s.key] = 'partial';
        } else if (s.key === 'blueprint' && Array.isArray(selectedModules) && selectedModules.length > 0) {
          result[s.key] = 'done';
        } else {
          result[s.key] = 'partial';
        }
      } else {
        result[s.key] = 'empty';
      }
    });
    return result;
  }, [hasActiveProject, projectId, projectType, selectedModules, currentIdx]);

  const percent = useMemo(() => {
    const vals = Object.values(statuses);
    if (vals.length === 0) return 0;
    const score = vals.reduce((acc, s) => acc + (s === 'done' ? 1 : s === 'partial' ? 0.5 : 0), 0);
    return Math.round((score / vals.length) * 100);
  }, [statuses]);

  return (
    <Box
      sx={{
        px: 2,
        py: 0.75,
        borderRadius: 999,
        width: 'max-content',
        maxWidth: '92vw',
        bgcolor: isDark ? 'rgba(16,16,20,0.92)' : 'rgba(255,255,255,0.95)',
        backdropFilter: 'blur(12px)',
        border: `1px solid ${alpha(theme.palette.divider, 0.6)}`,
        boxShadow: `0 4px 20px ${alpha(theme.palette.common.black, 0.12)}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 0.5,
        pointerEvents: 'auto',
      }}
    >
      <Stack direction="row" alignItems="center" spacing={0.5}>
        <Box
          sx={{
            px: 1,
            py: 0.2,
            mr: 0.75,
            borderRadius: 999,
            bgcolor: alpha(theme.palette.primary.main, 0.12),
          }}
        >
          <Typography
            variant="caption"
            fontWeight={800}
            color="primary.main"
            sx={{ fontSize: '0.7rem', letterSpacing: 0.4 }}
          >
            {percent}%
          </Typography>
        </Box>

        {SECTIONS.map((section, i) => {
          const status = statuses[section.key] || 'empty';
          const isCurrent = section.key === currentStepKey;
          const canClick = Boolean(onSelectStep && (projectType || i === 0));
          const color =
            status === 'done'
              ? theme.palette.success.main
              : isCurrent
                ? theme.palette.primary.main
                : status === 'partial'
                  ? theme.palette.warning.main
                  : theme.palette.text.disabled;

          return (
            <Tooltip
              key={section.key}
              title={`${section.label}: ${status === 'done' ? 'Complete' : isCurrent ? 'Current Step' : 'Pending'}`}
              placement="bottom"
              arrow
            >
              <Stack direction="row" alignItems="center">
                <Stack
                  direction="row"
                  alignItems="center"
                  spacing={0.5}
                  onClick={() => canClick && onSelectStep?.(i)}
                  sx={{
                    px: 1,
                    py: 0.35,
                    borderRadius: 999,
                    cursor: canClick ? 'pointer' : 'default',
                    bgcolor: isCurrent ? alpha(theme.palette.primary.main, 0.12) : 'transparent',
                    transition: 'background-color 0.15s',
                    '&:hover': canClick ? { bgcolor: alpha(theme.palette.primary.main, 0.08) } : {},
                  }}
                >
                  {status === 'done' ? (
                    <CheckCircleIcon sx={{ fontSize: 14, color }} />
                  ) : isCurrent || status === 'partial' ? (
                    <FiberManualRecordIcon sx={{ fontSize: 10, color }} />
                  ) : (
                    <RadioButtonUncheckedIcon sx={{ fontSize: 13, color, opacity: 0.45 }} />
                  )}
                  <Typography
                    variant="caption"
                    sx={{
                      fontSize: '0.72rem',
                      fontWeight: isCurrent ? 800 : status === 'done' ? 700 : 500,
                      color: isCurrent ? 'primary.main' : status === 'empty' ? 'text.secondary' : color,
                      opacity: status === 'empty' && !isCurrent ? 0.65 : 1,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {section.shortLabel}
                  </Typography>
                </Stack>
                {i < SECTIONS.length - 1 && (
                  <Box sx={{ width: 10, height: 1, bgcolor: alpha(theme.palette.divider, 0.7), mx: 0.15 }} />
                )}
              </Stack>
            </Tooltip>
          );
        })}
      </Stack>

      <LinearProgress
        variant="determinate"
        value={percent}
        sx={{
          height: 2.5,
          borderRadius: 999,
          bgcolor: alpha(theme.palette.divider, 0.35),
        }}
      />
    </Box>
  );
}
