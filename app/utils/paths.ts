/* Adresses du site : /<formation>/ puis /<formation>/<leçon>/<numéro d'étape à partir de 1>. */
import type { Formation, Lesson } from './course';

export function formationPath(f: Pick<Formation, 'slug'>): string {
  return `/${f.slug}`;
}

export function stepPath(f: Pick<Formation, 'slug'>, lesson: Lesson, index: number): string {
  return `/${f.slug}/${lesson.slug}/${index + 1}`;
}

/** Un paramètre d'adresse, toujours sous forme de texte. */
export function routeParam(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}
