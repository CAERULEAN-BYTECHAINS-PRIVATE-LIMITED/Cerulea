// Centralised glossary for Studio step tooltips and help text.
// Used throughout all steps for consistent, user-friendly explanations.

export interface GlossaryEntry {
  term: string;
  definition: string;
  example?: string;
  learnMore?: string;
}

export const GLOSSARY: Record<string, GlossaryEntry> = {
  // ── Project types ─────────────────────────────────────────────────────────
  dapp: {
    term: 'Decentralised Application (dApp)',
    definition: 'An application that runs on a Blockchain network rather than a traditional centralised server. Users own their data and assets.',
    example: 'An NFT marketplace, a DeFi lending platform, or a DAO voting app.',
  },
  Blockchain: {
    term: 'Private / Sovereign Blockchain',
    definition: 'A fully owned Blockchain network controlled by the operator. Used by enterprises and governments for compliance, privacy, and high-throughput operations.',
    example: 'A supply chain ledger for a manufacturer, or a central bank digital currency network.',
  },

  // ── Step 0 Project Foundation ───────────────────────────────────────────
  template: {
    term: 'Template',
    definition: 'A pre-built starting point that comes with a curated set of modules and connections. Choosing a template is the fastest way to get started; the operator can always add or remove modules later.',
  },
  consensus: {
    term: 'Consensus Mechanism',
    definition: 'The algorithm the Blockchain uses to agree on new transactions and blocks.',
    example: 'PoA (Proof of Authority) is fast and controlled, good for private chains. PoS (Proof of Stake) is decentralised, good for public networks.',
  },
  region: {
    term: 'Deployment Region',
    definition: 'The geographic area where the Blockchain nodes will be hosted. Choose the region closest to users for lowest latency.',
  },
  nativeToken: {
    term: 'Native Token',
    definition: 'The built-in currency of the Blockchain, used to pay transaction fees (gas). Every Cerulea Blockchain has one.',
    example: 'ETH is the native token of Ethereum. Networks can name the native token anything (e.g. "MYTOKEN").',
  },

  // ── Step 1 Blueprint Builder ────────────────────────────────────────────
  module: {
    term: 'Module',
    definition: 'A self-contained building block that adds a specific feature to the application , such as wallets, tokens, governance voting, or payments.',
    example: 'The "ERC-20" module adds a fungible token. The "RBAC" module adds role-based access control.',
  },
  blueprint: {
    term: 'Blueprint',
    definition: 'A visual map of all the modules in the application and how they connect to each other. Think of it as the application\'s architecture diagram.',
  },
  edge: {
    term: 'Connection (Edge)',
    definition: 'A line between two modules showing how they interact. Define what type of interaction it is (e.g. READS, WRITES, TRIGGERS).',
  },

  // ── Step 2 Data & Logic ─────────────────────────────────────────────────
  entity: {
    term: 'Entity',
    definition: 'A data model representing a core object in the application , like a User, a Token, or a Transaction. Think of it as a database table.',
    example: 'A "User" entity might have fields: id, email, wallet_address, role.',
  },
  field: {
    term: 'Field',
    definition: 'A single piece of data stored on an entity. Every field has a name, a type (text, number, etc.), and storage location (database vs. Blockchain).',
    example: 'The "email" field on a User entity is of type "string" and stored in the database.',
  },
  storageOnChain: {
    term: 'On-Chain Storage',
    definition: 'Data stored permanently on the Blockchain. It is public, immutable (cannot be changed), and costs gas fees to write. Use it only for data that must be auditable.',
    example: 'Token balances, ownership records, governance votes.',
  },
  storageDatabase: {
    term: 'Database Storage',
    definition: 'Data stored in a regular (off-chain) database. It is fast, cheap, and private. Use it for most application data.',
    example: 'User profiles, email addresses, session tokens.',
  },
  storageIPFS: {
    term: 'IPFS Storage',
    definition: 'Data stored on IPFS , a decentralised file system. Good for large files like NFT metadata, images, or documents that should not be on-chain but must be permanently accessible.',
  },
  relationship: {
    term: 'Relationship',
    definition: 'A link between two entities. For example, a "User" has many "Orders". Relationships define the structure of the data.',
  },
  accessControl: {
    term: 'Access Control Rule',
    definition: 'A rule that defines who can read or write a piece of data. For example: "Only admins can delete users".',
  },
  logicFlow: {
    term: 'Logic Flow',
    definition: 'A visual representation of business logic , like "when a user places an order, notify the seller". It shows what happens step by step when an event occurs.',
  },

  // ── Step 3 Economics & Governance ───────────────────────────────────────
  quorum: {
    term: 'Quorum',
    definition: 'The minimum percentage of votes required for a governance proposal to pass under the Dynamic Consensus Framework (51%, 67%, 80%, or 90%).',
  },

  // ── Step 4 Integrations ─────────────────────────────────────────────────
  webhook: {
    term: 'Webhook',
    definition: 'An automated message sent from the application to an external service when something happens. For example, send a Slack message when a new user registers.',
  },
  oracle: {
    term: 'Oracle',
    definition: 'A service that brings real-world data onto the Blockchain. For example, a price oracle tells the smart contract the current price of ETH/USD.',
  },

  // ── Step 6 Deploy ───────────────────────────────────────────────────────
  deployment: {
    term: 'Deployment',
    definition: 'The process of publishing the application to the Cerulea network. This compiles the smart contracts, provisions infrastructure, and makes the application live.',
  },
  rpc: {
    term: 'RPC Endpoint',
    definition: 'A URL that external wallets and apps use to interact with the Blockchain. Think of it as the Blockchain\'s public API.',
  },
  accessManifest: {
    term: 'Access Manifest',
    definition: 'A compiler-derived declaration of which collections and key spans an action reads or writes, enabling deterministic parallel execution.',
  },
  inclusionProof: {
    term: 'Inclusion Proof',
    definition: 'A Merkle proof demonstrating that a specific record belongs to a committed block state root without revealing unrelated records.',
  },
  residencyLock: {
    term: 'Residency Lock',
    definition: 'A deployment posture pinning storage and processing to a declared jurisdiction across every deployment stage.',
  },
  sovereignDeployment: {
    term: 'Sovereign Deployment',
    definition: 'A self-contained private Blockchain deployment operating inside a dedicated jurisdiction boundary with air-gapped packaging.',
  },
};

// Helper: look up a term and return its definition
export function glossaryLookup(key: string): string {
  return GLOSSARY[key]?.definition ?? '';
}

// Helper: get tooltip title (term + definition)
export function glossaryTooltip(key: string): string {
  const entry = GLOSSARY[key];
  if (!entry) return '';
  return `${entry.term}: ${entry.definition}`;
}
