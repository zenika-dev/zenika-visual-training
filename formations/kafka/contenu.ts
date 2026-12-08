/* Leçons Markdown et scènes animées de la formation, chargées à la demande. */
import type { SceneDef } from '@zenika-visual-training/engine/types';
import { defineContent } from '~/utils/course';
import glossaire from './glossaire';

export default defineContent({
  fichiers: import.meta.glob<string>('./cours/*.md', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  scenes: import.meta.glob<SceneDef>('./scenes/*.ts', { import: 'default' }),
  glossaire,
  paquets: 'requests',
});
