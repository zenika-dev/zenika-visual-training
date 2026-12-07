# Formations interactives Zenika

Des formations Zenika interactives où chaque notion est une animation : Kafka et Kubernetes.

Un seul site Nuxt, entièrement pré-généré (SSG) :

| Adresse                        | Page                              |
| ------------------------------ | --------------------------------- |
| `/`                            | Accueil : la liste des formations |
| `/<formation>`                 | Une formation et ses leçons       |
| `/<formation>/<leçon>/<étape>` | Une étape animée                  |

## Démarrer

```bash
pnpm install
pnpm dev        # tout le site : http://localhost:3000
pnpm generate   # génère le site statique dans .output/public
pnpm preview    # sert le site généré, comme en production
```

## Structure

| Dossier               | Rôle                                                                      |
| --------------------- | ------------------------------------------------------------------------- |
| `app/`                | Application Nuxt : pages, coquille, sommaire, guide, thème Zenika         |
| `formations/index.ts` | La liste des formations, dans l'ordre de l'accueil                        |
| `formations/<slug>/`  | Une formation : `formation.ts`, `contenu.ts`, `cours/*.md`, `scenes/*.ts` |
| `packages/engine`     | Moteur d'animation isométrique (SVG, GSAP)                                |
| `public/`             | Fichiers servis tels quels (images d'aperçu)                              |

Le plan de la formation Kubernetes est dans `formations/kubernetes/PLAN.md`.

## Écrire une leçon

Une leçon est un fichier `formations/<formation>/cours/NN-slug.md` : un en-tête YAML (numéro, titre, chapitre, résumé, durée, niveau, scène, et `section` pour les leçons en pratique ou Kafka Streams), puis une section `## Titre` par étape avec sa ligne de méta :

```md
id: control-plane · type: notion · court: Control plane · apprendre: Le rôle du control plane
change: + kube-apiserver | ~ Les machines deviennent des nœuds
```

La scène `formations/<formation>/scenes/<scene>.ts` exporte `defineScene({ steps: { <id>(w) { … } } })` : une fonction par étape.

Dans les étapes qui utilisent XState, les boutons et les animations envoient des événements nommés. `World.after()` garde les délais synchronisés avec la pause et la vitesse, et `World.onReset()` arrête l’acteur quand l’étape est rejouée ou quittée. Les tests de transition se lancent avec `node --test 'formations/**/*.test.ts'`.

## Ajouter une formation

1. Créer `formations/<slug>/` avec `formation.ts` (`defineFormation` : titre, logo, accroche), `contenu.ts` (copie de celui d'une autre formation), `cours/` et `scenes/`.
2. L'ajouter à `formations/index.ts`.

Les adresses à pré-générer sont lues dans les fichiers Markdown : aucune route à déclarer.

## Publier sur GitHub Pages

À chaque push sur `main`, le workflow `.github/workflows/pages.yml` vérifie le code, lit l’origine et le préfixe configurés dans GitHub Pages, puis génère et publie le site. L’origine publique sert notamment à construire les URL absolues des aperçus de partage.

Le référencement et la sécurité passent par des modules Nuxt, sans fichier à tenir à la main :

- `@nuxtjs/sitemap` génère `sitemap.xml` à partir des pages pré-générées ;
- `nuxt-seo-utils` ajoute l'URL canonique et `og:url` à chaque page ; `@nuxtjs/robots` les balises `robots` ;
- `nuxt-security` écrit la Content-Security-Policy dans une balise `<meta>` (GitHub Pages n'envoie pas d'en-têtes personnalisés), avec l'empreinte de chaque script calculée à la génération.

Un `robots.txt` n'est lu qu'à la racine du domaine : sous `/zenika-visual-training/`, il n'y en a pas. Pour le référencement, déclarez `sitemap.xml` dans Google Search Console.

Les liens passent par `NuxtLink` ou par `useBase()` (`app/composables/useBase.ts`) : n'écrivez pas `/…` en dur dans le code. Les liens absolus du Markdown (`[Kafka](/kafka)`) sont réécrits à l'affichage.

En local :

```bash
pnpm check      # types, lint, formatage
pnpm generate   # génère le site dans .output/public
```
