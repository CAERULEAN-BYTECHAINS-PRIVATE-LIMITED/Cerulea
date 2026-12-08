// StepRegistry.tsx
// Registry of the six Studio steps with required screenMap entries for Cerulea AI (STU-023, STU-024, STU-030).

export type SubStepMeta = {
  key: string;
  label: string;
  hideInDivision?: boolean;
};

export type ScreenControlMap = {
  control: string;
  purpose: string;
  ifMissing: string;
};

export type StepMeta = {
  id: number;
  stepNumber: 1 | 2 | 3 | 4 | 5 | 6;
  label: string;
  path: 'dapp' | 'blockchain' | 'common';
  subSteps?: SubStepMeta[];
  screenMap: {
    summary: string;
    controls: ScreenControlMap[];
  };
  loader: () => Promise<any>;
};

export const STEP_REGISTRY: StepMeta[] = [
  {
    id: 0,
    stepNumber: 1,
    label: 'Foundation',
    path: 'common',
    subSteps: [
      { key: 'choose-type', label: 'Choose type', hideInDivision: true },
      { key: 'legacy-check', label: 'Legacy check' },
      { key: 'template', label: 'Template' },
      { key: 'details', label: 'Project details' },
    ],
    screenMap: {
      summary: 'Establishes the project division, intent, starting template, workspace, and network properties.',
      controls: [
        { control: 'Entry by intent', purpose: 'Proposes or selects a starting template from plain language or gallery.', ifMissing: 'No starting Blueprint structure is populated.' },
        { control: 'Project details form', purpose: 'Sets project name, slug, workspace, and description.', ifMissing: 'The project cannot be created in Cerulea APIs.' },
        { control: 'Network properties', purpose: 'Sets block interval, history retention, and validator count.', ifMissing: 'The genesis profile lacks valid network bounds.' },
      ],
    },
    loader: () => import('@/components/studio/steps/step0'),
  },
  {
    id: 1,
    stepNumber: 2,
    label: 'Blueprint',
    path: 'common',
    screenMap: {
      summary: 'Composes outcomes and modules on the visual map with dependency closure and four link types.',
      controls: [
        { control: 'Outcome catalogue', purpose: 'Installs required module bundles from plain-language outcomes.', ifMissing: 'Modules must be added individually.' },
        { control: 'Module canvas', purpose: 'Displays installed modules and their Requires, Feeds, Triggers, and Governs links.', ifMissing: 'Module relationships are not configured.' },
      ],
    },
    loader: () => import('@/components/studio/steps/step1'),
  },
  {
    id: 2,
    stepNumber: 3,
    label: 'Data schema',
    path: 'common',
    screenMap: {
      summary: 'Defines collections, field types, privacy classes, permissions, rules, actions, and workflows.',
      controls: [
        { control: 'Data Model', purpose: 'Defines typed collections, indexes, privacy classes, and retention.', ifMissing: 'The chain has no record schema to store.' },
        { control: 'Access & Roles', purpose: 'Resolves role capabilities at field and row level.', ifMissing: 'All writes fail permission resolution.' },
        { control: 'Logic & Workflows', purpose: 'Authors invariants, actions with Access Manifests, and state transitions.', ifMissing: 'No state-transition logic is executable.' },
      ],
    },
    loader: () => import('@/components/studio/steps/step2'),
  },
  {
    id: 3,
    stepNumber: 4,
    label: 'Economics',
    path: 'common',
    screenMap: {
      summary: 'Configures fiat billing, payment provider, compliance checks, and the Dynamic Consensus Framework profile.',
      controls: [
        { control: 'Revenue & Payments', purpose: 'Sets fiat currency, pricing tiers, and payment provider.', ifMissing: 'End-user billing is inactive.' },
        { control: 'Governance and policies', purpose: 'Runs the five-question profile solver and sets class thresholds.', ifMissing: 'Default governance thresholds apply.' },
      ],
    },
    loader: () => import('@/components/studio/steps/step3'),
  },
  {
    id: 4,
    stepNumber: 5,
    label: 'Integrations',
    path: 'common',
    screenMap: {
      summary: 'Connects external providers across seven categories with credentials stored in Cerulea APIs.',
      controls: [
        { control: 'Provider catalogue', purpose: 'Enables providers and tests local or live drivers.', ifMissing: 'External notifications, storage, and webhooks remain disabled.' },
      ],
    },
    loader: () => import('@/components/studio/steps/step4'),
  },
  {
    id: 5,
    stepNumber: 6,
    label: 'Deploy & UI',
    path: 'common',
    subSteps: [
      { key: 'interface-builder', label: 'Interface builder' },
      { key: 'verify-deploy', label: 'Verify and deploy' },
    ],
    screenMap: {
      summary: 'Edits the generated application screens, runs simulation, reviews the Deployment Manifest, and deploys atomically.',
      controls: [
        { control: 'Interface builder', purpose: 'Customizes generated screens with role-safe bindings and accessibility checks.', ifMissing: 'Default generated screens are published.' },
        { control: 'Verify & Deploy', purpose: 'Runs compiler checks, transaction simulation, manifest export, and seven-stage deployment.', ifMissing: 'The project remains a draft.' },
      ],
    },
    loader: () => import('@/components/studio/steps/step5'),
  },
  {
    id: 6,
    stepNumber: 6,
    label: 'Deploy & UI',
    path: 'common',
    subSteps: [
      { key: 'interface-builder', label: 'Interface builder' },
      { key: 'verify-deploy', label: 'Verify and deploy' },
    ],
    screenMap: {
      summary: 'Verifies readiness, simulates traffic on the Blockchain, inspects the Deployment Manifest, and runs seven-stage deployment.',
      controls: [
        { control: 'Readiness & Simulation', purpose: 'Validates the Blueprint and measures real block inclusion.', ifMissing: 'Deployment is blocked by readiness checks.' },
        { control: 'Deployment Manifest & Deploy Now', purpose: 'Enumerates every feature and executes atomic seven-stage deployment.', ifMissing: 'No live network or application is provisioned.' },
      ],
    },
    loader: () => import('@/components/studio/steps/step6'),
  },
];

export const ALL_STEPS = STEP_REGISTRY;
export const TOTAL_STEPS = 6;

export function getStepLabel(step: number): string {
  return STEP_REGISTRY.find((s) => s.stepNumber === step)?.label || `Step ${step}`;
}
