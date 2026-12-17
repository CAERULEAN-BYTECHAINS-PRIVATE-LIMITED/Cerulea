/**
 * Cerulea Knowledge Index Service (API-097).
 *
 * Holds:
 * 1. A shared platform corpus (accessible across all accounts).
 * 2. Project-scoped content strictly partitioned per (accountId, projectId)
 *    with no cross-partition query path.
 */

export interface KnowledgeDocument {
  id: string;
  scope: 'platform' | 'project';
  accountId?: string;
  projectId?: string;
  title: string;
  content: string;
  tags: string[];
  updatedAt: string;
}

export interface KnowledgeHit {
  id: string;
  scope: 'platform' | 'project';
  projectId?: string;
  title: string;
  excerpt: string;
  score: number;
}

const SHARED_PLATFORM_CORPUS: KnowledgeDocument[] = [
  {
    id: 'plat_blueprint_sections',
    scope: 'platform',
    title: 'Blueprint Document Architecture (BLP-001)',
    content:
      'A Cerulea Blueprint holds twelve sections: Types, Collections, Identities, Permissions, Rules, Actions, Workflows, Events, Views, Integrations, Governance, and Economics. No floating point types are permitted.',
    tags: ['blueprint', 'schema', 'types', 'collections', 'permissions', 'actions', 'workflows'],
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'plat_amf_manifests',
    scope: 'platform',
    title: 'Access Manifests & Conflict Domains (AMF-001, CHN-001)',
    content:
      'Every Blueprint action derives an Access Manifest naming read collections, write collections, key spans (exact, prefix, full), and transaction class (routine, sensitive, structural, constitutional).',
    tags: ['manifest', 'amf', 'conflict', 'class', 'action', 'compiler'],
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'plat_dcf_consensus',
    scope: 'platform',
    title: 'DCF Trust Score & Finality Thresholds (CHN-005..020)',
    content:
      'Domain commit weight uses frozen Trust Score share at epoch boundary. Routine settles at lower threshold than constitutional changes, which also carry a 100-block delay window.',
    tags: ['dcf', 'trust', 'consensus', 'threshold', 'constitutional', 'validator'],
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'plat_surface_apis',
    scope: 'platform',
    title: 'Generated Surface APIs & Inclusion Proofs (API-075..084)',
    content:
      'Every deployment exposes typed collection endpoints, GraphQL, action endpoints, signed webhooks, SSE streams, and Merkle inclusion proof verification against the recorded block state root.',
    tags: ['surface', 'graphql', 'webhooks', 'proof', 'stream', 'access-key'],
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'plat_privacy_gdpr',
    scope: 'platform',
    title: 'Personal Data, Privacy Classes & Consent (BLP-006, BLP-030)',
    content:
      'Collections carrying personal data require consent tracking, purpose declaration, retention rule, and erasure support. Privacy classes apply per field.',
    tags: ['privacy', 'personal', 'consent', 'retention', 'erasure', 'field'],
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2);
}

function scoreDoc(doc: KnowledgeDocument, queryTokens: string[], rawQueryLower: string): number {
  if (queryTokens.length === 0) return 0;
  const hayTitle = doc.title.toLowerCase();
  const hayBody = doc.content.toLowerCase();
  const hayTags = doc.tags.join(' ').toLowerCase();
  let score = 0;
  if (rawQueryLower.length >= 3 && (hayTitle.includes(rawQueryLower) || hayBody.includes(rawQueryLower))) {
    score += 5;
  }
  for (const tok of queryTokens) {
    if (hayTitle.includes(tok)) score += 3;
    if (hayTags.includes(tok)) score += 2.5;
    if (hayBody.includes(tok)) score += 1;
  }
  return score;
}

export class KnowledgeIndexService {
  // Partition key is strictly `${accountId}:${projectId}` so there is no path between partitions.
  private projectPartitions = new Map<string, Map<string, KnowledgeDocument>>();

  private partitionKey(accountId: string, projectId: string): string {
    return `${accountId}::${projectId}`;
  }

  indexProjectDocument(params: {
    accountId: string;
    projectId: string;
    id: string;
    title: string;
    content: string;
    tags?: string[];
  }): KnowledgeDocument {
    const key = this.partitionKey(params.accountId, params.projectId);
    let partition = this.projectPartitions.get(key);
    if (!partition) {
      partition = new Map<string, KnowledgeDocument>();
      this.projectPartitions.set(key, partition);
    }
    const doc: KnowledgeDocument = {
      id: params.id,
      scope: 'project',
      accountId: params.accountId,
      projectId: params.projectId,
      title: params.title,
      content: params.content,
      tags: params.tags ?? [],
      updatedAt: new Date().toISOString(),
    };
    partition.set(params.id, doc);
    return doc;
  }

  listProjectDocuments(accountId: string, projectId: string): KnowledgeDocument[] {
    const partition = this.projectPartitions.get(this.partitionKey(accountId, projectId));
    if (!partition) return [];
    return Array.from(partition.values()).filter(
      (d) => d.accountId === accountId && d.projectId === projectId
    );
  }

  query(params: {
    accountId: string;
    projectId?: string;
    query: string;
    limit?: number;
  }): { platformHits: KnowledgeHit[]; projectHits: KnowledgeHit[]; combined: KnowledgeHit[] } {
    const limit = Math.max(1, Math.min(params.limit ?? 6, 20));
    const qLower = params.query.trim().toLowerCase();
    const tokens = tokenize(params.query);

    const scoreList = (docs: KnowledgeDocument[]): KnowledgeHit[] =>
      docs
        .map((doc) => ({ doc, score: scoreDoc(doc, tokens, qLower) }))
        .filter((x) => x.score > 0 || tokens.length === 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(({ doc, score }) => ({
          id: doc.id,
          scope: doc.scope,
          projectId: doc.projectId,
          title: doc.title,
          excerpt: doc.content.slice(0, 240),
          score,
        }));

    const platformHits = scoreList(SHARED_PLATFORM_CORPUS);
    const projectDocs = params.projectId
      ? this.listProjectDocuments(params.accountId, params.projectId)
      : [];
    const projectHits = scoreList(projectDocs);
    const combined = [...projectHits, ...platformHits]
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return { platformHits, projectHits, combined };
  }
}
