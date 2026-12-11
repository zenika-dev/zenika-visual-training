/*
 * Le site des formations interactives de Zenika, généré en statique avec Nuxt.
 *
 *   /                              accueil : la liste des formations
 *   /<formation>                   page d'une formation : ses leçons
 *   /<formation>/<leçon>/<étape>   une étape animée
 *
 * `nuxt generate` pré-génère une page HTML par adresse ; GitHub Pages sert le résultat.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defineNuxtConfig } from 'nuxt/config';
import { parseLesson } from './build/parse-lesson';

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
      return [
        `/${formation}`,
        ...(formation === 'kafka'
          ? ['/kafka/simulateur', '/kafka/simulateur/flux', '/kafka/simulateur/cluster']
          : []),
        ...steps,
      ];
    });
}

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  // Nuxt DevTools : panneau d'inspection dans le navigateur, uniquement avec `pnpm dev`.
  devtools: { enabled: true },
  ssr: true,
  // Imports explicites partout : le code reste lisible et analysable sans magie.
  imports: { autoImport: false },
  components: { dirs: [] },
  css: ['@fontsource-variable/nunito', '~/assets/style.css'],
  // Le premier affichage ne dépend pas du téléchargement de la feuille globale.
  features: { inlineStyles: true },
  vite: {
    plugins: [
      {
        name: 'en-mouvement:sourcemaps-css',
        config(config) {
          // Nuxt 4.7.1 transmet encore l’ancienne option aux builds client et serveur.
          const { css } = config;
          if (css?.devSourcemap === undefined) return undefined;
          const legacy = css.devSourcemap;
          delete css.devSourcemap;
          const sourcemap = config.dev?.sourcemap;
          if (typeof sourcemap === 'boolean') return undefined;
          return { dev: { sourcemap: { css: legacy, ...sourcemap } } };
        },
      },
      {
        name: 'en-mouvement:lecon-markdown',
        enforce: 'pre',
        load(id) {
          const suffix = '.md?lesson';
          if (!id.endsWith(suffix)) return null;
          const path = id.slice(0, -'?lesson'.length);
          this.addWatchFile(path);
          return `export default ${JSON.stringify(parseLesson(path, readFileSync(path, 'utf8')))};`;
        },
      },
    ],
  },
  build: { transpile: ['@zenika-visual-training/engine'] },
  app: {
    head: {
      htmlAttrs: { lang: 'fr' },
      titleTemplate: '%s',
      meta: [
        { name: 'theme-color', content: '#121212' },
        // Seul l'autre en-tête de sécurité qu'une balise <meta> peut remplacer.
        { name: 'referrer', content: 'strict-origin-when-cross-origin' },
      ],
    },
  },
  nitro: { preset: 'static' },
  // GitHub Pages redirige /kafka vers /kafka/ : les liens et les URL canoniques gardent le « / » final.
  experimental: { defaults: { nuxtLink: { trailingSlash: 'append' } } },
  site: {
    // Origine publique ; le workflow Pages la fournit aussi via NUXT_SITE_URL.
    url: 'https://zenika-dev.github.io',
    name: 'Formations interactives · Zenika',
    description: 'Des formations interactives où chaque notion devient une animation.',
    defaultLocale: 'fr',
    trailingSlash: true,
  },
  // GitHub Pages ne permet pas d'envoyer d'en-têtes HTTP : la CSP passe dans une balise <meta>,
  // avec l'empreinte de chaque script calculée à la génération. Les protections serveur
  // (limite de débit, taille des requêtes, CORS…) n'ont pas de sens pour un site statique.
  security: {
    nonce: false,
    removeLoggers: false,
    sri: true,
    ssg: { meta: true, hashScripts: true, hashStyles: false, exportToPresets: false },
    rateLimiter: false,
    requestSizeLimiter: false,
    xssValidator: false,
    corsHandler: false,
    allowedMethodsRestricter: false,
    headers: {
      contentSecurityPolicy: {
        'default-src': ["'self'"],
        'base-uri': ["'none'"],
        'connect-src': ["'self'"],
        'font-src': ["'self'"],
        'form-action': ["'none'"],
        'img-src': ["'self'", 'data:'],
        'manifest-src': ["'self'"],
        'media-src': ["'self'"],
        'object-src': ["'none'"],
        'script-src': ["'self'", "'strict-dynamic'"],
        'script-src-attr': ["'none'"],
        // Vue et GSAP posent des attributs style : les styles inline restent permis.
        'style-src': ["'self'", "'unsafe-inline'"],
        'worker-src': ["'self'"],
      },
    },
  },
  // En dev, Vite injecte ses propres scripts (client HMR, modules non regroupés) : pas de CSP.
  $development: { security: { enabled: false } },
  // Slack n'affiche la grande image d'un aperçu qu'avec twitter:card = summary_large_image :
  // on garde donc les balises twitter:* générées par nuxt-seo-utils et nuxt-og-image.
  sitemap: { zeroRuntime: true },
  // Un robots.txt n'est lu qu'à la racine du domaine : sous /zenika-visual-training/ il serait ignoré.
  // Le module garde les balises <meta name="robots"> de chaque page.
  robots: { robotsTxt: false },
  ogImage: {
    zeroRuntime: true,
    defaults: { width: 1200, height: 630 },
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
      include: ['../formations/**/*', '../build/**/*'],
    },
  },
  modules: [
    'nuxt-security',
    '@nuxtjs/robots',
    '@nuxtjs/sitemap',
    'nuxt-seo-utils',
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
