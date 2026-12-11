/*
 * Les formations du site, dans l'ordre de l'accueil.
 * Pour en ajouter une : un dossier formations/<slug>/ avec formation.ts, contenu.ts,
 * cours/*.md et scenes/*.ts, puis une ligne ici.
 */
import type { Content, Formation } from '~/utils/course';
import authentification from './authentification/formation';
import kafka from './kafka/formation';
import kubernetes from './kubernetes/formation';

export interface FormationEntry extends Formation {
  /** Charge les leçons et les scènes : un fichier JavaScript par formation. */
  load: () => Promise<Content>;
}

export const FORMATIONS: readonly FormationEntry[] = [
  { ...kafka, load: async () => (await import('./kafka/contenu')).default },
  { ...kubernetes, load: async () => (await import('./kubernetes/contenu')).default },
  { ...authentification, load: async () => (await import('./authentification/contenu')).default },
];
