export interface GovernmentPosture {
  id: string;
  title: string;
  domain: string;
  airGapStatement: string;
  residencyLock: string;
  retentionDefaults: {
    standardDays: number;
    grievanceDays: number;
    legalAuditDays: number;
  };
  organisations: string[];
  classThresholds: {
    routine: number;
    financial: number;
    structural: number;
    constitutional: number;
  };
  plainQuestions: Array<{
    key: string;
    prompt: string;
    defaultAnswer: string;
  }>;
}

const STANDARD_THRESHOLDS = {
  routine: 51,
  financial: 67,
  structural: 80,
  constitutional: 90,
} as const;

const STANDARD_RETENTION = {
  standardDays: 3650,
  grievanceDays: 3650,
  legalAuditDays: 10950,
} as const;

export const GOVERNMENT_POSTURES: GovernmentPosture[] = [
  {
    id: 'govt-public-procurement',
    title: 'Public Procurement (CBC-PRAMAAN)',
    domain: 'Procurement',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Procuring Ministry', 'Comptroller & Auditor', 'Central Vigilance'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'authority', prompt: 'Which department owns the procurement record?', defaultAnswer: 'Procuring Ministry' },
      { key: 'auditor', prompt: 'Which oversight body holds read and audit access?', defaultAnswer: 'Comptroller & Auditor' },
    ],
  },
  {
    id: 'govt-land-registry',
    title: 'Land Title Administration',
    domain: 'Land administration',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Revenue Department', 'Survey & Settlement', 'Registration Authority'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'authority', prompt: 'Which authority certifies parcel mutations?', defaultAnswer: 'Revenue Department' },
    ],
  },
  {
    id: 'govt-public-health',
    title: 'Public Health Records',
    domain: 'Public health records',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Health Directorate', 'District Hospitals', 'Public Health Lab'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'consent', prompt: 'How is patient consent recorded before sharing?', defaultAnswer: 'Explicit per-visit consent' },
    ],
  },
  {
    id: 'govt-welfare-delivery',
    title: 'Welfare & Direct Benefit Delivery',
    domain: 'Welfare delivery',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Social Welfare Department', 'State Treasury', 'Social Audit Unit'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'disbursement', prompt: 'Which treasury office approves benefit batches?', defaultAnswer: 'State Treasury' },
    ],
  },
  {
    id: 'govt-business-licensing',
    title: 'Trade & Business Licensing',
    domain: 'Licensing',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Commerce Directorate', 'Municipal Authority', 'Tax Inspectorate'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'issuer', prompt: 'Which office issues and renews licences?', defaultAnswer: 'Commerce Directorate' },
    ],
  },
  {
    id: 'govt-environmental-permits',
    title: 'Environmental & Construction Permits',
    domain: 'Permits',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Environment Board', 'Urban Planning Authority', 'Inspection Wing'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'clearance', prompt: 'Which board signs off environmental clearance?', defaultAnswer: 'Environment Board' },
    ],
  },
  {
    id: 'govt-grants-management',
    title: 'Public Grants & Subsidies',
    domain: 'Grants',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Granting Ministry', 'Finance Controller', 'Audit Office'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'milestone', prompt: 'Who verifies grant milestone completion?', defaultAnswer: 'Granting Ministry' },
    ],
  },
  {
    id: 'govt-interdept-transfer',
    title: 'Inter-Department Record Transfer',
    domain: 'Inter-department transfer',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Originating Department', 'Receiving Department', 'Cabinet Secretariat'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'custody', prompt: 'Which secretariat arbitrates cross-department transfers?', defaultAnswer: 'Cabinet Secretariat' },
    ],
  },
  {
    id: 'govt-citizen-grievance',
    title: 'Citizen Grievance & Redressal',
    domain: 'Grievance handling',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Grievance Cell', 'Department Nodal Officer', 'Ombudsman'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'escalation', prompt: 'Which office handles overdue grievance escalations?', defaultAnswer: 'Ombudsman' },
    ],
  },
  {
    id: 'govt-public-records',
    title: 'Public Records & Archival Registry',
    domain: 'Public records registry',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['State Archives', 'Information Commission', 'Records Custodian'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'archive', prompt: 'Which body certifies long-term archival integrity?', defaultAnswer: 'State Archives' },
    ],
  },
  {
    id: 'govt-civil-identity',
    title: 'Citizen Credential & Civil Registry',
    domain: 'Citizen identity verification',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Civil Registrar', 'Identity Authority', 'Privacy Commissioner'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'attestation', prompt: 'Which registrar attests primary identity records?', defaultAnswer: 'Civil Registrar' },
    ],
  },
  {
    id: 'govt-academic-credentials',
    title: 'Public Education & Skill Credentials',
    domain: 'Licensing',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Education Board', 'University Syndicate', 'Verification Cell'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'issuer', prompt: 'Which board issues verifiable academic certificates?', defaultAnswer: 'Education Board' },
    ],
  },
  {
    id: 'govt-agriculture-supply',
    title: 'Public Food & Agricultural Supply',
    domain: 'Inter-department transfer',
    airGapStatement: 'Installs from a self-contained air-gapped package with zero outbound network access.',
    residencyLock: 'IN-SOVEREIGN',
    retentionDefaults: STANDARD_RETENTION,
    organisations: ['Food & Civil Supplies', 'Warehousing Corporation', 'Quality Inspectorate'],
    classThresholds: STANDARD_THRESHOLDS,
    plainQuestions: [
      { key: 'depot', prompt: 'Which agency tracks warehouse custody?', defaultAnswer: 'Warehousing Corporation' },
    ],
  },
];
