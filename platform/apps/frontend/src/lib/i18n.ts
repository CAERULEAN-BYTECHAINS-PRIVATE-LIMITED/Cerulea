export type SupportedLanguage = 'en' | 'hi' | 'es' | 'fr';

const ENGLISH_MESSAGES: Record<string, string> = {
  'studio.title': 'Cerulea Studio',
  'studio.myProjects': 'My Projects',
  'studio.projectSteps': 'Project Steps',
  'studio.smartContracts': 'Smart Contracts',
  'studio.disclosureLevel': 'Disclosure Level',
  'studio.disclosureNote': 'Moving between levels changes nothing in the system.',
  'studio.step.foundation': 'Foundation',
  'studio.step.blueprint': 'Blueprint',
  'studio.step.dataSchema': 'Data schema',
  'studio.step.economics': 'Economics',
  'studio.step.integrations': 'Integrations',
  'studio.step.interfaceBuilder': 'Deploy & UI: Interface Builder',
  'studio.step.verifyDeploy': 'Deploy & UI: Verify & Deploy',
  'division.chooser.title': 'Choose a division',
  'division.chooser.subtitle':
    'Each division opens Cerulea Studio tuned for its audience, templates, tiers and network rules.',
  'autosave.saving': 'Saving',
  'autosave.saved': 'Saved',
  'autosave.failed': 'Save failed',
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
