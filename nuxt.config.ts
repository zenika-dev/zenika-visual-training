/*
 * Le site des formations interactives de Zenika, généré en statique avec Nuxt.
 *
 *   /                              accueil : la liste des formations
 *   /<formation>                   page d'une formation : ses leçons
 *   /<formation>/<leçon>/<étape>   une étape animée
 *
 * `nuxt generate` pré-génère une page HTML par adresse ; nginx sert le résultat.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defineNuxtConfig } from 'nuxt/config';

/** Toutes les adresses à pré-générer, lues dans formations/<slug>/cours/*.md. */
function siteRoutes(rootDir: string): string[] {
  const root = join(rootDir, 'formations');
  return readdirSync(root)
    .filter((f) => statSync(join(root, f)).isDirectory())
    .flatMap((formation) => {
      const dir = join(root, formation, 'cours');
      const steps = readdirSync(dir)
        .filter((f) => f.endsWith('.md'))
        .flatMap((f) => {
          const slug = f.replace(/\.md$/, '').replace(/^\d+-/, '');
          const n = readFileSync(join(dir, f), 'utf8').match(/^## /gm)?.length ?? 0;
          return Array.from({ length: n }, (_, i) => `/${formation}/${slug}/${i + 1}`);
        });
      return [`/${formation}`, ...steps];
    });
}

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  ssr: true,
  // Imports explicites partout : le code reste lisible et analysable sans magie.
  imports: { autoImport: false },
  components: { dirs: [] },
  css: ['@fontsource-variable/nunito', '~/assets/style.css'],
  build: { transpile: ['@en-mouvement/engine'] },
  app: {
    head: {
      htmlAttrs: { lang: 'fr' },
      titleTemplate: '%s',
      meta: [{ name: 'theme-color', content: '#121212' }],
    },
  },
  nitro: { preset: 'static' },
  site: { name: 'Formations interactives · Zenika' },
  ogImage: {
    zeroRuntime: true,
    defaults: { width: 1200, height: 630 },
    includeTwitter: true,
  },
  typescript: {
    strict: true,
    tsConfig: {
      compilerOptions: {
        noUncheckedIndexedAccess: true,
        exactOptionalPropertyTypes: true,
        noImplicitOverride: true,
        noImplicitReturns: true,
        noFallthroughCasesInSwitch: true,
        noUnusedLocals: true,
        noUnusedParameters: true,
        noPropertyAccessFromIndexSignature: true,
        useUnknownInCatchVariables: true,
      },
      // les formations vivent hors de app/ : on les vérifie avec le reste
      include: ['../formations/**/*'],
    },
  },
  modules: [
    'nuxt-og-image',
    'nuxt-jsonld',
    (_options, nuxt) => {
      const routes = siteRoutes(nuxt.options.rootDir);
      nuxt.hook('nitro:config', (config) => {
        config.prerender ??= {};
        config.prerender.routes = [...(config.prerender.routes ?? []), '/', ...routes];
      });
    },
  ],
});
