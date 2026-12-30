'use client';

import { useCallback, useEffect, useState } from 'react';

type SurfaceItem = {
  key: string;
  recordHash?: string;
  data: Record<string, any>;
  actor?: string;
  updatedAt?: number;
};

type DbTable = {
  name: string;
  rowCount: number;
  columns: Array<{ name: string; type: string }>;
};

type WalletState = {
  ok: boolean;
  error?: string;
  config?: { apiUrl: string; deploymentId: string; projectId: string; keyMasked: string };
  keyCheck?: { ok?: boolean; status?: number; code?: string; error?: string; scopes?: string[] };
  tokens: SurfaceItem[];
  balances: SurfaceItem[];
  transfers: SurfaceItem[];
  notifications: SurfaceItem[];
  profiles: SurfaceItem[];
  dbTables: DbTable[];
};

export default function WalletPage() {
  const [data, setData] = useState<WalletState | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'assets' | 'activity' | 'profile' | 'db'>('assets');

  // Transfer form
  const [toAddr, setToAddr] = useState('0x2222222222222222222222222222222222222222');
  const [tokenSym, setTokenSym] = useState('USDC');
  const [amount, setAmount] = useState('25.00');
  const [sending, setSending] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);

  // Quick profile/notification form
  const [displayName, setDisplayName] = useState('Bharat');
  const [bio, setBio] = useState('Testing Cerulea external wallet dApp');
  const [savingProfile, setSavingProfile] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/wallet', { cache: 'no-store' });
      const json = (await res.json()) as WalletState;
      setData(json);
    } catch (e: any) {
      setData({
        ok: false,
        error: e?.message ?? 'Failed to load wallet.',
        tokens: [], balances: [], transfers: [], notifications: [], profiles: [], dbTables: [],
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setActionMsg(null);
    const txHash = `tx-${Date.now()}`;
    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collection: 'transfer',
          key: txHash,
          data: {
            txHash,
            from: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
            to: toAddr,
            token: tokenSym,
            value: amount,
            timestamp: new Date().toISOString(),
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || json?.ok !== true) {
        setActionMsg({
          kind: 'err',
          text: json?.error ? `${json.error}${json.detail ? ` — ${json.detail}` : ''}` : `HTTP ${res.status}`,
        });
      } else {
        setActionMsg({
          kind: 'ok',
          text: json.onChain
            ? `Transfer finalized on-chain! Block #${json.onChain.blockNumber} (${json.onChain.txHash.slice(0, 14)}...)`
            : `Transfer saved to surface API (${json.key}).`,
        });
        await load();
      }
    } catch (err: any) {
      setActionMsg({ kind: 'err', text: err?.message ?? 'Request failed.' });
    } finally {
      setSending(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setActionMsg(null);
    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collection: 'profile',
          key: 'prf-external-1',
          data: {
            id: 'prf-external-1',
            userId: 'usr-1001',
            displayName,
            bio,
            updatedAt: new Date().toISOString(),
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || json?.ok !== true) {
        setActionMsg({ kind: 'err', text: json?.error ?? `HTTP ${res.status}` });
      } else {
        setActionMsg({ kind: 'ok', text: 'Profile written through API key into Cerulea DB & per-project SQLite.' });
        await load();
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const keyOk = Boolean(data?.keyCheck?.ok);
  const totalUsdApprox = (data?.balances ?? []).reduce((sum, b) => {
    const amt = Number(b.data?.amount ?? 0);
    if (!Number.isFinite(amt)) return sum;
    return sum + (String(b.data?.token).toUpperCase() === 'ETH' ? amt * 3200 : amt);
  }, 0);

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">C</div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 17 }}>Cerulea Wallet</div>
            <div className="muted">Standalone Next.js Consumer dApp</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="pill">
            <span className={`dot ${keyOk ? 'ok' : 'err'}`} />
            {loading
              ? 'Checking key...'
              : keyOk
                ? `Key Active · ${data?.keyCheck?.scopes?.includes('*') ? 'Master (*)' : data?.keyCheck?.scopes?.join(',')}`
                : `Key Rejected (${data?.keyCheck?.code ?? data?.keyCheck?.status ?? 'ERR'})`}
          </span>
          <button className="btn" onClick={() => void load()} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </header>

      {data && !data.ok && (
        <div className="banner err" style={{ marginBottom: 18 }}>
          {data.error}
        </div>
      )}

      <section className="card hero">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div className="muted" style={{ textTransform: 'uppercase', letterSpacing: 1.2, fontSize: 11, fontWeight: 700 }}>
              Portfolio Balance (Live from Surface API)
            </div>
            <div className="balance-val">
              ${totalUsdApprox.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="mono muted">
              Deployment: {data?.config?.deploymentId ?? '—'} · Key: {data?.config?.keyMasked ?? '—'}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="badge ok">{data?.dbTables?.length ?? 0} SQL tables provisioned</div>
            <div className="muted mono" style={{ marginTop: 8 }}>{data?.config?.apiUrl ?? 'http://localhost:4000'}</div>
          </div>
        </div>
      </section>

      <div className="grid">
        <section className="card">
          <div className="tabs">
            <button className={`tab ${tab === 'assets' ? 'active' : ''}`} onClick={() => setTab('assets')}>
              Assets ({data?.balances?.length ?? 0})
            </button>
            <button className={`tab ${tab === 'activity' ? 'active' : ''}`} onClick={() => setTab('activity')}>
              Activity ({data?.transfers?.length ?? 0})
            </button>
            <button className={`tab ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>
              Profile ({data?.profiles?.length ?? 0})
            </button>
            <button className={`tab ${tab === 'db' ? 'active' : ''}`} onClick={() => setTab('db')}>
              DB Tables ({data?.dbTables?.length ?? 0})
            </button>
          </div>

          {tab === 'assets' && (
            <div>
              {(data?.balances?.length ?? 0) === 0 ? (
                <div className="banner info">
                  No live surface balance records yet. Send a transfer or write to <code>/collections/balance</code> with your API key to populate live balances.
                </div>
              ) : (
                data!.balances.map((b) => (
                  <div className="row" key={b.key}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{b.data.token}</div>
                      <div className="muted mono">{String(b.data.owner ?? '').slice(0, 14)}...</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 700 }}>{b.data.amount}</div>
                      <div className="muted">surface record</div>
                    </div>
                  </div>
                ))
              )}

              {(data?.tokens?.length ?? 0) > 0 && (
                <>
                  <div className="muted" style={{ marginTop: 18, fontWeight: 700, fontSize: 11, textTransform: 'uppercase' }}>
                    Registered Tokens
                  </div>
                  {data!.tokens.map((t) => (
                    <div className="row" key={t.key}>
                      <div>
                        <div style={{ fontWeight: 700 }}>{t.data.symbol} · {t.data.name}</div>
                        <div className="muted mono">{t.data.address}</div>
                      </div>
                      <span className="badge">{t.data.decimals} dec</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {tab === 'activity' && (
            <div>
              {(data?.transfers?.length ?? 0) === 0 ? (
                <div className="banner info">No transfers recorded via the Surface API yet.</div>
              ) : (
                data!.transfers.map((tx) => (
                  <div className="row" key={tx.key}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{tx.data.value} {tx.data.token}</div>
                      <div className="muted mono">To {String(tx.data.to ?? '').slice(0, 18)}...</div>
                    </div>
                    <span className="badge ok">Recorded</span>
                  </div>
                ))
              )}
              {(data?.notifications?.length ?? 0) > 0 && (
                <>
                  <div className="muted" style={{ marginTop: 18, fontWeight: 700, fontSize: 11, textTransform: 'uppercase' }}>
                    Notifications
                  </div>
                  {data!.notifications.map((n) => (
                    <div className="row" key={n.key}>
                      <div>
                        <div style={{ fontWeight: 600 }}>{n.data.type}</div>
                        <div className="muted mono">{JSON.stringify(n.data.data)}</div>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {tab === 'profile' && (
            <div>
              {data?.profiles?.map((p) => (
                <div className="row" key={p.key}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{p.data.displayName}</div>
                    <div className="muted">{p.data.bio}</div>
                  </div>
                  <span className="badge">{p.key}</span>
                </div>
              ))}
              <form onSubmit={handleSaveProfile} style={{ marginTop: 16 }}>
                <div className="field">
                  <label>Display Name</label>
                  <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
                </div>
                <div className="field">
                  <label>Bio</label>
                  <input value={bio} onChange={(e) => setBio(e.target.value)} />
                </div>
                <button className="btn primary" type="submit" disabled={savingProfile}>
                  {savingProfile ? 'Saving...' : 'Save Profile via API Key'}
                </button>
              </form>
            </div>
          )}

          {tab === 'db' && (
            <div>
              {(data?.dbTables?.length ?? 0) === 0 ? (
                <div className="banner info">No per-project DB tables reported yet. Make sure <code>apps/api</code> is restarted on port 4000.</div>
              ) : (
                data!.dbTables.map((t) => (
                  <div className="row" key={t.name}>
                    <div>
                      <div className="mono" style={{ fontWeight: 700 }}>{t.name}</div>
                      <div className="muted">{t.columns.length} columns</div>
                    </div>
                    <span className="badge ok">{t.rowCount} row{t.rowCount === 1 ? '' : 's'}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </section>

        <aside className="card">
          <h2 style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>Send Transfer</h2>
          <p className="muted" style={{ marginBottom: 16 }}>
            Submits an atomic on-chain write via <code>/collections/transfer</code> using your Master API key.
          </p>
          <form onSubmit={handleSend}>
            <div className="field">
              <label>Recipient Address</label>
              <input value={toAddr} onChange={(e) => setToAddr(e.target.value)} required />
            </div>
            <div className="field">
              <label>Token</label>
              <select value={tokenSym} onChange={(e) => setTokenSym(e.target.value)}>
                <option value="USDC">USDC</option>
                <option value="ETH">ETH</option>
                <option value="USDT">USDT</option>
              </select>
            </div>
            <div className="field">
              <label>Amount</label>
              <input value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <button className="btn primary" style={{ width: '100%' }} type="submit" disabled={sending}>
              {sending ? 'Submitting...' : 'Send via Cerulea API'}
            </button>
          </form>

          {actionMsg && (
            <div className={`banner ${actionMsg.kind}`}>{actionMsg.text}</div>
          )}

          <div className="banner info" style={{ marginTop: 18 }}>
            <strong>Tip:</strong> Revoke or rotate this key inside Studio → Dashboard → <em>Keys & Access</em> and click <strong>Refresh</strong> here to see instant <code>403 KEY_REVOKED</code> / <code>401 INVALID_KEY</code> rejection!
          </div>
        </aside>
      </div>
    </main>
  );
}
