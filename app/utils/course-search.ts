import type { Course } from './course';
import { stepPath } from './paths';

export interface SearchEntry {
  path: string;
  title: string;
  lesson: string;
  summary: string;
  body: string;
  search: { title: string; lesson: string; body: string };
}

export interface SearchResult extends SearchEntry {
  excerpt?: string;
}

interface SearchSegment {
  text: string;
  match: boolean;
}

const normalize = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const graphemes = new Intl.Segmenter('fr', { granularity: 'grapheme' });

export function highlightSearch(text: string, query: string): SearchSegment[] {
  const terms = normalize(query.trim()).split(/\s+/u).filter(Boolean);
  if (!terms.length) return [{ text, match: false }];

  const normalized = normalize(text);
  const matches = new Uint8Array(normalized.length);
  for (const term of terms)
    for (let i = normalized.indexOf(term); i >= 0; i = normalized.indexOf(term, i + 1))
      matches.fill(1, i, i + term.length);

  const segments: SearchSegment[] = [];
  let start = 0;
  for (const { segment } of graphemes.segment(text)) {
    const end = start + normalize(segment).length;
    const match = matches.subarray(start, end).includes(1);
    const previous = segments.at(-1);
    if (previous?.match === match) previous.text += segment;
    else segments.push({ text: segment, match });
    start = end;
  }
  return segments;
}

export function indexCourse(course: Course, readHtml: (html: string) => string): SearchEntry[] {
  return course.lessons.flatMap((lesson) =>
    lesson.steps.map((step) => {
      const body = [
        readHtml(step.html),
        ...step.callouts.map((callout) => readHtml(callout.html)),
        ...step.change.map((change) => change.text),
      ]
        .join(' ')
        .replace(/\s+/gu, ' ')
        .trim();
      const summary = step.apprendre ?? lesson.resume;
      return {
        path: stepPath(course, lesson, step.index),
        title: step.titre,
        lesson: lesson.titre,
        summary,
        body,
        search: {
          title: normalize(`${step.titre} ${step.court}`),
          lesson: normalize(`${lesson.titre} ${lesson.chapitre} ${summary}`),
          body: normalize(body),
        },
      };
    }),
  );
}

function excerpt(body: string, terms: readonly string[]): string | undefined {
  const words = body.split(' ');
  const match = words.findIndex((word) => terms.some((term) => normalize(word).includes(term)));
  if (match < 0) return undefined;
  const start = Math.max(0, match - 5);
  const end = start + 18;
  return `${start ? '…' : ''}${words.slice(start, end).join(' ')}${end < words.length ? '…' : ''}`;
}

export function searchCourse(entries: readonly SearchEntry[], query: string): SearchResult[] {
  const phrase = normalize(query.trim()).replace(/\s+/gu, ' ');
  if (!phrase) return entries.slice(0, 7);
  const terms = [...new Set(phrase.split(' '))];

  return entries
    .map((entry) => {
      const { title, lesson, body } = entry.search;
      const weights = terms.map((term) => {
        if (title.includes(term)) return 8;
        if (lesson.includes(term)) return 4;
        return body.includes(term) ? 1 : 0;
      });
      const score = weights.includes(0)
        ? 0
        : weights.reduce((sum, weight) => sum + weight, title.includes(phrase) ? 12 : 0);
      return { entry, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 24)
    .map(({ entry }) => {
      const preview = excerpt(entry.body, terms);
      return preview ? { ...entry, excerpt: preview } : entry;
    });
}
