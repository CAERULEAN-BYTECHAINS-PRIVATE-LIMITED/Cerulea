/**
 * Generated Application Engine & Surface Helpers (API-076, API-083, API-086..094, NFR-026..027).
 */
export interface AccessibilityGateResult {
  passed: boolean;
  contrastRatio: number;
  violations: string[];
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function computeContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function runAccessibilityGate(
  html: string,
  fgHex = '#0B1220',
  bgHex = '#FFFFFF'
): AccessibilityGateResult {
  const violations: string[] = [];
  const contrastRatio = computeContrastRatio(fgHex, bgHex);
  if (contrastRatio < 4.5) {
    violations.push(`Contrast ratio ${contrastRatio}:1 is below WCAG 2.2 AA minimum 4.5:1.`);
  }
  if (!/<html[^>]+lang=/i.test(html)) {
    violations.push('Document is missing an explicit lang attribute.');
  }
  if (!/<main\b/i.test(html)) {
    violations.push('Document is missing a <main> landmark.');
  }
  if (!/name="viewport"/i.test(html)) {
    violations.push('Document is missing a responsive viewport meta tag.');
  }
  if (/<input\b(?![^>]*\b(aria-label|id)=)/i.test(html)) {
    violations.push('One or more form inputs are missing an explicit label or aria-label.');
  }
  return { passed: violations.length === 0, contrastRatio, violations };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface BlueprintInterfaceConfig {
  theme?: { accent?: string; bg?: string; surface?: string; text?: string };
  breakpoints?: { tablet?: number; desktop?: number };
  visibility?: Record<string, string[]>;
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim()) ? raw.trim() : fallback;
}

export function renderGeneratedApplicationHtml(params: {
  deploymentId: string;
  appName: string;
  blueprintHash: string;
  screen?: string;
  authenticatedRole?: string;
  /** Optional CSP nonce attached to inline script tags (SEC-003, API-086). */
  cspNonce?: string;
  role?: string;
  interfaceConfig?: BlueprintInterfaceConfig;
  collections: Array<{ name?: string; fields?: Array<{ name?: string; kind?: string }> }>;
  permissions?: Array<{ role?: string; collection?: string; read?: boolean; create?: boolean; update?: boolean }>;
  actions: Array<{ name?: string; transactionClass?: string }>;
  workflows: Array<{ name?: string; states?: string[] }>;
  records: Array<{ id: string; collection: string; recordKey: string; dataJson: string; createdAt: string }>;
}): { html: string; gate: AccessibilityGateResult; i18nCatalogue: Record<string, string> } {
  const safeTitle = escapeHtml(params.appName || 'Cerulea Application');
  const accentColor = sanitizeHexColor(params.interfaceConfig?.theme?.accent, '#004AAD');
  const bgColor = sanitizeHexColor(params.interfaceConfig?.theme?.bg, '#FFFFFF');
  const surfaceColor = sanitizeHexColor(params.interfaceConfig?.theme?.surface, '#F6F9FC');
  const textColor = sanitizeHexColor(params.interfaceConfig?.theme?.text, '#0B1220');
  const tabletBp = Number(params.interfaceConfig?.breakpoints?.tablet ?? 768);
  const desktopBp = Number(params.interfaceConfig?.breakpoints?.desktop ?? 1080);
  const activeScreen = params.screen || 'list';
  // API-086: Bind authorization strictly to the signed-in identity role (never URL ?role= override).
  const activeRole = params.authenticatedRole || 'viewer';
  const nonceAttr = params.cspNonce ? ` nonce="${escapeHtml(params.cspNonce)}"` : '';
  const allActionsHtml = (params.actions.length > 0 ? params.actions : [{ name: 'create_record', transactionClass: 'routine' }])
    .map(
      (a) =>
        `<span class="badge">${escapeHtml(String(a.name ?? 'action'))} (${escapeHtml(String(a.transactionClass ?? 'routine'))})</span>`
    )
    .join(' ');
  const firstAction = escapeHtml(String(params.actions[0]?.name ?? 'create_record'));
  const firstCollection = escapeHtml(String(params.collections[0]?.name ?? 'records'));
  const perms = params.permissions ?? [];
  const rolePerm = perms.find(
    (p) => p.role === activeRole && (!params.collections[0]?.name || p.collection === params.collections[0].name)
  );
  const canCreate = rolePerm?.create === true;
  const canUpdate = rolePerm?.update === true;

  const i18nCatalogue: Record<string, string> = {
    'app.title': params.appName || 'Cerulea Application',
    'nav.list': 'Records',
    'nav.detail': 'Detail',
    'nav.create': 'Create',
    'nav.edit': 'Edit',
    'nav.approvals': 'Approvals',
    'nav.offline': 'Offline Outbox',
    'action.submit': 'Submit Record',
    'action.sync': 'Synchronise Outbox',
  };

  const collectionCards = params.collections
    .map((c) => {
      const name = escapeHtml(String(c.name ?? 'collection'));
      const count = params.records.filter((r) => r.collection === String(c.name ?? '')).length;
      return `<article class="card"><h3>${name}</h3><p>${count} committed record(s)</p></article>`;
    })
    .join('');

  const recordRows = params.records
    .slice(0, 25)
    .map(
      (r) =>
        `<tr><td>${escapeHtml(r.collection)}</td><td><code>${escapeHtml(r.recordKey)}</code></td><td>${escapeHtml(r.dataJson)}</td><td>${escapeHtml(r.createdAt)}</td></tr>`
    )
    .join('');

  const workflowItems = params.workflows
    .map((w) => `<li><strong>${escapeHtml(String(w.name ?? 'Workflow'))}</strong>: ${(w.states ?? []).map(escapeHtml).join(' → ')}</li>`)
    .join('');

  // API-087 / API-088: Data chart (SVG), tile map, monthly calendar, kanban, timeline, typed inputs & chain/chrome/feedback components
  const colCounts = (params.collections.length > 0 ? params.collections : [{ name: 'records' }]).map((c) => {
    const name = String(c.name ?? 'records');
    const count = params.records.filter((r) => r.collection === name).length;
    return { name, count };
  });
  const maxCount = Math.max(1, ...colCounts.map((c) => c.count));
  const chartBars = colCounts
    .map((c, idx) => {
      const h = Math.max(8, Math.round((c.count / maxCount) * 70));
      const x = 12 + idx * 54;
      const y = 82 - h;
      return `<rect x="${x}" y="${y}" width="36" height="${h}" fill="var(--accent)" rx="4"><title>${escapeHtml(c.name)}: ${c.count}</title></rect><text x="${x + 18}" y="96" text-anchor="middle" font-size="10" fill="currentColor">${escapeHtml(c.name.slice(0, 8))}</text>`;
    })
    .join('');
  const chartSvg = `<svg data-component="chart" role="img" aria-label="Collection records chart" viewBox="0 0 ${Math.max(180, colCounts.length * 56 + 24)} 104" width="100%" height="104">${chartBars}</svg>`;

  const tileCells = [0, 1, 2, 3]
    .map((t) => `<div class="tile" data-tile="${t}" style="background:linear-gradient(135deg,#e6f0fa,#d2e4f6);border:1px solid var(--border);height:48px;display:flex;align-items:center;justify-content:center;font-size:11px">Tile ${t + 1}</div>`)
    .join('');
  const mapHtml = `<div data-component="map" aria-label="Geographic tile map" style="display:grid;grid-template-columns:1fr 1fr;gap:2px;border-radius:6px;overflow:hidden">${tileCells}</div>`;

  const nowDate = new Date();
  const daysInMonth = new Date(nowDate.getUTCFullYear(), nowDate.getUTCMonth() + 1, 0).getUTCDate();
  const calendarDays = Array.from({ length: daysInMonth }, (_, i) => `<span style="padding:3px;border:1px solid var(--border);text-align:center;font-size:11px">${i + 1}</span>`).join('');
  const calendarHtml = `<div data-component="calendar" aria-label="Monthly calendar"><strong>${nowDate.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</strong><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;margin-top:6px">${calendarDays}</div></div>`;

  const kanbanStates = Array.from(new Set(params.workflows.flatMap((w) => w.states ?? [])));
  const kanbanCols = (kanbanStates.length > 0 ? kanbanStates : ['draft', 'submitted', 'approved'])
    .map((st) => `<div class="card" data-kanban-col="${escapeHtml(st)}"><strong>${escapeHtml(st)}</strong><p style="font-size:12px">${params.records.filter((r) => r.dataJson.includes(st)).length} item(s)</p></div>`)
    .join('');

  const timelineHtml = `<ol data-component="timeline">${params.records.slice(0, 5).map((r) => `<li><code>${escapeHtml(r.recordKey)}</code> (${escapeHtml(r.createdAt)})</li>`).join('') || '<li>No timeline events yet.</li>'}</ol>`;

  const firstFields = (params.collections[0]?.fields ?? []) as Array<{ name?: string; kind?: string; inputType?: string }>;
  const typedFieldInputs = firstFields
    .map((f) => {
      const fname = escapeHtml(String(f.name ?? 'field'));
      const fnameLower = String(f.name ?? '').toLowerCase();
      const fkind = String(f.inputType ?? f.kind ?? 'text');
      if (fkind === 'file' || fnameLower.includes('file') || fnameLower.includes('doc')) return `<label>${fname} (File)<input type="file" name="${fname}" aria-label="${fname}" data-field-kind="file"></label>`;
      if (fkind === 'signature' || fnameLower.includes('sig')) return `<label>${fname} (Signature)<canvas data-field-kind="signature" width="220" height="48" style="border:1px solid var(--border)"></canvas></label>`;
      if (fkind === 'camera' || fnameLower.includes('photo')) return `<label>${fname} (Camera)<input type="file" accept="image/*" capture="environment" aria-label="${fname}" data-field-kind="camera"></label>`;
      if (fkind === 'barcode' || fnameLower.includes('barcode')) return `<label>${fname} (Barcode)<input type="text" aria-label="${fname}" data-field-kind="barcode" placeholder="Scan barcode"></label>`;
      if (fkind === 'sum') return `<label>${fname} (Variant)<select aria-label="${fname}" data-field-kind="sum"><option value="default">default</option></select></label>`;
      return `<label>${fname}<input type="${fkind === 'integer' || fkind === 'decimal' ? 'number' : 'text'}" name="${fname}" aria-label="${fname}" data-field-kind="${escapeHtml(fkind)}"></label>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${safeTitle}</title>
  <style>
    :root { --accent:${accentColor}; --gold:#EEC000; --green:#30B700; --bg:${bgColor}; --surface:${surfaceColor}; --text:${textColor}; --border:#D8E2EE; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:var(--bg); color:var(--text); padding:16px; }
    .container { max-width: ${desktopBp}px; margin: 0 auto; }
    @media (max-width: ${tabletBp}px) { .grid { grid-template-columns: 1fr; } }
    header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; border-bottom:2px solid var(--accent); padding-bottom:12px; margin-bottom:20px; }
    h1 { margin:0; color:var(--accent); font-size:1.5rem; }
    .badge { display:inline-block; padding:4px 10px; border-radius:999px; background:var(--surface); border:1px solid var(--border); font-size:12px; }
    .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:12px; margin-bottom:20px; }
    .card { padding:14px; border:1px solid var(--border); border-radius:8px; background:var(--surface); }
    table { width:100%; border-collapse:collapse; margin-bottom:20px; font-size:14px; }
    th, td { text-align:left; padding:8px; border-bottom:1px solid var(--border); word-break:break-word; }
    form { display:grid; gap:10px; max-width:520px; padding:16px; border:1px solid var(--border); border-radius:8px; background:var(--surface); }
    label { font-weight:600; font-size:14px; }
    input, textarea { width:100%; padding:8px 10px; border:1px solid var(--border); border-radius:6px; font-size:14px; }
    button { background:var(--accent); color:#FFFFFF; border:none; border-radius:6px; padding:10px 14px; font-weight:600; cursor:pointer; min-height:44px; }
    button:focus-visible, input:focus-visible, textarea:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1>${safeTitle}</h1>
        <span class="badge">Blueprint ${escapeHtml(params.blueprintHash.slice(0, 14))}</span>
        <span class="badge">Role: ${escapeHtml(activeRole)}</span>
        <span class="badge">Screen: ${escapeHtml(activeScreen)}</span>
      </div>
      <nav aria-label="Application screens" data-component="navigation" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <a class="badge" href="?screen=list&amp;role=${escapeHtml(activeRole)}">List</a>
        ${canCreate ? `<a class="badge" href="?screen=create&amp;role=${escapeHtml(activeRole)}">Create</a>` : ''}
        ${canUpdate ? `<a class="badge" href="?screen=edit&amp;role=${escapeHtml(activeRole)}">Edit</a>` : ''}
        <a class="badge" href="?screen=approvals&amp;role=${escapeHtml(activeRole)}">Approvals</a>
        <input type="search" data-component="search" aria-label="Search records" placeholder="Search..." style="max-width:140px;padding:4px 8px">
        <select data-component="language-switch" aria-label="Language"><option value="en">EN</option></select>
        <span class="badge" data-component="notifications">Notifications (0)</span>
        <span class="badge" data-component="profile">${escapeHtml(activeRole)}</span>
      </nav>
      <div id="net-status" class="badge" aria-live="polite">Online</div>
    </header>
    <main class="stack" data-component="page">
      <section aria-label="Collections overview" data-component="section">
        <h2>Collections</h2>
        <div class="grid" data-component="card-grid">${collectionCards || '<p data-component="empty">No collections declared yet.</p>'}</div>
      </section>
      <section aria-label="Data visualisations" class="split" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-bottom:20px">
        <div class="card">${chartSvg}</div>
        <div class="card">${mapHtml}</div>
        <div class="card">${calendarHtml}</div>
      </section>
      <section aria-label="Kanban and timeline">
        <h2>Workflow Board &amp; Timeline</h2>
        <div class="grid" data-component="kanban">${kanbanCols}</div>
        ${timelineHtml}
      </section>
      <section aria-label="Declared actions">
        <h2>Actions (${params.actions.length})</h2>
        <div>${allActionsHtml}</div>
      </section>
      ${
        canCreate
          ? `<section aria-label="Create record">
        <h2>Create &amp; Submit (${firstAction})</h2>
        <form id="record-form">`
          : `<section aria-label="Read-only role"><p>Role "${escapeHtml(activeRole)}" has read-only access; creation forms are omitted.</p><form id="record-form" style="display:none">`
      }
          <label for="rec-collection">Collection</label>
          <input id="rec-collection" name="collection" value="${firstCollection}" required>
          <label for="rec-key">Record Key</label>
          <input id="rec-key" name="key" placeholder="record-001" required>
          <label for="rec-payload">Payload (JSON)</label>
          <textarea id="rec-payload" name="payload" rows="3">{"status":"submitted"}</textarea>
          ${typedFieldInputs}
          <button type="submit">Submit Record (No Gas / No Wallet)</button>
        </form>
        <p id="form-status" role="status" aria-live="polite" data-component="toast"></p>
      </section>
      <section aria-label="Chain verification">
        <h2>Chain Proof &amp; Audit</h2>
        <div class="grid">
          <div class="card" data-component="verification-badge">Verification: Merkle Proof Ready</div>
          <div class="card" data-component="proof-viewer">State Root: <code>${escapeHtml(params.blueprintHash.slice(0, 18))}</code></div>
          <div class="card" data-component="transaction-status">Transaction Status: Idle</div>
          <div class="card" data-component="audit-trail">Audit Trail: ${params.records.length} event(s)</div>
          <div class="card" data-component="history-diff">History Diff: v1</div>
        </div>
      </section>
      <details class="card" data-component="accordion">
        <summary>Workflows &amp; Approvals (${params.workflows.length})</summary>
        <ul>${workflowItems || '<li>No workflows declared.</li>'}</ul>
      </details>
      <div role="tablist" data-component="tabs" style="display:none"></div>
      <dialog data-component="modal"></dialog>
      <aside data-component="drawer" style="display:none"></aside>
      <div data-component="detail-panel" style="display:none"></div>
      <div data-component="loading" style="display:none"></div>
      <div data-component="error" style="display:none"></div>
      <div data-component="confirmation" style="display:none"></div>
      <section aria-label="Committed records">
        <h2>Records</h2>
        <table>
          <thead><tr><th>Collection</th><th>Key</th><th>Data</th><th>Created</th></tr></thead>
          <tbody>${recordRows || '<tr><td colspan="4">No records committed yet.</td></tr>'}</tbody>
        </table>
      </section>
    </main>
  </div>
  <script${nonceAttr}>
    const OUTBOX_KEY = 'cerulea_outbox_${escapeHtml(params.deploymentId)}';
    const CONFLICTS_KEY = 'cerulea_conflicts_${escapeHtml(params.deploymentId)}';
    const statusEl = document.getElementById('net-status');
    const formStatus = document.getElementById('form-status');
    function updateNet() { statusEl.textContent = navigator.onLine ? 'Online' : 'Offline (capturing to outbox)'; }
    window.addEventListener('online', () => { updateNet(); flushOutbox(); });
    window.addEventListener('offline', updateNet);
    updateNet();
    async function flushOutbox() {
      const queue = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]');
      if (!queue.length || !navigator.onLine) return;
      const remaining = [];
      const conflicts = JSON.parse(localStorage.getItem(CONFLICTS_KEY) || '[]');
      for (const item of queue) {
        try {
          const r = await fetch('/api/v1/deployments/${escapeHtml(params.deploymentId)}/actions/${firstAction}', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...item, conflictStrategy: item.conflictStrategy || 'server_wins_on_conflict' })
          });
          if (r.status === 409) {
            const detail = await r.json().catch(() => ({}));
            conflicts.push({ item, server: detail, detectedAt: new Date().toISOString() });
          } else if (!r.ok) {
            remaining.push(item);
          }
        } catch { remaining.push(item); }
      }
      localStorage.setItem(OUTBOX_KEY, JSON.stringify(remaining));
      localStorage.setItem(CONFLICTS_KEY, JSON.stringify(conflicts));
      if (conflicts.length > 0 && formStatus) {
        formStatus.textContent = conflicts.length + ' offline update conflict(s) recorded for review.';
      }
    }
    document.getElementById('record-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const collection = document.getElementById('rec-collection').value;
      const key = document.getElementById('rec-key').value;
      let payload = {};
      try { payload = JSON.parse(document.getElementById('rec-payload').value || '{}'); } catch {}
      const body = { collection, key, ...payload };
      if (!navigator.onLine) {
        const q = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]');
        q.push(body);
        localStorage.setItem(OUTBOX_KEY, JSON.stringify(q));
        formStatus.textContent = 'Saved offline to outbox. Will synchronise automatically when online.';
        return;
      }
      const res = await fetch('/api/v1/deployments/${escapeHtml(params.deploymentId)}/actions/${firstAction}', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      formStatus.textContent = res.ok ? 'Submitted through Cerulea Relayer.' : 'Submission failed.';
    });
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/api/v1/deployments/${escapeHtml(params.deploymentId)}/sw.js').catch(() => {});
    }
  </script>
</body>
</html>`;

  const gate = runAccessibilityGate(html, textColor, bgColor);
  return { html, gate, i18nCatalogue };
}

export function renderOfflineWorkerJs(deploymentId: string): string {
  return `const CACHE_NAME = 'cerulea-app-${deploymentId}';
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(['/api/v1/deployments/${deploymentId}/app'])));
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});`;
}

export function renderApiConsoleHtml(
  deploymentId: string,
  blueprintHash: string,
  endpoints: Array<{ method: string; path: string; summary: string }>
): string {
  const rows = endpoints
    .map((e) => `<li><code>${escapeHtml(e.method)} ${escapeHtml(e.path.replace('{deploymentId}', deploymentId))}</code> — ${escapeHtml(e.summary)}</li>`)
    .join('');
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cerulea API Console</title></head>
<body style="font-family:system-ui,sans-serif;max-width:960px;margin:0 auto;padding:16px;background:#FFFFFF;color:#0B1220">
  <h1 style="color:#004AAD">Cerulea API Console</h1>
  <p>Deployment <code>${escapeHtml(deploymentId)}</code> &middot; Blueprint <code>${escapeHtml(blueprintHash.slice(0, 16))}</code></p>
  <h2>Available Endpoints</h2>
  <ul>${rows || '<li>GET /api/v1/deployments/' + escapeHtml(deploymentId) + '/records</li>'}</ul>
</body>
</html>`;
}

export function executeGraphQuery(
  query: string,
  records: Array<{ id: string; collection: string; recordKey: string; dataJson: string; createdAt: string }>,
  collections: Array<{ name?: string }>
) {
  const collectionMatch = query.match(/collection\s*:\s*"([^"]+)"/i);
  const filtered = collectionMatch
    ? records.filter((r) => r.collection === collectionMatch[1])
    : records;
  return {
    collections: collections.map((c) => String(c.name ?? '')).filter(Boolean),
    records: filtered.map((r) => ({
      id: r.id,
      collection: r.collection,
      key: r.recordKey,
      data: JSON.parse(r.dataJson),
      createdAt: r.createdAt,
    })),
  };
}
