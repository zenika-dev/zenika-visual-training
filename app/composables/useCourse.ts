/*
 * La formation courante. La page la charge d'après l'adresse (/<formation>/…) puis la
 * fournit à ses composants : sommaire, scène et guide la lisent avec useCourse().
 */
import { inject, provide, type InjectionKey } from 'vue';
import { FORMATIONS, type FormationEntry } from '~~/formations';
import type { Course } from '../utils/course';

const KEY: InjectionKey<Course> = Symbol('formation');
const cache = new Map<string, Promise<Course>>();

export function findFormation(slug: string): FormationEntry | undefined {
  return FORMATIONS.find((f) => f.slug === slug);
}

/** Charge une formation une seule fois, même si plusieurs pages la demandent. */
export function loadCourse(slug: string): Promise<Course> | undefined {
  const entry = findFormation(slug);
  if (!entry) return undefined;
  let course = cache.get(slug);
  if (!course) {
    const { load, ...meta } = entry;
    course = load().then((content) => ({ ...meta, ...content }));
    cache.set(slug, course);
  }
  return course;
}

export function provideCourse(course: Course): void {
  provide(KEY, course);
}

export function useCourse(): Course {
  const course = inject(KEY);
  if (!course) throw new Error('useCourse() hors d’une page de formation');
  return course;
}
