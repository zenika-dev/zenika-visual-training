import type { PacketStyle, SceneDef } from '@zenika-visual-training/engine/types';
import { EMPTY_GLOSSAIRE, type Glossaire } from './glossary';
import type { CourseSequences } from './sequence';

export interface CalloutKind {
  cls: 'cle' | 'savoir' | 'attention';
  titre: string;
}
export interface Callout extends CalloutKind {
  html: string;
}

export const TYPES = {
  notion: 'Notion',
  probleme: 'Problème',
  solution: 'Solution',
  panne: 'Panne',
  compromis: 'Compromis',
  cas: 'Cas réel',
  avous: 'À vous',
  recap: 'Récap',
} as const;
export type StepType = keyof typeof TYPES;

export type ChangeSign = '+' | '~' | '-';
export interface Change {
  sign: ChangeSign;
  text: string;
}

export interface Step {
  index: number;
  id: string;
  titre: string;
  type: StepType;
  court: string;
  apprendre: string | null;
  change: Change[];
  html: string;
  callouts: Callout[];
}

export const LESSON_SECTIONS = [
  { id: 'cours', title: 'Cours' },
  { id: 'pratique', title: 'En pratique' },
  { id: 'streams', title: 'Kafka Streams' },
] as const;

export type LessonSection = (typeof LESSON_SECTIONS)[number]['id'];

export interface LessonHead {
  section: LessonSection;
  numero: number;
  titre: string;
  chapitre: string;
  resume: string;
  duree: string;
  niveau: string;
  /** Nom du fichier de scène, sans extension (formations/<slug>/scenes/<scene>.ts). */
  scene: string;
}
export interface Lesson extends LessonHead {
  slug: string;
  steps: Step[];
}

/** Chargeur paresseux d'un module de scène, tel que le renvoie `import.meta.glob`. */
export type SceneLoader = () => Promise<SceneDef>;

/**
 * Ce qu'une formation déclare dans `formations/<slug>/formation.ts`.
 * Ces informations sont légères : l'accueil les lit sans charger les leçons.
 */
export interface Formation {
  /** Adresse de la formation (/<slug>/) et préfixe de ses clés localStorage. */
  slug: string;
  /** Nom de la formation, par exemple « Kafka ». */
  titre: string;
  /** Ligne sous le titre dans la barre latérale. */
  sousTitre: string;
  /** Lettres affichées dans le logo. */
  logo: string;
  /** Présentation en une ou deux phrases, pour l'accueil et les aperçus de partage. */
  accroche: string;
  credits: { texte: string; lien: string; libelle: string };
}

export function defineFormation(f: Omit<Formation, 'credits'>): Formation {
  return {
    ...f,
    credits: {
      texte: 'Visuels et animations inspirés du cours interactif',
      lien: 'https://designed-to-scale.vercel.app/',
      libelle: 'System Design (Designed to Scale)',
    },
  };
}

/** Ce que déclare `formations/<slug>/contenu.ts` : les leçons précompilées et les scènes. */
export interface ContentDef {
  /** Modules générés par Vite à partir des leçons Markdown. */
  lecons: Readonly<Record<string, Lesson>>;
  /** `import.meta.glob<SceneDef>('./scenes/*.ts', { import: 'default' })` */
  scenes?: Readonly<Record<string, SceneLoader>>;
  sequences?: CourseSequences;
  /** Fiches ouvertes au clic sur les éléments des scènes. */
  glossaire?: Glossaire;
  /** Style des requêtes dans les scènes (bille en arc par défaut). */
  paquets?: PacketStyle;
}

export interface Content {
  lessons: readonly Lesson[];
  totalSteps: number;
  glossaire: Glossaire;
  paquets: PacketStyle;
  sequences?: CourseSequences;
  /** Charge la scène d'une leçon (côté navigateur uniquement). */
  loadScene(name: string): Promise<SceneDef | undefined>;
}

/** Une formation avec ses leçons chargées. */
export interface Course extends Formation, Content {}

export function defineContent(def: ContentDef): Content {
  const lessons = Object.values(def.lecons).sort((a, b) => a.numero - b.numero);
  if (!lessons.length) throw new Error('Aucune leçon dans cours/');
  const loaders = new Map(
    Object.entries(def.scenes ?? {}).map(([path, load]) => [
      (path.split('/').pop() ?? path).replace(/\.ts$/, ''),
      load,
    ]),
  );
  return {
    lessons,
    totalSteps: lessons.reduce((n, l) => n + l.steps.length, 0),
    glossaire: def.glossaire ?? EMPTY_GLOSSAIRE,
    paquets: def.paquets ?? 'classic',
    ...(def.sequences && { sequences: def.sequences }),
    async loadScene(name) {
      const load = loaders.get(name);
      return load ? await load() : undefined;
    },
  };
}
