import type { Formation } from './course';

interface CourseSchema {
  '@type': 'Course';
  name: string;
  description: string;
  inLanguage: 'fr';
  url: string;
  provider: { '@type': 'Organization'; name: string; url: string };
}

export function courseSchema(formation: Formation, url: string): CourseSchema {
  return {
    '@type': 'Course',
    name: formation.titre,
    description: formation.accroche,
    inLanguage: 'fr',
    url,
    provider: { '@type': 'Organization', name: 'Zenika', url: 'https://www.zenika.com/' },
  };
}
