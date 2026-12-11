import { defineContent, type Lesson } from '~/utils/course';
import deploiement from './scenes/deploiement';
import identite from './scenes/identite';
import jetons from './scenes/jetons';
import oidc from './scenes/oidc';
import securite from './scenes/securite';
import sessions from './scenes/sessions';
import sso from './scenes/sso';

export default defineContent({
  lecons: import.meta.glob<Lesson>('./cours/*.md', {
    query: '?lesson',
    import: 'default',
    eager: true,
  }),
  sequences: { deploiement, identite, jetons, oidc, securite, sessions, sso },
});
