export type Division = 'dapps' | 'enterprise' | 'govt';

export const DIVISIONS: readonly Division[] = ['dapps', 'enterprise', 'govt'] as const;

export const DIVISION_PREFIXES: ReadonlyArray<{ prefix: string; division: Division }> = [
  { prefix: '/dapps', division: 'dapps' },
  { prefix: '/enterprise', division: 'enterprise' },
  { prefix: '/govt', division: 'govt' },
];

export function isDivision(value: unknown): value is Division {
  return value === 'dapps' || value === 'enterprise' || value === 'govt';
}

export function resolveDivisionFromPath(pathname: string): Division | null {
  for (const entry of DIVISION_PREFIXES) {
    if (pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)) {
      return entry.division;
    }
  }
  return null;
}

export function isStudioHostHeader(host: string): boolean {
  const normalized = host.toLowerCase().trim();
  return (
    normalized.startsWith('studio.') ||
    normalized === 'studio.localhost' ||
    normalized.startsWith('studio.localhost:') ||
    normalized === 'studio.lvh.me' ||
    normalized.startsWith('studio.lvh.me:')
  );
}

export function isControlHostHeader(host: string): boolean {
  const normalized = host.toLowerCase().trim();
  return (
    normalized.startsWith('control.') ||
    normalized === 'control.localhost' ||
    normalized.startsWith('control.localhost:') ||
    normalized === 'control.lvh.me' ||
    normalized.startsWith('control.lvh.me:')
  );
}

export function getDivisionProjectType(division: Division): 'dapp' | 'blockchain' {
  return division === 'dapps' ? 'dapp' : 'blockchain';
}

export function getDivisionPricingPath(division?: Division | null): string {
  return division ? `/pricing?division=${division}` : '/pricing';
}

export function getExplorerUrl(): string {
  return (process.env.NEXT_PUBLIC_EXPLORER_URL || 'http://localhost:3002').replace(/\/+$/, '');
}
