'use client';

import React, { useEffect, useMemo, useState } from "react";
import StepGuidance from '@/components/studio/StepGuidance';
import { useStudio } from '@/context/StudioContext';
import {
  Box, Button, Divider, IconButton, Stack, Typography, Paper, TextField, 
  Switch, FormControlLabel, Chip, Fade, InputAdornment, 
  CircularProgress, Tooltip, Link, Alert
} from "@mui/material";
import { useTheme, styled, alpha } from "@mui/material/styles";
import { useRouter, useSearchParams } from "next/navigation";

// Icons
import ArrowBackIcon from "@mui/icons-material/KeyboardArrowLeft";
import ArrowForwardIcon from "@mui/icons-material/KeyboardArrowRight";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import PaymentsIcon from '@mui/icons-material/Payments';
import EmailIcon from '@mui/icons-material/Email';
import StorageIcon from '@mui/icons-material/Storage';
import WebhookIcon from '@mui/icons-material/Webhook';
import AnalyticsIcon from '@mui/icons-material/Analytics';
import SecurityIcon from '@mui/icons-material/Security';
import HubIcon from '@mui/icons-material/Hub';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import QuestionMarkIcon from '@mui/icons-material/QuestionMark';
import CloseIcon from '@mui/icons-material/Close';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';

/* ------------------ Types ------------------ */
type IntegrationCategory = "Payments" | "Auth" | "Communication" | "Storage" | "Data" | "Analytics" | "Webhooks";

type IntegrationDef = {
  id: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  docsUrl?: string;
  fields: Array<{ 
    key: string; 
    label: string; 
    type: "text" | "password"; 
    placeholder?: string;
    hint?: string;
    validate?: (val: string) => string | null;
  }>;
};

type IntegrationConfig = {
  enabled: boolean;
  environment: "dev" | "prod";
  credentials: Record<string, string>;
  settings?: Record<string, any>;
};

const DEFAULT_CONFIG: IntegrationConfig = {
  enabled: false,
  environment: 'dev',
  credentials: {}
};

const WALLET_CENTRIC_IDS = new Set(["coinbase", "privy", "dynamic"]);

/* ------------------ 1. EXTENDED CATALOG (5+ Per Category) ------------------ */
const CATALOG: IntegrationDef[] = [
  // --- PAYMENTS ---
  {
    id: "stripe",
    name: "Stripe",
    category: "Payments",
    description: "The standard for online payments and subscriptions.",
    docsUrl: "https://stripe.com/docs",
    fields: [
      { key: "publishableKey", label: "Publishable Key", type: "text", placeholder: "pk_test_...", validate: v => !v.startsWith('pk_') ? 'Must start with pk_' : null },
      { key: "secretKey", label: "Secret Key", type: "password", placeholder: "sk_test_...", validate: v => !v.startsWith('sk_') ? 'Must start with sk_' : null },
      { key: "webhookSecret", label: "Webhook Secret", type: "password", placeholder: "whsec_..." },
    ]
  },
  {
    id: "paypal",
    name: "PayPal",
    category: "Payments",
    description: "Accept PayPal, Venmo, and Pay Later options.",
    fields: [
      { key: "clientId", label: "Client ID", type: "text" },
      { key: "clientSecret", label: "Client Secret", type: "password" },
      { key: "webhookId", label: "Webhook ID", type: "text" },
    ]
  },
  {
    id: "coinbase",
    name: "Coinbase Commerce",
    category: "Payments",
    description: "Accept crypto payments directly to your wallet.",
    fields: [
      { key: "apiKey", label: "API Key", type: "password" },
      { key: "webhookSecret", label: "Webhook Shared Secret", type: "password" },
    ]
  },
  {
    id: "lemonsqueezy",
    name: "Lemon Squeezy",
    category: "Payments",
    description: "Merchant of record for SaaS tax compliance.",
    fields: [
      { key: "apiKey", label: "API Key", type: "password" },
      { key: "storeId", label: "Store ID", type: "text" },
      { key: "webhookSecret", label: "Signing Secret", type: "password" },
    ]
  },
  {
    id: "razorpay",
    name: "Razorpay",
    category: "Payments",
    description: "Payment gateway solution for India.",
    fields: [
      { key: "keyId", label: "Key ID", type: "text", placeholder: "rzp_test_..." },
      { key: "keySecret", label: "Key Secret", type: "password" },
    ]
  },

  // --- AUTHENTICATION ---
  {
    id: "clerk",
    name: "Clerk",
    category: "Auth",
    description: "Complete user management UIs and APIs.",
    fields: [
      { key: "publishableKey", label: "Publishable Key", type: "text", placeholder: "pk_..." },
      { key: "secretKey", label: "Secret Key", type: "password", placeholder: "sk_..." },
    ]
  },
  {
    id: "privy",
    name: "Privy",
    category: "Auth",
    description: "Onboard users to Web3 with embedded wallets.",
    docsUrl: "https://docs.privy.io",
    fields: [
      { key: "appId", label: "App ID", type: "text" },
      { key: "appSecret", label: "App Secret", type: "password" },
      { key: "verificationKey", label: "Verification Key", type: "text", hint: "Public key for JWT verification" },
    ]
  },
  {
    id: "dynamic",
    name: "Dynamic",
    category: "Auth",
    description: "Multi-chain wallet authentication adapter.",
    fields: [
      { key: "environmentId", label: "Environment ID", type: "text" },
      { key: "apiSecret", label: "API Secret", type: "password" },
    ]
  },
  {
    id: "auth0",
    name: "Auth0",
    category: "Auth",
    description: "Enterprise grade identity management.",
    fields: [
      { key: "domain", label: "Domain", type: "text", placeholder: "tenant.auth0.com" },
      { key: "clientId", label: "Client ID", type: "text" },
      { key: "clientSecret", label: "Client Secret", type: "password" },
    ]
  },
  {
    id: "firebase",
    name: "Firebase Auth",
    category: "Auth",
    description: "Google's identity platform for apps.",
    fields: [
      { key: "apiKey", label: "API Key", type: "text" },
      { key: "authDomain", label: "Auth Domain", type: "text" },
      { key: "projectId", label: "Project ID", type: "text" },
    ]
  },
  {
    id: "sumsub_kyc",
    name: "Sumsub KYC",
    category: "Auth",
    description: "Identity verification and compliance checks.",
    fields: [
      { key: "appToken", label: "App Token", type: "password" },
      { key: "secretKey", label: "Secret Key", type: "password" },
    ]
  },
  {
    id: "chainalysis_kyt",
    name: "Chainalysis KYT",
    category: "Auth",
    description: "Transaction screening and compliance monitoring.",
    fields: [
      { key: "apiKey", label: "API Key", type: "password" },
    ]
  },
  {
    id: "docusign",
    name: "DocuSign",
    category: "Auth",
    description: "Electronic signature and agreement workflows.",
    fields: [
      { key: "integrationKey", label: "Integration Key", type: "text" },
      { key: "accountId", label: "Account ID", type: "text" },
      { key: "secretKey", label: "Secret Key", type: "password" },
    ]
  },

  // --- COMMUNICATION ---
  {
    id: "sendgrid",
    name: "SendGrid",
    category: "Communication",
    description: "Transactional email delivery at scale.",
    fields: [
      { key: "apiKey", label: "API Key", type: "password", placeholder: "SG...", validate: v => !v.startsWith('SG.') ? 'Must start with SG.' : null },
      { key: "fromEmail", label: "Sender Identity", type: "text" },
    ]
  },
  {
    id: "resend",
    name: "Resend",
    category: "Communication",
    description: "Modern email API for developers.",
    fields: [
      { key: "apiKey", label: "API Key", type: "password", placeholder: "re_..." },
      { key: "domain", label: "Sending Domain", type: "text" },
    ]
  },
  {
    id: "twilio",
    name: "Twilio",
    category: "Communication",
    description: "SMS, WhatsApp, and Voice APIs.",
    fields: [
      { key: "accountSid", label: "Account SID", type: "text", placeholder: "AC..." },
      { key: "authToken", label: "Auth Token", type: "password" },
      { key: "messagingServiceSid", label: "Messaging Service SID", type: "text", placeholder: "MG..." },
    ]
  },
  {
    id: "xmtp",
    name: "XMTP",
    category: "Communication",
    description: "Secure web3 messaging protocol.",
    fields: [
      { key: "privateKey", label: "Client Private Key", type: "password", hint: "Used to sign system messages" },
      { key: "env", label: "Environment", type: "text", placeholder: "production" },
    ]
  },
  {
    id: "push",
    name: "Push Protocol",
    category: "Communication",
    description: "Cross-chain notifications and messaging.",
    fields: [
      { key: "channelAddress", label: "Channel Address", type: "text", placeholder: "0x..." },
      { key: "privateKey", label: "Channel Private Key", type: "password" },
    ]
  },

  // --- STORAGE ---
  {
    id: "s3",
    name: "AWS S3",
    category: "Storage",
    description: "Standard object storage.",
    fields: [
      { key: "bucket", label: "Bucket Name", type: "text" },
      { key: "region", label: "Region", type: "text", placeholder: "us-east-1" },
      { key: "accessKey", label: "Access Key ID", type: "text" },
      { key: "secretKey", label: "Secret Access Key", type: "password" },
    ]
  },
  {
    id: "pinata",
    name: "Pinata",
    category: "Storage",
    description: "IPFS pinning service for NFTs.",
    fields: [
      { key: "jwt", label: "JWT Token", type: "password" },
      { key: "gateway", label: "Gateway URL", type: "text", placeholder: "https://gateway.pinata.cloud" },
    ]
  },
  {
    id: "arweave",
    name: "Irys (Arweave)",
    category: "Storage",
    description: "Permanent decentralized data storage.",
    fields: [
      { key: "rpcUrl", label: "RPC URL", type: "text" },
      { key: "privateKey", label: "Wallet Private Key", type: "password", hint: "Used to pay for storage uploads" },
    ]
  },
  {
    id: "filecoin",
    name: "Lighthouse (Filecoin)",
    category: "Storage",
    description: "Perpetual file storage on Filecoin.",
    fields: [
      { key: "apiKey", label: "API Key", type: "password" },
    ]
  },
  {
    id: "supabase_storage",
    name: "Supabase Storage",
    category: "Storage",
    description: "Storage integrated with Postgres RLS.",
    fields: [
      { key: "projectUrl", label: "Project URL", type: "text" },
      { key: "serviceKey", label: "Service Role Key", type: "password" },
      { key: "bucket", label: "Bucket", type: "text" },
    ]
  },
  {
    id: "aws_kms",
    name: "AWS KMS",
    category: "Storage",
    description: "Managed key custody and cryptographic operations.",
    fields: [
      { key: "region", label: "Region", type: "text", placeholder: "ap-south-1" },
      { key: "keyArn", label: "Key ARN", type: "text" },
      { key: "accessKey", label: "Access Key ID", type: "text" },
      { key: "secretKey", label: "Secret Access Key", type: "password" },
    ]
  },

  // --- DATA / ORACLE ---
  {
    id: "chainlink",
    name: "Chainlink",
    category: "Data",
    description: "Decentralized oracle networks.",
    fields: [
      { key: "subId", label: "VRF Subscription ID", type: "text" },
      { key: "rpcUrl", label: "Chain RPC", type: "text" },
    ]
  },
  {
    id: "graph",
    name: "The Graph",
    category: "Data",
    description: "Index blockchain data with Subgraphs.",
    fields: [
      { key: "apiKey", label: "Query API Key", type: "password" },
      { key: "subgraphId", label: "Subgraph ID", type: "text" },
    ]
  },
  {
    id: "alchemy",
    name: "Alchemy",
    category: "Data",
    description: "Web3 development platform and nodes.",
    fields: [
      { key: "apiKey", label: "API Key", type: "password" },
      { key: "appId", label: "App ID", type: "text" },
    ]
  },
  {
    id: "moralis",
    name: "Moralis",
    category: "Data",
    description: "Enterprise-grade Web3 APIs.",
    fields: [
      { key: "apiKey", label: "Web3 API Key", type: "password" },
    ]
  },
  {
    id: "pyth",
    name: "Pyth Network",
    category: "Data",
    description: "Real-time market data oracle.",
    fields: [
      { key: "hermesUrl", label: "Hermes Endpoint", type: "text", placeholder: "https://hermes.pyth.network" },
    ]
  },
  {
    id: "apeda_agriexchange",
    name: "APEDA AgriExchange",
    category: "Data",
    description: "Agricultural export trade and certification feed.",
    fields: [
      { key: "endpoint", label: "Endpoint URL", type: "text" },
      { key: "apiKey", label: "API Key", type: "password" },
    ]
  },
  {
    id: "icegate_cbic",
    name: "ICEGATE (CBIC)",
    category: "Data",
    description: "Customs electronic commerce and trade gateway.",
    fields: [
      { key: "endpoint", label: "Endpoint URL", type: "text" },
      { key: "clientId", label: "Client ID", type: "text" },
      { key: "clientSecret", label: "Client Secret", type: "password" },
    ]
  },
  {
    id: "nppo_india_dppq",
    name: "NPPO India / DPPQ",
    category: "Data",
    description: "Phytosanitary and plant quarantine certification feed.",
    fields: [
      { key: "endpoint", label: "Endpoint URL", type: "text" },
      { key: "apiKey", label: "API Key", type: "password" },
    ]
  },

  // --- ANALYTICS ---
  {
    id: "posthog",
    name: "PostHog",
    category: "Analytics",
    description: "Product analytics and feature flags.",
    fields: [
      { key: "apiKey", label: "Project API Key", type: "text", placeholder: "phc_..." },
      { key: "host", label: "Instance Host", type: "text", placeholder: "https://app.posthog.com" },
    ]
  },
  {
    id: "segment",
    name: "Segment",
    category: "Analytics",
    description: "Customer data platform (CDP).",
    fields: [
      { key: "writeKey", label: "Write Key", type: "password" },
    ]
  },
  {
    id: "dune",
    name: "Dune API",
    category: "Analytics",
    description: "Blockchain data analytics.",
    fields: [
      { key: "apiKey", label: "API Key", type: "password" },
    ]
  },
  {
    id: "ga4",
    name: "Google Analytics 4",
    category: "Analytics",
    description: "Web traffic measurement.",
    fields: [
      { key: "measurementId", label: "Measurement ID", type: "text", placeholder: "G-..." },
      { key: "apiSecret", label: "API Secret", type: "password" },
    ]
  },
  {
    id: "mixpanel",
    name: "Mixpanel",
    category: "Analytics",
    description: "Event analytics for mobile & web.",
    fields: [
      { key: "projectToken", label: "Project Token", type: "text" },
    ]
  },
  {
    id: "cloudwatch_elk",
    name: "CloudWatch + ELK",
    category: "Analytics",
    description: "Centralised log aggregation and operational metrics.",
    fields: [
      { key: "endpoint", label: "Log Endpoint", type: "text" },
      { key: "apiKey", label: "API Key", type: "password" },
    ]
  },
  {
    id: "prometheus_grafana",
    name: "Prometheus + Grafana",
    category: "Analytics",
    description: "Time-series telemetry and operational dashboards.",
    fields: [
      { key: "prometheusUrl", label: "Prometheus URL", type: "text" },
      { key: "apiKey", label: "Bearer Token", type: "password" },
    ]
  },

  // --- WEBHOOKS (Newly populated) ---
  {
    id: "slack_webhook",
    name: "Slack",
    category: "Webhooks",
    description: "Post messages to a Slack channel.",
    fields: [
      { key: "webhookUrl", label: "Webhook URL", type: "password", placeholder: "https://hooks.slack.com/services/...", validate: v => !v.startsWith('https://hooks.slack.com') ? 'Invalid Slack URL' : null },
    ]
  },
  {
    id: "discord_webhook",
    name: "Discord",
    category: "Webhooks",
    description: "Send alerts to a Discord channel.",
    fields: [
      { key: "webhookUrl", label: "Webhook URL", type: "password", placeholder: "https://discord.com/api/webhooks/...", validate: v => !v.includes('discord.com/api') ? 'Invalid Discord URL' : null },
    ]
  },
  {
    id: "telegram_bot",
    name: "Telegram Bot",
    category: "Webhooks",
    description: "Send messages via a Telegram Bot.",
    fields: [
      { key: "botToken", label: "Bot Token", type: "password" },
      { key: "chatId", label: "Chat ID", type: "text" },
    ]
  },
  {
    id: "zapier",
    name: "Zapier",
    category: "Webhooks",
    description: "Trigger multi-step Zapier workflows.",
    fields: [
      { key: "webhookUrl", label: "Catch Hook URL", type: "password", placeholder: "https://hooks.zapier.com/..." },
    ]
  },
  {
    id: "custom_webhook",
    name: "Custom Endpoint",
    category: "Webhooks",
    description: "Send JSON payloads to your own server.",
    fields: [
      { key: "url", label: "Endpoint URL", type: "text", placeholder: "https://api.myapp.com/events" },
      { key: "secret", label: "Signing Secret", type: "password", hint: "Used to sign X-Hub-Signature header" },
      { key: "headers", label: "Custom Headers", type: "text", placeholder: '{"Authorization": "Bearer..."}' },
    ]
  },
  {
    id: "pagerduty",
    name: "PagerDuty",
    category: "Webhooks",
    description: "Incident alerting and escalation notifications.",
    fields: [
      { key: "routingKey", label: "Integration Routing Key", type: "password" },
    ]
  },
];

/* ------------------ Styled Components ------------------ */
/* Inline Stitch layout uses CSS variables (--c-surface, --c-surface-lowest, --c-outline-variant, --c-primary) */

/* ------------------ Components ------------------ */

function getIcon(cat: IntegrationCategory) {
  switch (cat) {
    case 'Payments': return <PaymentsIcon fontSize="small" />;
    case 'Auth': return <SecurityIcon fontSize="small" />;
    case 'Communication': return <EmailIcon fontSize="small" />;
    case 'Storage': return <StorageIcon fontSize="small" />;
    case 'Data': return <HubIcon fontSize="small" />;
    case 'Analytics': return <AnalyticsIcon fontSize="small" />;
    case 'Webhooks': return <WebhookIcon fontSize="small" />;
    default: return <HubIcon fontSize="small" />;
  }
}

async function apiGetProject(projectId: string) {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, { method: "GET" });
  if (!res.ok) throw new Error("Load failed");
  return await res.json();
}

async function apiSaveIntegrations(projectId: string, configs: Record<string, IntegrationConfig>, expectedVersion: number): Promise<{ version: number; stepMarked: boolean }> {
  // STU-086: Send provider enable/environment + credentials to Cerulea APIs;
  // Cerulea APIs withholds credentials from the Blueprint document.
  const integrations = Object.entries(configs).map(([providerId, cfg]) => ({
    providerId,
    category: CATALOG.find((item) => item.id === providerId)?.category ?? 'Data',
    enabled: Boolean(cfg.enabled),
    environment: cfg.environment === 'prod' ? 'live' : 'test',
    ...(Object.keys(cfg.credentials || {}).length > 0 ? { credentials: cfg.credentials } : {}),
  }));
  const saved = await fetch(`/api/projects/${encodeURIComponent(projectId)}/integrations`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expectedVersion, integrations }),
  });
  if (!saved.ok) {
    const error = await saved.json().catch(() => null);
    throw new Error(error?.error?.fix ?? error?.error?.message ?? `Integration save failed (HTTP ${saved.status})`);
  }
  const result = await saved.json() as { version: number };
  const stateSaved = await fetch(`/api/projects/${encodeURIComponent(projectId)}/build-state`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      stepFlags: { integrations: true },
    }),
  }).catch(() => null);
  return { version: result.version, stepMarked: Boolean(stateSaved?.ok) };
}

// Extracted to safe hook usage
function IntegrationFieldRow({ 
  field, 
  value, 
  onChange, 
  error,
  docsUrl,
}: { 
  field: IntegrationDef['fields'][0];
  value: string;
  onChange: (val: string) => void;
  error: string | null;
  docsUrl?: string;
}) {
  const [show, setShow] = useState(false);

  return (
    <Box>
       <Stack direction="row" justifyContent="space-between" mb={0.5}>
          <Typography variant="subtitle2" fontWeight={700}>{field.label}</Typography>
          <Link
            href={docsUrl || 'https://docs.cerulea.io/integrations'}
            target="_blank"
            rel="noopener noreferrer"
            variant="caption"
            underline="hover"
          >
            Get {field.label}
          </Link>
       </Stack>
       <TextField 
          fullWidth size="small" 
          placeholder={field.placeholder}
          type={field.type === 'text' || show ? 'text' : 'password'}
          value={value}
          onChange={e => onChange(e.target.value)}
          error={!!error}
          helperText={error || field.hint}
          InputProps={{
             endAdornment: field.type === 'password' && (
                <InputAdornment position="end">
                   <IconButton size="small" onClick={() => setShow(!show)}>
                      {show ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                   </IconButton>
                </InputAdornment>
             )
          }}
          sx={{ "& .MuiInputBase-root": { borderRadius: 2 } }}
       />
    </Box>
  );
}

/* ====================================================================== */
export default function Step4({ goPrev, goNext, projectId }: { goPrev?: () => void; goNext?: () => void; projectId: string | null }) {
  const theme = useTheme();
  const router = useRouter();
  const sp = useSearchParams();

  const { projectId: ctxProjectId, setStudioState } = useStudio();
  const [resolvedId, setResolvedId] = useState<string | null>(projectId || ctxProjectId || null);
  useEffect(() => {
    if (!resolvedId) {
       setResolvedId(sp?.get('projectId') || ctxProjectId || null);
    }
  }, [projectId, sp, resolvedId, ctxProjectId]);

  const [activeCat, setActiveCat] = useState<IntegrationCategory>("Payments");
  const [selectedId, setSelectedId] = useState<string>("stripe");
  const [configs, setConfigs] = useState<Record<string, IntegrationConfig>>({});
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<'success'|'error'|null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadedVersion, setLoadedVersion] = useState<number | null>(null);

  const visibleCatalog = useMemo(() => CATALOG.filter(c => !WALLET_CENTRIC_IDS.has(c.id)), []);
  const providers = useMemo(() => visibleCatalog.filter(c => c.category === activeCat), [visibleCatalog, activeCat]);
  
  // Safe Default Initialization
  const activeConfig = useMemo(() => {
    return configs[selectedId] || { ...DEFAULT_CONFIG };
  }, [configs, selectedId]);
  
  const activeDef = useMemo(() => visibleCatalog.find(c => c.id === selectedId), [visibleCatalog, selectedId]);

  useEffect(() => {
    (async () => {
      if (!resolvedId) { setLoading(false); return; }
      try {
        const response = await apiGetProject(resolvedId);
        const project = response.project;
        setLoadedVersion(Number(project?.blueprintVersion ?? 0));
        const blueprint = JSON.parse(project?.blueprintJson || '{}') as { integrations?: Array<{ providerId: string; enabled?: boolean; environment?: string }> };
        if (Array.isArray(blueprint.integrations)) {
          const restored: Record<string, IntegrationConfig> = {};
          for (const item of blueprint.integrations) {
            restored[item.providerId] = { enabled: item.enabled === true, environment: item.environment === 'live' ? 'prod' : 'dev', credentials: {} };
          }
          setConfigs(restored);
        }
      } catch (e) { setSaveError(e instanceof Error ? e.message : String(e)); }
      finally { setLoading(false); }
    })();
  }, [resolvedId]);

  const updateConfig = (patch: Partial<IntegrationConfig>) => {
    setConfigs(prev => {
      const existing = prev[selectedId] || DEFAULT_CONFIG;
      return {
        ...prev,
        [selectedId]: { ...existing, ...patch }
      };
    });
  };

  const updateCred = (key: string, val: string) => {
    setConfigs(prev => {
      const existing = prev[selectedId] || DEFAULT_CONFIG;
      const env = existing.environment || 'dev';
      const envKey = `${env}_${key}`;
      return {
        ...prev,
        [selectedId]: {
          ...existing,
          credentials: { ...(existing.credentials || {}), [envKey]: val }
        }
      };
    });
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const env = activeConfig.environment || 'dev';
      const fieldValues: Record<string, string> = {};
      for (const f of activeDef?.fields || []) {
        fieldValues[f.key] = activeConfig.credentials?.[`${env}_${f.key}`] || '';
      }
      const res = await fetch('/api/integrations/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: selectedId,
          category: activeDef?.category,
          environment: env === 'prod' ? 'live' : 'test',
          credentials: fieldValues,
        }),
      });
      const fieldValid = activeDef?.fields.every(f => {
        const val = fieldValues[f.key];
        return val && (!f.validate || !f.validate(val));
      });
      setTestResult(res.ok && fieldValid ? 'success' : 'error');
    } catch {
      setTestResult('error');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!resolvedId || !loadedVersion) { setSaveError('Load the project before saving integrations.'); return; }
    try {
      const result = await apiSaveIntegrations(resolvedId, configs, loadedVersion);
      setLoadedVersion(result.version);
      setStudioState({ blueprintVersion: result.version, draftSaveError: undefined });
      if (!result.stepMarked) throw new Error('Integrations were saved, but the step marker failed. Try saving again.');
      setSaveError(null);
      if (goNext) goNext();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <Box
      sx={{
        width: '100%',
        minHeight: 'calc(100vh - 64px)',
        bgcolor: 'var(--c-surface)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <StepGuidance
        stepKey="step4"
        title="Integrations"
        subtitle="STEP 5 OF 6"
        description="Connect your application to external services: payment processors, KYC providers, storage, oracles, and more. Each integration adds a pre-built connector to your deployment."
        steps={[
          { first: 'Review available integrations', next: 'Browse the list of supported services like Stripe, Sumsub KYC, Chainlink Oracle, and IPFS.' },
          { first: 'Enable integrations you need', next: 'Toggle on each service and paste the required API keys or credentials.' },
          { first: 'Configure webhooks', next: 'Set a webhook endpoint URL if you need to receive real-time events from the integration.' },
        ]}
        tip="Only enable integrations your app actually uses. Each enabled integration adds to your deployment footprint and monthly costs."
      />

      {/* Stitch Screen 14 Header */}
      <Box
        sx={{
          bgcolor: 'var(--c-surface-lowest)',
          borderBottom: '1px solid var(--c-outline-variant)',
          px: { xs: 2, md: 3 },
          py: 2.5,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <Box>
          <Typography variant="h5" fontWeight={700} sx={{ color: 'var(--c-on-surface)', letterSpacing: '-0.2px' }}>
            Step 5: Integrations ({visibleCatalog.length} Providers)
          </Typography>
          <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>
            Connect enterprise payments, identity, storage, and webhooks without wallet complexity.
          </Typography>
        </Box>
        <Button
          variant="outlined"
          onClick={() => setIsHelpOpen(true)}
          sx={{
            borderRadius: 2,
            textTransform: 'none',
            fontWeight: 600,
            borderColor: 'var(--c-outline-variant)',
            color: 'var(--c-on-surface)',
          }}
        >
          Setup Guide
        </Button>
      </Box>

      {saveError && <Alert severity="error" sx={{ mx: 3, mt: 2 }}>{saveError}</Alert>}

      {/* Three-Pane Stitch Layout: Categories | Providers | Config */}
      <Box
        sx={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: '240px 320px 1fr' },
        }}
      >
        {/* Pane 1: 7 Categories with counts */}
        <Box
          sx={{
            bgcolor: 'var(--c-surface-lowest)',
            borderBottom: { xs: '1px solid var(--c-outline-variant)', lg: 'none' },
            borderRight: { lg: '1px solid var(--c-outline-variant)' },
            p: 2,
            display: 'flex',
            flexDirection: 'column',
            gap: 0.5,
          }}
        >
          <Typography variant="caption" fontWeight={700} sx={{ px: 1, pb: 0.75, color: 'var(--c-on-surface-variant)' }}>
            Categories (7)
          </Typography>
          {(["Payments", "Auth", "Communication", "Storage", "Data", "Analytics", "Webhooks"] as IntegrationCategory[]).map((cat) => {
            const count = visibleCatalog.filter((c) => c.category === cat).length;
            const active = activeCat === cat;
            return (
              <Button
                key={cat}
                onClick={() => {
                  setActiveCat(cat);
                  const first = visibleCatalog.find((c) => c.category === cat);
                  if (first) setSelectedId(first.id);
                }}
                sx={{
                  justifyContent: 'space-between',
                  px: 1.5,
                  py: 1,
                  borderRadius: 1.5,
                  textTransform: 'none',
                  fontWeight: 600,
                  fontSize: '0.8125rem',
                  bgcolor: active ? 'var(--c-primary)' : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--c-on-surface)',
                  '&:hover': {
                    bgcolor: active ? 'var(--c-primary)' : 'var(--c-surface-container)',
                  },
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1}>
                  {getIcon(cat)}
                  <span>{cat}</span>
                </Stack>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>{count}</span>
              </Button>
            );
          })}
        </Box>

        {/* Pane 2: Provider List */}
        <Box
          sx={{
            borderBottom: { xs: '1px solid var(--c-outline-variant)', lg: 'none' },
            borderRight: { lg: '1px solid var(--c-outline-variant)' },
            p: 2,
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
            overflowY: 'auto',
          }}
        >
          <Typography variant="caption" fontWeight={700} sx={{ color: 'var(--c-on-surface-variant)', px: 0.5 }}>
            {activeCat} Providers
          </Typography>
          {providers.map((p) => {
            const isEnabled = configs[p.id]?.enabled;
            const selected = selectedId === p.id;
            return (
              <Paper
                key={p.id}
                variant="outlined"
                onClick={() => setSelectedId(p.id)}
                sx={{
                  p: 1.5,
                  borderRadius: 2,
                  cursor: 'pointer',
                  bgcolor: 'var(--c-surface-lowest)',
                  borderWidth: selected ? 2 : 1,
                  borderColor: selected ? 'var(--c-primary)' : 'var(--c-outline-variant)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  '&:hover': {
                    bgcolor: 'var(--c-surface-low)',
                  },
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1.5} sx={{ minWidth: 0 }}>
                  <Box
                    sx={{
                      width: 32,
                      height: 32,
                      borderRadius: 1.5,
                      flexShrink: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: '0.875rem',
                      bgcolor: selected ? '#004AAD' : 'var(--c-surface-container)',
                      color: selected ? '#FFFFFF' : 'var(--c-on-surface)',
                    }}
                  >
                    {p.name.charAt(0).toUpperCase()}
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={700} noWrap sx={{ color: 'var(--c-on-surface)' }}>
                      {p.name}
                    </Typography>
                    <Typography
                      variant="caption"
                      fontWeight={600}
                      sx={{ color: isEnabled ? '#0C4300' : 'var(--c-on-surface-variant)' }}
                    >
                      {isEnabled ? 'Connected' : 'Available'}
                    </Typography>
                  </Box>
                </Stack>
                {selected && <ArrowForwardIcon fontSize="small" sx={{ color: 'var(--c-primary)', flexShrink: 0 }} />}
              </Paper>
            );
          })}
        </Box>

        {/* Pane 3: Enable / Environment / Credential Form */}
        <Box sx={{ p: { xs: 2, md: 4 }, overflowY: 'auto' }}>
          {activeDef && (
            <Fade in key={activeDef.id}>
              <Box sx={{ maxWidth: 640, display: 'flex', flexDirection: 'column', gap: 3 }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2}>
                  <Box>
                    <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
                      {activeDef.name} Configuration
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>
                      {activeDef.description}
                    </Typography>
                  </Box>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={activeConfig.enabled}
                        onChange={(e) => updateConfig({ enabled: e.target.checked })}
                      />
                    }
                    label={<Typography variant="body2" fontWeight={700}>Enabled</Typography>}
                  />
                </Stack>

                <Paper
                  variant="outlined"
                  sx={{
                    p: 3,
                    borderRadius: 3,
                    bgcolor: 'var(--c-surface-lowest)',
                    borderColor: 'var(--c-outline-variant)',
                    opacity: activeConfig.enabled ? 1 : 0.65,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2.5,
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
                    <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, minWidth: 220 }}>
                      <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                        Environment
                      </Typography>
                      <Box
                        component="select"
                        value={activeConfig.environment}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                          updateConfig({ environment: e.target.value as 'dev' | 'prod' })
                        }
                        sx={{
                          borderRadius: 1.5,
                          border: '1px solid var(--c-outline-variant)',
                          bgcolor: 'var(--c-surface-lowest)',
                          color: 'var(--c-on-surface)',
                          px: 1.5,
                          py: 1,
                          fontSize: '0.875rem',
                          outline: 'none',
                        }}
                      >
                        <option value="dev">Sandbox (Test)</option>
                        <option value="prod">Production (Live)</option>
                      </Box>
                    </Box>

                    {activeDef.docsUrl && (
                      <Link
                        href={activeDef.docsUrl}
                        target="_blank"
                        underline="hover"
                        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: 13, fontWeight: 600 }}
                      >
                        Documentation <OpenInNewIcon sx={{ fontSize: 14 }} />
                      </Link>
                    )}
                  </Stack>

                  <Divider />

                  <Stack spacing={2.5}>
                    {activeDef.fields.map((field) => {
                      const envKey = `${activeConfig.environment || 'dev'}_${field.key}`;
                      const val = activeConfig.credentials?.[envKey] ?? '';
                      const error = val && field.validate ? field.validate(val) : null;

                      return (
                        <IntegrationFieldRow
                          key={field.key}
                          field={field}
                          value={val}
                          onChange={(v) => updateCred(field.key, v)}
                          error={error}
                          docsUrl={activeDef.docsUrl}
                        />
                      );
                    })}
                  </Stack>

                  <Stack direction="row" alignItems="center" gap={2} pt={1}>
                    <Button
                      variant="contained"
                      startIcon={testing ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon />}
                      onClick={handleTest}
                      disabled={testing}
                      sx={{ borderRadius: 2, px: 2.5, textTransform: 'none', fontWeight: 700 }}
                    >
                      Test Connection
                    </Button>

                    {testResult === 'success' && (
                      <Typography variant="caption" fontWeight={700} sx={{ color: '#0C4300' }}>
                        Connected Successfully (200 OK)
                      </Typography>
                    )}
                    {testResult === 'error' && (
                      <Typography variant="caption" fontWeight={700} color="error">
                        Connection Failed
                      </Typography>
                    )}
                  </Stack>
                </Paper>
              </Box>
            </Fade>
          )}
        </Box>
      </Box>

      {/* Docked Stitch Footer */}
      <Box
        sx={{
          bgcolor: 'var(--c-surface-lowest)',
          borderTop: '1px solid var(--c-outline-variant)',
          px: { xs: 2, md: 3 },
          py: 1.5,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <Button
          variant="outlined"
          startIcon={<ArrowBackIcon />}
          onClick={goPrev ? goPrev : () => router.back()}
          sx={{
            borderRadius: 2,
            textTransform: 'none',
            fontWeight: 600,
            borderColor: 'var(--c-outline-variant)',
            color: 'var(--c-on-surface)',
          }}
        >
          Back
        </Button>
        <Button
          variant="contained"
          onClick={handleSave}
          endIcon={<ArrowForwardIcon />}
          sx={{ borderRadius: 2, px: 3, textTransform: 'none', fontWeight: 700 }}
        >
          Save &amp; Next
        </Button>
      </Box>

       {/* Help Dialog */}
       <Dialog open={isHelpOpen} onClose={() => setIsHelpOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 4, bgcolor: 'background.paper', color: 'text.primary' } }}>
          <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', p: 3 }}>
             <Typography variant="h6" fontWeight={800}>Integrations Guide</Typography>
             <IconButton onClick={() => setIsHelpOpen(false)}><CloseIcon /></IconButton>
          </DialogTitle>
          <DialogContent dividers sx={{ p: 4 }}>
             <Typography variant="body1" paragraph>
                Connect your application to external services.
             </Typography>
             <Typography variant="body2" color="text.secondary">
                • <b>Dev vs Prod:</b> Use 'Test Mode' keys for local development. Switch to 'Live Mode' before deploying.<br/>
                • <b>Webhooks:</b> Ensure your webhook secret matches what is in your provider dashboard to verify signatures.<br/>
                • <b>Validation:</b> Use the 'Test Connection' button to verify your API keys are active and have correct permissions.
             </Typography>
          </DialogContent>
       </Dialog>

    </Box>
  );
}
