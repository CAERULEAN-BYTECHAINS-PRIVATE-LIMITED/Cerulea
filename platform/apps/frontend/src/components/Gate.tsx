import React from 'react';
import Link from 'next/link';
import { Alert, Button, Stack } from '@mui/material';
import { type Division, getDivisionPricingPath } from '@/lib/division';
import { hasEntitlementFeature, resolveServerEntitlements } from '@/lib/entitlements';

interface GateProps {
  feature: string;
  division?: Division | null;
  workspaceId?: string | null;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * STU-010: Server-side Gate component resolving features and limits per division
 * from the workspace tier and its add-ons. The operator role holds every feature.
 */
export default async function Gate({
  feature,
  division,
  workspaceId,
  fallback,
  children,
}: GateProps) {
  const resolved = await resolveServerEntitlements({ division, workspaceId });
  if (hasEntitlementFeature(resolved, feature)) {
    return <>{children}</>;
  }

  if (fallback !== undefined) {
    return <>{fallback}</>;
  }

  const pricingHref = getDivisionPricingPath(resolved.division);

  return (
    <Alert severity="info" sx={{ my: 2 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center" justifyContent="space-between">
        <span>This capability requires a tier or add-on that includes it.</span>
        <Button component={Link} href={pricingHref} variant="outlined" size="small">
          View division plans
        </Button>
      </Stack>
    </Alert>
  );
}
