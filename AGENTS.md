# Consignes du projet

Un seul site Nuxt de formations interactives, généré en statique (SSG) et servi par nginx (image Docker déployée sur Coolify). Adresses : `/` (accueil), `/<formation>` (page d'une formation), `/<formation>/<leçon>/<étape>`.

- `app/` : l'application Nuxt (pages, coquille, sommaire, guide, styles Zenika, lecture des leçons Markdown dans `app/utils/course.ts`).
- `formations/index.ts` : la liste des formations. Chacune a son dossier `formations/<slug>/` : `formation.ts` (`defineFormation`, informations légères lues par l'accueil), `contenu.ts` (`defineContent`, chargé à la demande), des leçons `cours/NN-slug.md` et une scène par leçon dans `scenes/`.
- `packages/engine` : moteur d'animation isométrique (SVG et GSAP), sans dépendance à Nuxt.
- Les composants lisent la formation courante avec `useCourse()` : la page la charge (`loadCourse`) puis la fournit (`provideCourse`).

## TypeScript strict

- Conserve les options strictes des `tsconfig`. Corrige une erreur à sa source et garde les types cohérents entre les scènes, le moteur et les composants Vue.
- Traite les données externes comme `unknown`. Valide leur structure à l'exécution avant de les transmettre au code métier, notamment pour le front matter YAML et les modules chargés dynamiquement.
- Utilise des gardes de type pour affiner les valeurs et `satisfies` pour vérifier la forme d'un objet littéral. Les conversions forcées (`as unknown as T`), `any`, l'assertion non nulle (`!`) et les directives qui masquent une erreur TypeScript sont interdits.
- Traite explicitement l'absence d'une valeur issue d'un tableau, d'un dictionnaire ou d'une recherche DOM. Omets les propriétés optionnelles absentes quand leur type exclut `undefined`.
- Type les paramètres et les retours des fonctions exportées. Laisse TypeScript inférer les types locaux évidents et utilise `import type` pour les imports de types. Déclare les props et événements Vue avec des types explicites.
- Attends les promesses ou traite leur rejet explicitement.

## Nuxt

- Les imports automatiques sont désactivés : importe explicitement depuis `vue`, `#app`, `#imports` et `#components`.
- Le site est pré-généré : le HTML doit être identique côté serveur et client. Lis `localStorage`, `matchMedia` et tout ce qui dépend du navigateur dans `onMounted`. Le moteur d'animation ne tourne que côté client.
- Les adresses à pré-générer sont déduites des fichiers Markdown (`nuxt.config.ts`) : ajouter une leçon ne demande aucune déclaration de route.

## Interactions de l'interface

Utilise les composants et raccourcis de UI SDK pour les interactions Vue. Consulte `node_modules/@ui-sdk/vue/docs/llms.txt` et la page du composant concerné avant d'en modifier le comportement.

## Interactions des scènes

- Utilise XState quand les transitions dépendent de la phase de simulation, par exemple si un clic peut arriver pendant une opération en cours. Centralise les règles dans la machine et relie les boutons et les animations par des événements nommés. Pour un réglage indépendant, garde un gestionnaire TypeScript typé.
- Planifie les délais de simulation avec `World.after()` pour suivre la pause et la vitesse. Arrête l’acteur avec `World.onReset()` pour que « Rejouer » et la navigation recréent la simulation.

## Avant de terminer

Applique Oxfmt aux fichiers modifiés (`pnpm format`) et lance `pnpm check` à la racine. Corrige les erreurs de type, de lint et de formatage liées à la modification.
