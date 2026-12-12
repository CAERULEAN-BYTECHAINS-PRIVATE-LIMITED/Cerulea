import crypto from 'node:crypto';

export interface InclusionProofStep {
  position: 'left' | 'right';
  hash: string;
}

export interface RecordInclusionProof {
  recordHash: string;
  stateRoot: string;
  siblings: InclusionProofStep[];
  leafIndex: number;
  leafCount: number;
}

export interface ProofRecordInput {
  id: string;
  deploymentId: string;
  collection: string;
  recordKey: string;
  dataJson: string;
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function hashRecordLeaf(record: ProofRecordInput): string {
  return `0x${sha256Hex(
    `cerulea.record.leaf.v1:${JSON.stringify([
      record.deploymentId,
      record.collection,
      record.recordKey,
      record.dataJson,
    ])}`
  )}`;
}

export function hashMerklePair(leftHash: string, rightHash: string): string {
  return `0x${sha256Hex(`cerulea.record.node.v1:${leftHash}:${rightHash}`)}`;
}

function sortRecordsDeterministically<T extends ProofRecordInput>(records: T[]): T[] {
  return [...records].sort((a, b) => {
    const colCmp = a.collection.localeCompare(b.collection);
    if (colCmp !== 0) return colCmp;
    const keyCmp = a.recordKey.localeCompare(b.recordKey);
    if (keyCmp !== 0) return keyCmp;
    return a.id.localeCompare(b.id);
  });
}

export function computeDeploymentStateRoot(records: ProofRecordInput[]): string {
  if (records.length === 0) {
    return `0x${sha256Hex('cerulea.record.empty.v1')}`;
  }
  const ordered = sortRecordsDeterministically(records);
  let level = ordered.map(hashRecordLeaf);
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : level[i];
      next.push(hashMerklePair(left, right));
    }
    level = next;
  }
  return level[0];
}

export function buildRecordInclusionProof(
  allRecords: ProofRecordInput[],
  targetRecordId: string
): RecordInclusionProof | null {
  const ordered = sortRecordsDeterministically(allRecords);
  const leafIndex = ordered.findIndex((r) => r.id === targetRecordId);
  if (leafIndex < 0) return null;

  let level = ordered.map(hashRecordLeaf);
  const recordHash = level[leafIndex];
  const siblings: InclusionProofStep[] = [];
  let idx = leafIndex;

  while (level.length > 1) {
    const isRight = idx % 2 === 1;
    const siblingIdx = isRight ? idx - 1 : idx + 1;
    const siblingHash = siblingIdx < level.length ? level[siblingIdx] : level[idx];
    siblings.push({
      position: isRight ? 'left' : 'right',
      hash: siblingHash,
    });

    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : level[i];
      next.push(hashMerklePair(left, right));
    }
    level = next;
    idx = Math.floor(idx / 2);
  }

  return {
    recordHash,
    stateRoot: level[0],
    siblings,
    leafIndex,
    leafCount: ordered.length,
  };
}

export function verifyRecordInclusionProof(
  proof: {
    recordHash: string;
    stateRoot: string;
    siblings: InclusionProofStep[];
  },
  expectedStateRoot: string
): { valid: boolean; computedRoot: string } {
  let current = proof.recordHash;
  for (const step of proof.siblings) {
    current =
      step.position === 'left'
        ? hashMerklePair(step.hash, current)
        : hashMerklePair(current, step.hash);
  }
  const valid = current === proof.stateRoot && proof.stateRoot === expectedStateRoot;
  return { valid, computedRoot: current };
}
