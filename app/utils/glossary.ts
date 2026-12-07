/*
 * Glossaire d'une formation : une fiche courte par élément des scènes (etcd, broker, KTable…).
 * Un clic sur l'élément dans une scène ouvre sa fiche, quelle que soit la leçon.
 *
 * Une fiche se retrouve d'après le nom, l'étiquette ou l'identifiant de l'élément
 * (motifs), ou par la clé `info` posée explicitement dans la spec (`info: null` l'exclut).
 */
import { marked } from 'marked';
import type { Spec, SpecType } from '@zenika-visual-training/engine/types';

export interface FicheDef {
  titre: string;
  /** Deux ou trois phrases, en Markdown (gras, code). */
  texte: string;
  /** Motifs reconnus dans le nom, l'étiquette ou l'identifiant d'un élément. */
  motifs: readonly RegExp[];
  /** Limite la fiche à certaines formes (un cylindre « produits » est une table, une dalle un topic). */
  types?: readonly SpecType[];
  /** Leçon qui explique l'élément en détail (son slug). */
  lecon?: string;
}

export interface Fiche {
  key: string;
  titre: string;
  html: string;
  lecon: string | null;
}

export interface Glossaire {
  fiche(key: string): Fiche | undefined;
  /** Clé de la fiche d'un élément de scène, ou null s'il n'en a pas. */
  resolve(spec: Spec): string | null;
}

/** Texte comparé aux motifs : nom, première ligne de l'étiquette, identifiant. */
function names(spec: Spec): string[] {
  const label = typeof spec.label === 'string' ? spec.label.split('\n')[0] : undefined;
  const name = 'name' in spec ? spec.name : undefined;
  return [name, label, spec.id].filter((n): n is string => Boolean(n)).map((n) => n.trim());
}

export function defineGlossaire(defs: Readonly<Record<string, FicheDef>>): Glossaire {
  const fiches = new Map<string, Fiche>(
    Object.entries(defs).map(([key, d]) => [
      key,
      {
        key,
        titre: d.titre,
        html: marked.parseInline(d.texte, { async: false }),
        lecon: d.lecon ?? null,
      },
    ]),
  );
  const rules = Object.entries(defs);
  return {
    fiche: (key) => fiches.get(key),
    resolve(spec) {
      if (spec.info !== undefined) return spec.info && fiches.has(spec.info) ? spec.info : null;
      // les cartes sont déjà du texte explicatif
      if (spec.type === 'card') return null;
      for (const text of names(spec))
        for (const [key, d] of rules)
          if ((!d.types || d.types.includes(spec.type)) && d.motifs.some((m) => m.test(text)))
            return key;
      return null;
    },
  };
}

export const EMPTY_GLOSSAIRE: Glossaire = { fiche: () => undefined, resolve: () => null };
