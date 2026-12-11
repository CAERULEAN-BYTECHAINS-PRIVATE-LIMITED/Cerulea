// deployment-manifest-engine.ts
// Unified 12-group Deployment Manifest dataset, 3 views (Summary, Atomic, Comparison),
// Intent Reconciliation, Gap Detection, Source Links, and Word + JSON Export (STU-107 - STU-123).

export interface ManifestLineItem {
  id: string;
  title: string;
  detail: string;
  sourceStep: number;
  sourceScreen: string;
  sourceItem: string;
  meta?: Record<string, unknown>;
}

export interface ManifestGroup {
  key:
    | 'data'
    | 'actions'
    | 'workflows'
    | 'rules'
    | 'permissions'
    | 'interfaces'
    | 'integration'
    | 'chain'
    | 'infrastructure'
    | 'security'
    | 'modules'
    | 'cost';
  label: string;
  items: ManifestLineItem[];
}

export interface ManifestDiffItem {
  kind: 'added' | 'removed' | 'changed';
  group: string;
  title: string;
  before?: string;
  after?: string;
}

export interface IntentFlag {
  id: string;
  severity: 'warning' | 'info';
  message: string;
  missingElement: string;
}

export interface ModuleGapItem {
  moduleId: string;
  name: string;
  reason: string;
}

export interface UnifiedDeploymentManifest {
  blueprintHash: string;
  projectName: string;
  intentGoal: string;
  generatedAt: string;
  summaryCounts: Record<string, number>;
  groups: ManifestGroup[];
  gaps: ModuleGapItem[];
}

const RECOMMENDED_MODULE_RULES: Array<{
  moduleId: string;
  name: string;
  triggerKeywords: string[];
  reason: string;
}> = [
  {
    moduleId: 'mod-audit-trail',
    name: 'Immutable Audit Trail',
    triggerKeywords: ['compliance', 'audit', 'finance', 'health', 'government', 'record'],
    reason: 'Recommended for regulated workloads requiring tamper-evident audit logs.',
  },
  {
    moduleId: 'mod-dpdp-consent',
    name: 'Consent & Retention Manager',
    triggerKeywords: ['user', 'patient', 'customer', 'citizen', 'kyc', 'profile'],
    reason: 'Recommended whenever personal data collections are present to enforce consent and erasure.',
  },
  {
    moduleId: 'mod-role-rbac',
    name: 'Multi-Role Access Control',
    triggerKeywords: ['approval', 'admin', 'team', 'organisation', 'workflow'],
    reason: 'Recommended for multi-actor workflows requiring role-scoped permissions.',
  },
  {
    moduleId: 'mod-fiat-billing',
    name: 'Fiat Billing & Subscriptions',
    triggerKeywords: ['subscription', 'invoice', 'payment', 'tier', 'billing'],
    reason: 'Recommended for commercial applications charging recurring or usage fees.',
  },
];

export function buildUnifiedManifest(params: {
  blueprint?: Record<string, any> | null;
  compiledManifest?: Record<string, any> | null;
  deploymentRecord?: Record<string, any> | null;
  blueprintHash?: string | null;
  projectName?: string;
  intentGoal?: string;
  selectedModules?: string[];
  pricedCost?: { monthlyUsd?: number; oneTimeUsd?: number; tier?: string; storageGb?: number; nodeCount?: number } | null;
}): UnifiedDeploymentManifest {
  const bp = params.blueprint || {};
  const dep = params.deploymentRecord || {};
  const collections: any[] = Array.isArray(bp.collections) ? bp.collections : [];
  const actions: any[] = Array.isArray(bp.actions) ? bp.actions : [];
  const workflows: any[] = Array.isArray(bp.workflows) ? bp.workflows : [];
  const rules: any[] = Array.isArray(bp.rules) ? bp.rules : [];
  const permissions: any[] = Array.isArray(bp.permissions) ? bp.permissions : [];
  const identities: any[] = Array.isArray(bp.identities) ? bp.identities : [];
  const viewsObj = bp.views && typeof bp.views === 'object' ? bp.views : {};
  const pages: any[] = Array.isArray(viewsObj.pages) ? viewsObj.pages : Array.isArray(bp.views) ? bp.views : [];
  const integrations: any[] = Array.isArray(bp.integrations) ? bp.integrations : [];
  const gov = bp.governance && typeof bp.governance === 'object' ? bp.governance : {};
  const chain = bp.chain && typeof bp.chain === 'object' ? bp.chain : {};
  const security = bp.security && typeof bp.security === 'object' ? bp.security : {};
  const installedModules = Array.isArray(params.selectedModules)
    ? params.selectedModules
    : Array.isArray(bp.modules)
    ? bp.modules
    : [];

  // 1. Data (STU-108)
  const dataItems: ManifestLineItem[] = collections.map((c, idx) => {
    const fields = Array.isArray(c.fields) ? c.fields : [];
    const fieldSummary = fields
      .map((f: any) => `${f.name}:${f.kind || 'text'}${f.required ? '*' : ''}${f.default !== undefined ? `=${String(f.default)}` : ''}`)
      .join(', ');
    return {
      id: `data_${c.name || idx}`,
      title: `Collection: ${c.name || `Collection ${idx + 1}`}`,
      detail: `Privacy: ${c.privacyClass || 'open'} | Storage: ${c.storageClass || 'primary'} | Indexes: ${(c.indexes || []).length} | Relations: ${(c.relationships || []).length} | Fields: ${fieldSummary || 'none'}`,
      sourceStep: 2,
      sourceScreen: 'Data Model',
      sourceItem: String(c.name || idx),
    };
  });

  // 2. Actions (STU-109, AMF-008): strictly sourced from canonical compiler output (no non-derived fallback)
  const compiledActions: any[] = Array.isArray(params.compiledManifest?.accessManifests)
    ? params.compiledManifest!.accessManifests
    : Array.isArray(params.compiledManifest?.groups?.actions)
      ? params.compiledManifest!.groups.actions
      : Array.isArray(params.compiledManifest?.deploymentManifest?.groups?.actions)
        ? params.compiledManifest!.deploymentManifest.groups.actions
        : [];
  const formatAccess = (list: any[]) =>
    list.length > 0
      ? list.map((e) => (typeof e === 'string' ? e : `${e.collection} (${e.span || 'exact'})`)).join(', ')
      : 'none';
  const CLASS_THRESHOLD_PCT: Record<string, number> = {
    routine: 51,
    financial: 67,
    structural: 80,
    constitutional: 90,
  };
  const actionsByName = new Map<string, any>(
    actions.map((act: any) => [String(act?.name || ''), act]),
  );
  const actionItems: ManifestLineItem[] = compiledActions.map((a: any, idx: number) => {
    const actionName = String(a.action || a.name || `Action ${idx + 1}`);
    const rawAct = actionsByName.get(actionName) || a;
    const txClass = String(a.transactionClass || 'routine');
    const threshold = rawAct?.thresholdPercent ?? CLASS_THRESHOLD_PCT[txClass] ?? 51;
    const reads = Array.isArray(a.reads) ? a.reads : [];
    const writes = Array.isArray(a.writes) ? a.writes : [];

    const paramList = Array.isArray(rawAct?.params)
      ? rawAct.params.map((p: any) => (typeof p === 'string' ? p : `${p.name || 'param'}:${p.type || p.ty || 'any'}`))
      : [];
    const preconditionList = Array.isArray(rawAct?.preconditions)
      ? rawAct.preconditions.map((pr: any) => (typeof pr === 'string' ? pr : String(pr.name || pr.id || pr.rule || 'rule')))
      : [];
    const rawEffects = Array.isArray(rawAct?.effects) ? rawAct.effects : [];
    const effectList = rawEffects.map((e: any) =>
      typeof e === 'string' ? e : `${e.kind || e.op || 'effect'}(${e.collection || e.event || e.block || ''})`,
    );
    const derivedEmits = rawEffects
      .filter((e: any) => e && typeof e === 'object' && String(e.kind || e.op || '').toLowerCase() === 'emit' && e.event)
      .map((e: any) => String(e.event));
    const explicitEmits = Array.isArray(rawAct?.emits) ? rawAct.emits.map(String) : [];
    const eventList = Array.from(new Set([...explicitEmits, ...derivedEmits]));
    const roleList = Array.isArray(rawAct?.roles) ? rawAct.roles.map(String) : [];

    return {
      id: `act_${actionName || idx}`,
      title: `Action: ${actionName}`,
      detail: [
        `Class: ${txClass} (${threshold}%)`,
        `Reads: ${formatAccess(reads)}`,
        `Writes: ${formatAccess(writes)}`,
        `Params: ${paramList.length > 0 ? paramList.join(', ') : 'none'}`,
        `Preconditions: ${preconditionList.length > 0 ? preconditionList.join(', ') : 'none'}`,
        `Effects: ${effectList.length > 0 ? effectList.join(', ') : 'none'}`,
        `Events: ${eventList.length > 0 ? eventList.join(', ') : 'none'}`,
        `Roles: ${roleList.length > 0 ? roleList.join(', ') : 'none'}`,
      ].join(' | '),
      sourceStep: 2,
      sourceScreen: 'Logic',
      sourceItem: actionName,
    };
  });

  // 3. Workflows (STU-110)
  const workflowItems: ManifestLineItem[] = workflows.map((w, idx) => ({
    id: `wf_${w.id || w.name || idx}`,
    title: `Workflow: ${w.name || `Workflow ${idx + 1}`}`,
    detail: `States: ${(w.states || []).length} | Transitions: ${(w.transitions || []).length} | Guards: ${(w.guards || []).length} | Timers/Deadlines: ${(w.timers || []).length}`,
    sourceStep: 2,
    sourceScreen: 'Workflows',
    sourceItem: String(w.name || idx),
  }));

  // 4. Rules (STU-111)
  const ruleItems: ManifestLineItem[] = rules.map((r, idx) => ({
    id: `rule_${r.id || idx}`,
    title: `Rule: ${r.name || r.when || `Rule ${idx + 1}`}`,
    detail: `Plain: "${r.why || r.plainSentence || 'Enforces domain invariant'}" | Formal: ${r.formal || r.then || r.condition || 'true'}`,
    sourceStep: 2,
    sourceScreen: 'Logic',
    sourceItem: String(r.id || idx),
  }));

  // 5. Permissions (STU-112)
  const permissionItems: ManifestLineItem[] = permissions.map((p, idx) => ({
    id: `perm_${idx}`,
    title: `Role ${p.role || 'owner'} → ${p.collection || p.resource || '*'}`,
    detail: `Capabilities: ${(p.capabilities || [p.action || 'read']).join(', ')} | Field limits: ${p.fieldLimit || 'all'} | Row filter: ${p.rowFilter || 'none'}`,
    sourceStep: 2,
    sourceScreen: 'Access & Roles',
    sourceItem: `${p.role || 'owner'}:${p.collection || idx}`,
  }));

  // 6. Interfaces (STU-113)
  const interfaceItems: ManifestLineItem[] = pages.map((p, idx) => ({
    id: `ui_${p.id || idx}`,
    title: `Screen: ${p.name || p.id}`,
    detail: `Bound elements: ${(viewsObj.elementsByPage?.[p.id] || []).length} | Allowed roles: ${(p.allowedRoles || ['owner', 'admin']).join(', ')}`,
    sourceStep: 5,
    sourceScreen: 'Interface Builder',
    sourceItem: String(p.id || p.name),
  }));

  // 7. Integration (STU-114)
  const integrationItems: ManifestLineItem[] = [
    ...collections.map((c, idx) => ({
      id: `ep_${c.name || idx}`,
      title: `GET /api/v1/records/${String(c.name || idx).toLowerCase()}`,
      detail: `Visibility: ${c.permissions?.read === 'public' ? 'public' : 'authenticated'} | Params: limit, offset | Response: 200 JSON`,
      sourceStep: 2,
      sourceScreen: 'API Schema',
      sourceItem: String(c.name || idx),
    })),
    ...integrations.map((intg, idx) => ({
      id: `int_${intg.id || idx}`,
      title: `Integration: ${intg.name || intg.provider || `Provider ${idx + 1}`}`,
      detail: `Category: ${intg.category || 'Webhooks'} | Mode: ${intg.environment || 'test'}`,
      sourceStep: 4,
      sourceScreen: 'Integrations',
      sourceItem: String(intg.name || idx),
    })),
  ];

  // 8. Chain (STU-115)
  const chainItems: ManifestLineItem[] = [
    {
      id: 'chain_consensus',
      title: `Consensus Profile: ${gov.profile || 'Balanced Governance'}`,
      detail: `Thresholds: Routine 51% / Financial 67% / Structural 80% / Constitutional 90% | Constitutional delay: ${gov.constitutionalDelayBlocks ?? 100} blocks | Upgrade authority: ${chain.upgradeAuthority || 'Governance Council'}`,
      sourceStep: 3,
      sourceScreen: 'Governance & Policies',
      sourceItem: 'consensus_profile',
    },
    {
      id: 'chain_validators',
      title: 'Validator Set',
      detail: `Validators: ${Array.isArray(chain.validators) ? chain.validators.join(', ') : 'Active node committee'}`,
      sourceStep: 3,
      sourceScreen: 'Governance & Policies',
      sourceItem: 'validators',
    },
  ];

  // 9. Infrastructure (STU-116 - no fixed defaults)
  const infraItems: ManifestLineItem[] = [
    {
      id: 'infra_record',
      title: 'Deployment Target & Topology',
      detail: `Target: ${dep.target || 'Not recorded'} | Nodes: ${dep.nodeCount ?? 'Not recorded'} | Storage: ${dep.storage || 'Not recorded'} | Domain: ${dep.domain || 'Not recorded'} | Certificate: ${dep.certificateSerial || 'Not recorded'} | Backup: ${dep.backupSchedule || 'Not recorded'}`,
      sourceStep: 6,
      sourceScreen: 'Verify & Deploy',
      sourceItem: String(dep.id || 'deployment'),
    },
  ];

  // 10. Security (STU-117)
  const securityItems: ManifestLineItem[] = [
    {
      id: 'sec_posture',
      title: 'Encryption, Custody & Compliance Scope',
      detail: `Encrypted collections: ${collections.filter((c) => c.privacyClass === 'encrypted' || c.privacyClass === 'hash-only').length} | Key custody: ${security.keyCustody || 'Cerulea HSM / Server-managed'} | Auth: ${security.authRequirement || 'Session + 2FA'} | Retention: ${security.retention || 'Per-collection policy'} | Residency: ${security.residency || 'Workspace region'}`,
      sourceStep: 3,
      sourceScreen: 'Compliance',
      sourceItem: 'security_posture',
    },
  ];

  // 11. Modules (STU-118)
  const moduleItems: ManifestLineItem[] = installedModules.map((m: any, idx: number) => {
    const modName = typeof m === 'string' ? m : m.name || m.id;
    const outcome = typeof m === 'object' && m.outcome ? m.outcome : 'Selected in Step 1';
    const linkType = typeof m === 'object' && m.linkType ? m.linkType : 'module-dependency';
    return {
      id: `mod_${modName}_${idx}`,
      title: `Module: ${modName}`,
      detail: `Outcome: ${outcome} | Link type: ${linkType}`,
      sourceStep: 0,
      sourceScreen: 'Intent & Modules',
      sourceItem: String(modName),
    };
  });

  // 12. Cost (STU-119)
  const hasCost = params.pricedCost && (params.pricedCost.monthlyUsd !== undefined || params.pricedCost.oneTimeUsd !== undefined);
  const costItems: ManifestLineItem[] = [
    {
      id: 'cost_summary',
      title: 'Catalogue Pricing Estimate',
      detail: hasCost
        ? `Tier: ${params.pricedCost?.tier || 'Standard'} | Monthly: $${params.pricedCost?.monthlyUsd ?? 0}/mo | One-time: $${params.pricedCost?.oneTimeUsd ?? 0} | Storage: ${params.pricedCost?.storageGb ?? 0} GB | Nodes: ${params.pricedCost?.nodeCount ?? 1}`
        : 'No figure yet',
      sourceStep: 3,
      sourceScreen: 'Revenue & Economics',
      sourceItem: 'cost_estimate',
    },
  ];

  const groups: ManifestGroup[] = [
    { key: 'data', label: 'Data', items: dataItems },
    { key: 'actions', label: 'Actions', items: actionItems },
    { key: 'workflows', label: 'Workflows', items: workflowItems },
    { key: 'rules', label: 'Rules', items: ruleItems },
    { key: 'permissions', label: 'Permissions', items: permissionItems },
    { key: 'interfaces', label: 'Interfaces', items: interfaceItems },
    { key: 'integration', label: 'Integration', items: integrationItems },
    { key: 'chain', label: 'Chain', items: chainItems },
    { key: 'infrastructure', label: 'Infrastructure', items: infraItems },
    { key: 'security', label: 'Security', items: securityItems },
    { key: 'modules', label: 'Modules', items: moduleItems },
    { key: 'cost', label: 'Cost', items: costItems },
  ];

  // Gap detection (STU-121)
  const installedSet = new Set(installedModules.map((m: any) => String(typeof m === 'string' ? m : m.id || m.name).toLowerCase()));
  const corpus = `${params.intentGoal || ''} ${collections.map((c) => c.name).join(' ')} ${workflows.map((w) => w.name).join(' ')}`.toLowerCase();
  const gaps: ModuleGapItem[] = RECOMMENDED_MODULE_RULES.filter(
    (r) => !installedSet.has(r.moduleId.toLowerCase()) && !installedSet.has(r.name.toLowerCase()) && r.triggerKeywords.some((kw) => corpus.includes(kw)),
  ).map((r) => ({ moduleId: r.moduleId, name: r.name, reason: r.reason }));

  return {
    blueprintHash: params.blueprintHash || 'draft',
    projectName: params.projectName || bp.meta?.name || 'Cerulea Application',
    intentGoal: params.intentGoal || '',
    generatedAt: new Date().toISOString(),
    summaryCounts: {
      collections: dataItems.length,
      actions: actionItems.length,
      workflows: workflowItems.length,
      rules: ruleItems.length,
      permissions: permissionItems.length,
      identities: identities.length,
      interfaces: interfaceItems.length,
      integrations: integrationItems.length,
      modules: moduleItems.length,
    },
    groups,
    gaps,
  };
}

export function compareManifests(
  current: UnifiedDeploymentManifest,
  previous: UnifiedDeploymentManifest | null,
): ManifestDiffItem[] {
  if (!previous) return [];
  const diffs: ManifestDiffItem[] = [];

  const prevMap = new Map<string, { group: string; item: ManifestLineItem }>();
  for (const g of previous.groups) {
    for (const item of g.items) prevMap.set(`${g.key}:${item.id}`, { group: g.label, item });
  }

  const currKeys = new Set<string>();
  for (const g of current.groups) {
    for (const item of g.items) {
      const k = `${g.key}:${item.id}`;
      currKeys.add(k);
      const old = prevMap.get(k);
      if (!old) {
        diffs.push({ kind: 'added', group: g.label, title: item.title, after: item.detail });
      } else if (old.item.detail !== item.detail || old.item.title !== item.title) {
        diffs.push({ kind: 'changed', group: g.label, title: item.title, before: old.item.detail, after: item.detail });
      }
    }
  }

  for (const [k, prev] of prevMap.entries()) {
    if (!currKeys.has(k)) {
      diffs.push({ kind: 'removed', group: prev.group, title: prev.item.title, before: prev.item.detail });
    }
  }

  return diffs;
}

export async function runIntentReconciliation(manifest: UnifiedDeploymentManifest): Promise<IntentFlag[]> {
  const goal = manifest.intentGoal.trim();
  if (!goal) {
    return [
      {
        id: 'intent_no_goal',
        severity: 'info',
        missingElement: 'Initial intent statement',
        message: 'No plain-language goal was recorded in Step 1; intent reconciliation skipped.',
      },
    ];
  }

  try {
    const res = await fetch('/api/ceruleai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: `Reconcile this Deployment Manifest against the user's stated goal "${goal}". Summary counts: ${JSON.stringify(manifest.summaryCounts)}. List anything that appears absent.`,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.reply) {
        return [
          {
            id: 'intent_ai_check',
            severity: manifest.summaryCounts.collections === 0 ? 'warning' : 'info',
            missingElement: 'Cerulea Intelligence Reconciliation',
            message: String(data.reply),
          },
        ];
      }
    }
  } catch {
    // fallback to deterministic reconciliation below
  }

  const flags: IntentFlag[] = [];
  if (manifest.summaryCounts.collections === 0) {
    flags.push({
      id: 'intent_missing_data',
      severity: 'warning',
      missingElement: 'Data Collections',
      message: `Goal "${goal}" implies persisted records, but 0 collections are defined.`,
    });
  }
  if (goal.toLowerCase().includes('approv') && manifest.summaryCounts.workflows === 0) {
    flags.push({
      id: 'intent_missing_workflow',
      severity: 'warning',
      missingElement: 'Approval Workflow',
      message: 'Goal mentions approvals, but no workflow with guarded transitions is present.',
    });
  }
  if (flags.length === 0) {
    flags.push({
      id: 'intent_aligned',
      severity: 'info',
      missingElement: 'None',
      message: `Manifest aligns with stated goal "${goal}".`,
    });
  }
  return flags;
}

export function exportManifestWordAndData(manifest: UnifiedDeploymentManifest): void {
  const slug = manifest.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const groupsHtml = manifest.groups
    .map(
      (g) =>
        `<h2>${g.label} (${g.items.length})</h2>` +
        (g.items.length === 0
          ? '<p><em>No items recorded.</em></p>'
          : `<ul>${g.items.map((i) => `<li><b>${i.title}</b> — ${i.detail} <i>[Source: ${i.sourceScreen} / ${i.sourceItem}]</i></li>`).join('')}</ul>`),
    )
    .join('');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${manifest.projectName} — Deployment Manifest</title><style>body{font-family:Calibri,Arial,sans-serif;color:#111;line-height:1.5;}h1{color:#004AAD;border-bottom:2px solid #004AAD;padding-bottom:6px;}h2{color:#1f2937;margin-top:20px;}</style></head><body><h1>${manifest.projectName} — Cerulea Deployment Manifest</h1><p><b>Blueprint Hash:</b> ${manifest.blueprintHash} | <b>Generated:</b> ${manifest.generatedAt}</p><p><b>Stated Goal:</b> ${manifest.intentGoal || 'Not specified'}</p>${groupsHtml}</body></html>`;

  const docBlob = new Blob([html], { type: 'application/msword' });
  const docUrl = URL.createObjectURL(docBlob);
  const a1 = document.createElement('a');
  a1.href = docUrl;
  a1.download = `${slug}-deployment-manifest.doc`;
  a1.click();
  URL.revokeObjectURL(docUrl);

  const jsonBlob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
  const jsonUrl = URL.createObjectURL(jsonBlob);
  const a2 = document.createElement('a');
  a2.href = jsonUrl;
  a2.download = `${slug}-deployment-manifest.json`;
  a2.click();
  URL.revokeObjectURL(jsonUrl);
}
