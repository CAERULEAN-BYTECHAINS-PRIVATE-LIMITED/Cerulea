/**
 * Step 5 Integrations catalog & validator covering all 7 categories (45 providers)
 * from `apps/frontend/src/components/studio/steps/step4.tsx`.
 * Secret credential fields are automatically separated and encrypted in `project_secrets`
 * using AES-256-GCM (never stored plaintext or returned to the browser).
 */

export type IntegrationCategory =
  | 'Payments'
  | 'Auth'
  | 'Communication'
  | 'Storage'
  | 'Data'
  | 'Analytics'
  | 'Webhooks';

export interface IntegrationMeta {
  id: string;
  category: IntegrationCategory;
  secretKeys: readonly string[];
}

export const INTEGRATION_CATEGORIES: readonly IntegrationCategory[] = [
  'Payments',
  'Auth',
  'Communication',
  'Storage',
  'Data',
  'Analytics',
  'Webhooks',
];

export const INTEGRATION_CATALOG: Record<string, IntegrationMeta> = {
  // Payments (5)
  stripe: { id: 'stripe', category: 'Payments', secretKeys: ['secretKey', 'webhookSecret'] },
  paypal: { id: 'paypal', category: 'Payments', secretKeys: ['clientSecret'] },
  coinbase: { id: 'coinbase', category: 'Payments', secretKeys: ['apiKey', 'webhookSecret'] },
  lemonsqueezy: { id: 'lemonsqueezy', category: 'Payments', secretKeys: ['apiKey', 'webhookSecret'] },
  razorpay: { id: 'razorpay', category: 'Payments', secretKeys: ['keySecret'] },

  // Auth (8)
  clerk: { id: 'clerk', category: 'Auth', secretKeys: ['secretKey'] },
  privy: { id: 'privy', category: 'Auth', secretKeys: ['appSecret'] },
  dynamic: { id: 'dynamic', category: 'Auth', secretKeys: ['apiSecret'] },
  auth0: { id: 'auth0', category: 'Auth', secretKeys: ['clientSecret'] },
  firebase: { id: 'firebase', category: 'Auth', secretKeys: [] },
  sumsub: { id: 'sumsub', category: 'Auth', secretKeys: ['appToken', 'secretKey'] },
  chainalysis: { id: 'chainalysis', category: 'Auth', secretKeys: ['apiKey'] },
  docusign: { id: 'docusign', category: 'Auth', secretKeys: ['privateKey'] },

  // Communication (5)
  sendgrid: { id: 'sendgrid', category: 'Communication', secretKeys: ['apiKey'] },
  resend: { id: 'resend', category: 'Communication', secretKeys: ['apiKey'] },
  twilio: { id: 'twilio', category: 'Communication', secretKeys: ['authToken'] },
  xmtp: { id: 'xmtp', category: 'Communication', secretKeys: ['privateKey'] },
  push: { id: 'push', category: 'Communication', secretKeys: ['privateKey'] },

  // Storage (6)
  s3: { id: 's3', category: 'Storage', secretKeys: ['secretKey'] },
  pinata: { id: 'pinata', category: 'Storage', secretKeys: ['jwt', 'secretKey'] },
  arweave: { id: 'arweave', category: 'Storage', secretKeys: ['privateKey'] },
  filecoin: { id: 'filecoin', category: 'Storage', secretKeys: ['apiKey'] },
  supabase_storage: { id: 'supabase_storage', category: 'Storage', secretKeys: ['serviceKey'] },
  aws_kms: { id: 'aws_kms', category: 'Storage', secretKeys: ['secretKey'] },

  // Data (8)
  chainlink: { id: 'chainlink', category: 'Data', secretKeys: [] },
  graph: { id: 'graph', category: 'Data', secretKeys: ['apiKey'] },
  alchemy: { id: 'alchemy', category: 'Data', secretKeys: ['apiKey'] },
  moralis: { id: 'moralis', category: 'Data', secretKeys: ['apiKey'] },
  pyth: { id: 'pyth', category: 'Data', secretKeys: [] },
  apeda_agriexchange: { id: 'apeda_agriexchange', category: 'Data', secretKeys: ['apiKey'] },
  icegate_api: { id: 'icegate_api', category: 'Data', secretKeys: ['password'] },
  nppo_dppq: { id: 'nppo_dppq', category: 'Data', secretKeys: ['apiKey'] },

  // Analytics (7)
  posthog: { id: 'posthog', category: 'Analytics', secretKeys: [] },
  segment: { id: 'segment', category: 'Analytics', secretKeys: ['writeKey'] },
  dune: { id: 'dune', category: 'Analytics', secretKeys: ['apiKey'] },
  ga4: { id: 'ga4', category: 'Analytics', secretKeys: ['apiSecret'] },
  mixpanel: { id: 'mixpanel', category: 'Analytics', secretKeys: [] },
  cloudwatch_elk: { id: 'cloudwatch_elk', category: 'Analytics', secretKeys: ['awsSecretKey', 'elkApiKey'] },
  prometheus_grafana: { id: 'prometheus_grafana', category: 'Analytics', secretKeys: ['grafanaApiKey'] },

  // Webhooks (6)
  slack_webhook: { id: 'slack_webhook', category: 'Webhooks', secretKeys: ['webhookUrl'] },
  discord_webhook: { id: 'discord_webhook', category: 'Webhooks', secretKeys: ['webhookUrl'] },
  telegram_bot: { id: 'telegram_bot', category: 'Webhooks', secretKeys: ['botToken'] },
  zapier: { id: 'zapier', category: 'Webhooks', secretKeys: ['webhookUrl'] },
  custom_webhook: { id: 'custom_webhook', category: 'Webhooks', secretKeys: ['secret'] },
  pagerduty: { id: 'pagerduty', category: 'Webhooks', secretKeys: ['integrationKey', 'apiToken'] },
};

const GENERIC_SECRET_KEY_RE = /(secret|token|password|privatekey|apikey|servicekey|writekey|webhookurl)/i;

export function isSecretField(integrationId: string, fieldKey: string): boolean {
  const meta = INTEGRATION_CATALOG[integrationId];
  if (meta && meta.secretKeys.includes(fieldKey)) return true;
  // Never treat publishableKey / projectToken as secret by heuristic alone unless catalog says so
  if (fieldKey === 'publishableKey' || fieldKey === 'projectToken') return false;
  return GENERIC_SECRET_KEY_RE.test(fieldKey);
}

/** Validates key format prefixes matching the UI validators in `step4.tsx`. */
export function validateIntegrationCredentials(
  integrationId: string,
  credentials: Record<string, string>,
): string | null {
  const v = (k: string) => (typeof credentials[k] === 'string' ? credentials[k].trim() : '');
  if (integrationId === 'stripe') {
    if (v('publishableKey') && !v('publishableKey').startsWith('pk_')) {
      return 'Stripe publishableKey must start with pk_.';
    }
    if (v('secretKey') && !v('secretKey').startsWith('sk_')) {
      return 'Stripe secretKey must start with sk_.';
    }
  }
  if (integrationId === 'sendgrid' && v('apiKey') && !v('apiKey').startsWith('SG.')) {
    return 'SendGrid apiKey must start with SG.';
  }
  if (integrationId === 'slack_webhook' && v('webhookUrl') && !v('webhookUrl').startsWith('https://hooks.slack.com')) {
    return 'Slack webhookUrl must start with https://hooks.slack.com.';
  }
  if (integrationId === 'discord_webhook' && v('webhookUrl') && !v('webhookUrl').includes('discord.com/api')) {
    return 'Discord webhookUrl must contain discord.com/api.';
  }
  if (integrationId === 'custom_webhook' && v('url') && !v('url').startsWith('https://') && !v('url').startsWith('http://')) {
    return 'Custom webhook url must start with https:// or http://.';
  }
  return null;
}
