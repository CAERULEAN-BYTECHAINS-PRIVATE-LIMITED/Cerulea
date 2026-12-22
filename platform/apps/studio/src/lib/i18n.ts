export type SupportedLanguage = 'en' | 'hi' | 'es' | 'fr';

const ENGLISH_MESSAGES: Record<string, string> = {
  'studio.title': 'Cerulea Studio',
  'studio.myProjects': 'My Projects',
  'studio.projectSteps': 'Project Steps',
  'studio.smartContracts': 'Smart Contracts',
  'studio.blueprintDocument': 'Blueprint Document',
  'studio.disclosureLevel': 'Disclosure Level',
  'studio.disclosureNote': 'Moving between levels changes nothing in the system.',
  'studio.level.template': '1. Template',
  'studio.level.outcomes': '2. Outcomes',
  'studio.level.designer': '3. Designer',
  'studio.level.blueprint': '4. Blueprint',
  'studio.step.foundation': 'Foundation',
  'studio.step.blueprint': 'Blueprint',
  'studio.step.dataSchema': 'Data schema',
  'studio.step.economics': 'Economics',
  'studio.step.integrations': 'Integrations',
  'studio.step.deployUi': 'Deploy & UI',
  'studio.step.interfaceBuilder': 'Interface builder',
  'studio.step.verifyDeploy': 'Verify and deploy',
  'studio.anyAreaDirect': 'Any area opens directly',
  'studio.tip.arrows': 'Tip: use left and right arrows to navigate steps',
  'nav.divisions': 'Divisions',
  'nav.studio': 'Studio',
  'nav.dashboard': 'Dashboard',
  'nav.pricing': 'Pricing',
  'nav.explorer': 'Explorer',
  'nav.admin': 'Admin',
  'division.chooser.title': 'Choose a division',
  'division.chooser.subtitle':
    'Each division opens Cerulea Studio tuned for its audience, templates, tiers and network rules.',
  'autosave.saving': 'Saving...',
  'autosave.saved': 'Saved',
  'autosave.failed': 'Save failed',
  'autosave.idle': 'Idle',
  'account.profile': 'My Profile',
  'account.dashboard': 'Dashboard',
  'account.signOut': 'Sign Out',
  'account.currentPlan': 'Current Plan',
  'deploy.title': 'Step 6B: Verify & Deploy Console',
  'deploy.button': 'Deploy Now',
  'deploy.viewManifest': 'View Manifest',
  'deploy.targetEnvironment': 'Target Environment',
  'deploy.rolloutStatus': 'Rollout Status',
  'deploy.onChainId': 'On-Chain Deployment',
  'deploy.onChainTxHash': 'On-Chain Tx Hash',
  'deploy.exportManifest': 'Export Manifest (.docx + .json)',
  'billing.title': 'Billing & Subscription',
  'billing.activeAddOns': 'Active Add-Ons',
  'billing.invoices': 'Invoices',
  'billing.paymentMethods': 'Payment Methods',
  'billing.cancelSubscription': 'Cancel Subscription',
  'billing.resumeSubscription': 'Resume Subscription',
  'dashboard.overview': 'Overview',
  'dashboard.projects': 'Projects',
  'dashboard.networks': 'Networks',
  'dashboard.nodes': 'Nodes',
  'dashboard.validators': 'Validators',
  'dashboard.consensus': 'Consensus',
  'dashboard.governance': 'Governance',
  'dashboard.contracts': 'Smart Contracts',
  'common.refresh': 'Refresh',
  'common.delete': 'Delete',
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'common.back': 'Back',
  'common.continue': 'Continue',
};

const CATALOGUES: Partial<Record<SupportedLanguage, Partial<Record<string, string>>>> = {
  en: ENGLISH_MESSAGES,
};

/**
 * Resolve a message key from the surface message catalogue.
 * Any language awaiting its translation file falls back to English (STU-165).
 */
export function t(key: string, language: SupportedLanguage = 'en'): string {
  return CATALOGUES[language]?.[key] ?? ENGLISH_MESSAGES[key] ?? key;
}

export function getAllMessageKeys(): string[] {
  return Object.keys(ENGLISH_MESSAGES);
}

export function getSupportedLanguages(): SupportedLanguage[] {
  return ['en', 'hi', 'es', 'fr'];
}
