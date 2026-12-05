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
  return { passed: violations.length === 0, contrastRatio, violations };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderGeneratedApplicationHtml(params: {
  deploymentId: string;
  appName: string;
  blueprintHash: string;
  screen?: string;
  role?: string;
  collections: Array<{ name?: string; fields?: Array<{ name?: string; kind?: string }> }>;
  permissions?: Array<{ role?: string; collection?: string; read?: boolean; create?: boolean; update?: boolean }>;
  actions: Array<{ name?: string; transactionClass?: string }>;
  workflows: Array<{ name?: string; states?: string[] }>;
  records: Array<{ id: string; collection: string; recordKey: string; dataJson: string; createdAt: string }>;
}): { html: string; gate: AccessibilityGateResult; i18nCatalogue: Record<string, string> } {
  const safeTitle = escapeHtml(params.appName || 'Cerulea Application');
  const activeScreen = params.screen || 'list';
  const activeRole = params.role || 'member';
  const firstAction = escapeHtml(String(params.actions[0]?.name ?? 'create_record'));
  const firstCollection = escapeHtml(String(params.collections[0]?.name ?? 'records'));
  const perms = params.permissions ?? [];
  const rolePerm = perms.find(
    (p) => p.role === activeRole && (!params.collections[0]?.name || p.collection === params.collections[0].name)
  );
  const canCreate = perms.length === 0 || rolePerm?.create !== false;
  const canUpdate = perms.length === 0 || rolePerm?.update !== false;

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

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${safeTitle}</title>
  <style>
    :root { --accent:#004AAD; --gold:#EEC000; --green:#30B700; --bg:#FFFFFF; --surface:#F6F9FC; --text:#0B1220; --border:#D8E2EE; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:var(--bg); color:var(--text); padding:16px; }
    .container { max-width: 1080px; margin: 0 auto; }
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
      <nav aria-label="Application screens" style="display:flex;gap:8px;flex-wrap:wrap">
        <a class="badge" href="?screen=list&amp;role=${escapeHtml(activeRole)}">List</a>
        ${canCreate ? `<a class="badge" href="?screen=create&amp;role=${escapeHtml(activeRole)}">Create</a>` : ''}
        ${canUpdate ? `<a class="badge" href="?screen=edit&amp;role=${escapeHtml(activeRole)}">Edit</a>` : ''}
        <a class="badge" href="?screen=approvals&amp;role=${escapeHtml(activeRole)}">Approvals</a>
      </nav>
      <div id="net-status" class="badge" aria-live="polite">Online</div>
    </header>
    <main>
      <section aria-label="Collections overview">
        <h2>Collections</h2>
        <div class="grid">${collectionCards || '<p>No collections declared yet.</p>'}</div>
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
          <button type="submit">Submit Record (No Gas / No Wallet)</button>
        </form>
        <p id="form-status" role="status" aria-live="polite"></p>
      </section>
      <section aria-label="Workflow approvals">
        <h2>Workflows &amp; Approvals</h2>
        <ul>${workflowItems || '<li>No workflows configured.</li>'}</ul>
      </section>
      <section aria-label="Committed records">
        <h2>Records</h2>
        <table>
          <thead><tr><th>Collection</th><th>Key</th><th>Data</th><th>Created</th></tr></thead>
          <tbody>${recordRows || '<tr><td colspan="4">No records committed yet.</td></tr>'}</tbody>
        </table>
      </section>
    </main>
  </div>
  <script>
    const OUTBOX_KEY = 'cerulea_outbox_${escapeHtml(params.deploymentId)}';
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
      for (const item of queue) {
        try {
          const r = await fetch('/api/v1/deployments/${escapeHtml(params.deploymentId)}/actions/${firstAction}', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item)
          });
          if (!r.ok) remaining.push(item);
        } catch { remaining.push(item); }
      }
      localStorage.setItem(OUTBOX_KEY, JSON.stringify(remaining));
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

  const gate = runAccessibilityGate(html);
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
