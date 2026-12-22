import 'dotenv/config';

export type CeruleaMode = 'local' | 'live';

export interface ApisConfig {
  mode: CeruleaMode;
  port: number;
  host: string;
  databaseUrl: string | null;
  redisUrl: string | null;
  tokenSecret: string;
  keyEncryptionKey: string;
  chainRpcUrl: string;
  trustedProxies: string[];
  allowedOrigins: string[];
  egressAllowList: string[];
  residency: string;
  operatorAddresses: string[];
  operatorCapabilities?: Record<string, string[]>;
  localDataDir: string;
}

const LIVE_REQUIRED_VARS = [
  'DATABASE_URL',
  'REDIS_URL',
  'CERULEA_TOKEN_SECRET',
  'CERULEA_KEY_ENCRYPTION_KEY',
  'CERULEA_CHAIN_SOCKET',
  'CERULEA_EGRESS_ALLOW_LIST',
  'CERULEA_RESIDENCY',
  'CERULEA_ALLOWED_ORIGINS',
  'CERULEA_TRUSTED_PROXIES',
  'CERULEA_STRIPE_SECRET_KEY',
  'CERULEA_STRIPE_WEBHOOK_SECRET',
  'CERULEA_EMAIL_ENDPOINT',
  'CERULEA_EMAIL_KEY',
  'CERULEA_S3_ENDPOINT',
  'CERULEA_S3_KEY_ID',
  'CERULEA_S3_SECRET',
  'CERULEA_KMS_ENDPOINT',
  'CERULEA_VOLUME_CIPHER',
  'CERULEA_BACKUP_TARGET',
  'CERULEA_NOTIFICATIONS_ENDPOINT',
] as const;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApisConfig {
  const rawMode = (env.CERULEA_MODE ?? 'local').trim().toLowerCase();
  const mode: CeruleaMode = rawMode === 'live' ? 'live' : 'local';

  if (mode === 'live') {
    for (const key of LIVE_REQUIRED_VARS) {
      const val = env[key]?.trim();
      if (!val) {
        throw new Error(
          `Startup stopped in live mode: required environment value ${key} is absent. Set ${key} before starting Cerulea APIs.`
        );
      }
    }
  }

  const dbHost = env.CERULEA_DATABASE_HOST?.trim();
  const dbPort = env.CERULEA_DATABASE_PORT?.trim() || '5544';
  const dbUser = env.CERULEA_DATABASE_USER?.trim() || 'postgres';
  const dbPass = env.CERULEA_DATABASE_PASSWORD?.trim() || '';
  const dbName = env.CERULEA_DATABASE_NAME?.trim() || 'cerulea_apis';

  let databaseUrl = env.DATABASE_URL?.trim() || null;
  if (!databaseUrl && dbHost) {
    const auth = dbPass ? `${encodeURIComponent(dbUser)}:${encodeURIComponent(dbPass)}` : encodeURIComponent(dbUser);
    databaseUrl = `postgresql://${auth}@${dbHost}:${dbPort}/${dbName}`;
  }

  return {
    mode,
    port: Number(env.API_PORT || env.PORT || 4000),
    host: env.HOST?.trim() || '127.0.0.1',
    databaseUrl,
    redisUrl: env.REDIS_URL?.trim() || null,
    tokenSecret:
      env.CERULEA_TOKEN_SECRET?.trim() ||
      env.NEXTAUTH_SECRET?.trim() ||
      'cerulea-local-dev-token-secret-change-in-live',
    keyEncryptionKey:
      env.CERULEA_KEY_ENCRYPTION_KEY?.trim() ||
      'cerulea-local-dev-kek-000000000000000000000000',
    chainRpcUrl: env.CERULEA_CHAIN_SOCKET?.trim() || env.CERULEA_NODE_RPC_URL?.trim() || 'http://127.0.0.1:9944',
    trustedProxies: (env.CERULEA_TRUSTED_PROXIES || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    allowedOrigins: (() => {
      const parsed = (env.CERULEA_ALLOWED_ORIGINS || 'http://127.0.0.1:3000,http://localhost:3000,http://127.0.0.1:3001,http://localhost:3001,http://127.0.0.1:3002,http://localhost:3002')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (mode === 'live') {
        const filtered = parsed.filter((origin) => {
          try {
            const host = new URL(origin).hostname.toLowerCase();
            return host !== 'localhost' && host !== '127.0.0.1' && host !== '::1' && host !== '[::1]';
          } catch {
            return false;
          }
        });
        if (filtered.length === 0) {
          throw new Error(
            'Startup stopped in live mode: CERULEA_ALLOWED_ORIGINS must include at least one non-local origin (localhost/127.0.0.1 are disallowed in live mode).'
          );
        }
        return filtered;
      }
      return parsed;
    })(),
    egressAllowList: (env.CERULEA_EGRESS_ALLOW_LIST || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    residency: env.CERULEA_RESIDENCY?.trim() || 'local',
    operatorAddresses: (env.CERULEA_OPERATOR_ADDRESSES || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    operatorCapabilities: parseOperatorCapabilities(env.CERULEA_OPERATOR_CAPABILITIES),
    localDataDir: env.CERULEA_LOCAL_DATA_DIR?.trim() || '.data',
  };
}

function parseOperatorCapabilities(raw?: string): Record<string, string[]> | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (Array.isArray(v)) {
        out[k.trim().toLowerCase()] = v.map((item) => String(item).trim());
      }
    }
    return out;
  } catch {
    return undefined;
  }
}

export function operatorHasCapability(config: ApisConfig, email: string, capability: string): boolean {
  const norm = email.trim().toLowerCase();
  if (!config.operatorAddresses.includes(norm)) return false;
  const caps = config.operatorCapabilities?.[norm];
  if (!caps) return true; // Default full capabilities when no per-operator restriction map is present
  return caps.includes('*') || caps.includes(capability);
}
