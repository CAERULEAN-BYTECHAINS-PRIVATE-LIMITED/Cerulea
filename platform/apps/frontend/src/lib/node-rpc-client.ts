export async function fetchNodeRpc<T = unknown>(
  method: string,
  params: unknown[] = [],
  rpcUrl?: string
): Promise<{ ok: boolean; nodeOnline?: boolean; result?: T; error?: string }> {
  try {
    let targetRpcUrl = rpcUrl;
    if (!targetRpcUrl && typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('cerulea.dashboardRpcUrl');
        if (saved) targetRpcUrl = saved;
      } catch {}
    }
    const res = await fetch('/api/node/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, params, ...(targetRpcUrl ? { rpcUrl: targetRpcUrl } : {}) }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      nodeOnline?: boolean;
      result?: T;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, nodeOnline: data.nodeOnline ?? false, error: data.error };
    }
    return { ok: true, nodeOnline: true, result: data.result };
  } catch (err: unknown) {
    return { ok: false, nodeOnline: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function decodeChainBytes(val: unknown): string {
  if (typeof val === 'string') {
    if (/^0x[0-9a-fA-F]+$/.test(val) && val.length > 2 && val.length % 2 === 0) {
      try {
        const bytes = new Uint8Array(
          val.slice(2).match(/.{2}/g)!.map((b) => parseInt(b, 16))
        );
        const text = new TextDecoder().decode(bytes);
        if (/^[\x20-\x7E]+$/.test(text)) return text;
      } catch {}
    }
    return val;
  }
  if (Array.isArray(val) && val.length > 0 && val.every((n) => typeof n === 'number' && n >= 0 && n <= 255)) {
    try {
      return new TextDecoder().decode(new Uint8Array(val));
    } catch {
      return '';
    }
  }
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (obj.id !== undefined) return decodeChainBytes(obj.id);
    if (obj.name !== undefined) return decodeChainBytes(obj.name);
    if (obj.collection !== undefined) return decodeChainBytes(obj.collection);
  }
  return '';
}

export function formatRootHex(val: number[] | string | null | undefined): string {
  if (typeof val === 'string') return val;
  if (Array.isArray(val) && val.length > 0) {
    return '0x' + val.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return '0x';
}
