/* Leçons Markdown et scènes animées de la formation, chargées à la demande. */
import type { SceneDef } from '@zenika-visual-training/engine/types';
import { defineContent, type Lesson } from '~/utils/course';
import glossaire from './glossaire';

export default defineContent({
  lecons: import.meta.glob<Lesson>('./cours/*.md', {
    query: '?lesson',
    import: 'default',
    eager: true,
  }),
  scenes: import.meta.glob<SceneDef>('./scenes/*.ts', { import: 'default' }),
  glossaire,
  paquets: 'requests',
});
