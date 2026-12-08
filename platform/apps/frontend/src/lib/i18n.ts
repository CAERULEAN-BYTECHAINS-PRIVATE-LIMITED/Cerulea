export type SupportedLanguage = 'en' | 'hi' | 'es' | 'fr';

const ENGLISH_MESSAGES: Record<string, string> = {
  'studio.title': 'Cerulea Studio',
  'studio.myProjects': 'My Projects',
  'studio.projectSteps': 'Project Steps',
  'studio.smartContracts': 'Smart Contracts',
  'studio.blueprintDocument': 'Blueprint Document',
  'studio.disclosureLevel': 'Disclosure Level',
  'studio.disclosureNote': 'Moving between levels changes nothing in the system.',
  'studio.level.template': '1 · Template',
  'studio.level.outcomes': '2 · Outcomes',
  'studio.level.designer': '3 · Designer',
  'studio.level.blueprint': '4 · Blueprint',
  'studio.step.foundation': 'Foundation',
  'studio.step.blueprint': 'Blueprint',
  'studio.step.dataSchema': 'Data schema',
  'studio.step.economics': 'Economics',
  'studio.step.integrations': 'Integrations',
  'studio.step.deployUi': 'Deploy & UI',
  'studio.step.interfaceBuilder': 'Interface builder',
  'studio.step.verifyDeploy': 'Verify and deploy',
  'studio.anyAreaDirect': 'Any area opens directly',
  'studio.tip.arrows': 'Tip: use ← / → to navigate steps',
  'division.chooser.title': 'Choose a division',
  'division.chooser.subtitle':
    'Each division opens Cerulea Studio tuned for its audience, templates, tiers and network rules.',
  'autosave.saving': 'Saving…',
  'autosave.saved': 'Saved',
  'autosave.failed': 'Save failed',
  'autosave.idle': 'Idle',
  'account.profile': 'My Profile',
  'account.dashboard': 'Dashboard',
  'account.signOut': 'Sign Out',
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
