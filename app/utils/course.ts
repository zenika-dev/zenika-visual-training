/*
 * Chargement d'un cours : chaque fichier formations/<slug>/cours/*.md est une leçon.
 *
 * Format d'un fichier :
 *   ---                      en-tête YAML (numero, titre, chapitre, resume, duree, niveau, scene)
 *   ---
 *   ## Titre de l'étape
 *   id: x · type: probleme · court: Libellé court · apprendre: Objectif (optionnel)
 *   change: + ajout | ~ modification | - retrait            (optionnel)
 *   Texte en Markdown, encadrés > [!TIP] / > [!NOTE] / > [!WARNING]
 */
import { parse as parseYaml } from 'yaml';
import { Marked } from 'marked';
import { markedHighlight } from 'marked-highlight';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import java from 'highlight.js/lib/languages/java';
import properties from 'highlight.js/lib/languages/properties';
import yaml from 'highlight.js/lib/languages/yaml';
import type { PacketStyle, SceneDef } from '@zenika-visual-training/engine/types';
import { EMPTY_GLOSSAIRE, type Glossaire } from './glossary';

interface CalloutKind {
  cls: 'cle' | 'savoir' | 'attention';
  titre: string;
}
export interface Callout extends CalloutKind {
  html: string;
}

// Coloration des blocs de code : seuls les langages utilisés dans les cours sont chargés.
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('java', java);
hljs.registerLanguage('properties', properties);
hljs.registerLanguage('yaml', yaml);
const marked = new Marked(
  markedHighlight({
    emptyLangClass: 'hljs',
    langPrefix: 'hljs language-',
    highlight: (code, lang) =>
      hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : code,
  }),
);

const NOTE: CalloutKind = { cls: 'savoir', titre: 'Bon à savoir' };
const CALLOUTS: Readonly<Record<string, CalloutKind>> = {
  TIP: { cls: 'cle', titre: 'Idée clé' },
  NOTE,
  WARNING: { cls: 'attention', titre: 'Attention' },
  IMPORTANT: { cls: 'attention', titre: 'Important' },
  CAUTION: { cls: 'attention', titre: 'Attention' },
};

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
const isStepType = (t: string): t is StepType => Object.hasOwn(TYPES, t);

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

interface Meta {
  id?: string;
  type?: string;
  court?: string;
  apprendre?: string;
  change?: Change[];
}
const META_KEYS = ['id', 'type', 'court', 'apprendre'] as const;
type MetaKey = (typeof META_KEYS)[number];
const isMetaKey = (k: string): k is MetaKey => (META_KEYS as readonly string[]).includes(k);
const isSign = (c: string | undefined): c is ChangeSign => c === '+' || c === '~' || c === '-';

function parseMeta(lines: string[]): Meta {
  const meta: Meta = {};
  for (
    let line = lines[0];
    line !== undefined && /^\s*(id|type|court|apprendre|change)\s*:/.test(line);
    line = lines[0]
  ) {
    lines.shift();
    if (line.trim().startsWith('change:')) {
      meta.change = line
        .replace(/^\s*change:\s*/, '')
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => ({ sign: isSign(s[0]) ? s[0] : '~', text: s.replace(/^[+~-]\s*/, '') }));
      continue;
    }
    for (const part of line.split('·')) {
      const m = /^\s*(\w+)\s*:\s*(.*?)\s*$/.exec(part);
      const key = m?.[1],
        value = m?.[2];
      if (key !== undefined && value !== undefined && isMetaKey(key)) meta[key] = value;
    }
  }
  return meta;
}

function renderBody(md: string): { html: string; callouts: Callout[] } {
  const callouts: Callout[] = [];
  // extrait les encadrés « > [!TIP] » avant le rendu Markdown
  const src = md.replace(
    /(^> \[!(\w+)\][^\n]*\n(?:^>.*\n?)*)/gm,
    (block: string, _all: string, kind: string) => {
      const text = block
        .split('\n')
        .slice(1)
        .map((l) => l.replace(/^>\s?/, ''))
        .join('\n')
        .trim();
      callouts.push({
        ...(CALLOUTS[kind.toUpperCase()] ?? NOTE),
        html: marked.parseInline(text, { async: false }),
      });
      return '';
    },
  );
  return { html: marked.parse(src.trim(), { async: false }), callouts };
}

/** Vérifie l'en-tête YAML : une erreur claire vaut mieux qu'une leçon à moitié affichée. */
function parseHead(path: string, yaml: string): LessonHead {
  const h: unknown = parseYaml(yaml);
  if (typeof h !== 'object' || h === null) throw new Error(`${path} : en-tête YAML manquant`);
  const r = h as Record<string, unknown>;
  const str = (k: keyof LessonHead): string => {
    const v = r[k];
    if (typeof v !== 'string' || !v)
      throw new Error(`${path} : « ${k} » doit être un texte non vide`);
    return v;
  };
  const numero = r['numero'];
  if (typeof numero !== 'number') throw new Error(`${path} : « numero » doit être un nombre`);
  const section = LESSON_SECTIONS.find(({ id }) => id === (r['section'] ?? 'cours'))?.id;
  if (!section)
    throw new Error(
      `${path} : « section » doit valoir ${LESSON_SECTIONS.map(({ id }) => id).join(', ')}`,
    );
  return {
    numero,
    section,
    titre: str('titre'),
    chapitre: str('chapitre'),
    resume: str('resume'),
    duree: str('duree'),
    niveau: str('niveau'),
    scene: str('scene'),
  };
}

function parseLesson(path: string, raw: string): Lesson {
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(raw);
  if (!fm?.[1]) throw new Error(`${path} : en-tête YAML (--- … ---) manquant`);
  const head = parseHead(path, fm[1]);
  const steps = raw
    .slice(fm[0].length)
    .split(/^## /m)
    .slice(1)
    .map((chunk, i): Step => {
      const lines = chunk.split('\n');
      const titre = (lines.shift() ?? '').trim();
      while (lines[0] !== undefined && !lines[0].trim()) lines.shift();
      const meta = parseMeta(lines);
      const type = meta.type ?? 'solution';
      if (!isStepType(type)) throw new Error(`${path} : type d'étape inconnu « ${type} »`);
      const { html, callouts } = renderBody(lines.join('\n') + '\n');
      return {
        index: i,
        id: meta.id ?? 'etape' + (i + 1),
        titre,
        type,
        court: meta.court ?? titre,
        apprendre: meta.apprendre ?? null,
        change: meta.change ?? [],
        html,
        callouts,
      };
    });
  const slug = (path.split('/').pop() ?? path).replace(/\.md$/, '').replace(/^\d+-/, '');
  return { slug, ...head, steps };
}

/** Charge les leçons à partir des fichiers Markdown bruts, triées par numéro. */
export function parseLessons(files: Readonly<Record<string, string>>): readonly Lesson[] {
  return Object.entries(files)
    .map(([path, raw]) => parseLesson(path, raw))
    .sort((a, b) => a.numero - b.numero);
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

/** Ce que déclare `formations/<slug>/contenu.ts` : les leçons Markdown et les scènes. */
export interface ContentDef {
  /** `import.meta.glob('./cours/*.md', { query: '?raw', import: 'default', eager: true })` */
  fichiers: Readonly<Record<string, string>>;
  /** `import.meta.glob<SceneDef>('./scenes/*.ts', { import: 'default' })` */
  scenes: Readonly<Record<string, SceneLoader>>;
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
  /** Charge la scène d'une leçon (côté navigateur uniquement). */
  loadScene(name: string): Promise<SceneDef | undefined>;
}

/** Une formation avec ses leçons chargées. */
export interface Course extends Formation, Content {}

export function defineContent(def: ContentDef): Content {
  const lessons = parseLessons(def.fichiers);
  if (!lessons.length) throw new Error('Aucune leçon dans cours/');
  const loaders = new Map(
    Object.entries(def.scenes).map(([path, load]) => [
      (path.split('/').pop() ?? path).replace(/\.ts$/, ''),
      load,
    ]),
  );
  return {
    lessons,
    totalSteps: lessons.reduce((n, l) => n + l.steps.length, 0),
    glossaire: def.glossaire ?? EMPTY_GLOSSAIRE,
    paquets: def.paquets ?? 'classic',
    async loadScene(name) {
      const load = loaders.get(name);
      return load ? await load() : undefined;
    },
  };
}
