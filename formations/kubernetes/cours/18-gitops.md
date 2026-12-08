---
numero: 18
titre: GitOps avec Flux et Argo CD
chapitre: Livrer en continu
resume: Git comme source de vérité, un agent dans le cluster qui tire et réconcilie, Flux en détail et Argo CD en comparaison.
duree: 45 min
niveau: Intermédiaire
scene: gitops
---

## Pousser ou tirer

id: push-pull · type: probleme · court: Push ou pull · apprendre: Pourquoi le cluster doit tirer ses déploiements
change: + Pipeline CI qui pousse | + Agent qui tire

Le déploiement classique : la CI construit l'image puis lance `kubectl apply` ou `helm upgrade` vers le cluster. C'est le modèle **push**.

Ses défauts :

- la CI détient des **droits d'administration** sur chaque cluster ;
- personne ne sait ce qui tourne réellement : un `kubectl edit` en urgence n'est écrit nulle part ;
- si le cluster est reconstruit, il faut rejouer tous les pipelines.

**GitOps** inverse le sens. Un agent **dans le cluster** lit un dépôt Git et applique ce qu'il y trouve, en boucle. C'est le modèle **pull** :

1. l'état voulu est **déclaratif** et **versionné** dans Git ;
2. un agent le **tire** et le **réconcilie** en continu ;
3. toute modification passe par un **commit** (donc une revue, un historique, un retour arrière par `git revert`).

> [!TIP]
> GitOps, c'est la boucle de réconciliation de Kubernetes étendue jusqu'à Git.

## Flux

id: flux · type: notion · court: Flux · apprendre: Sources, Kustomization et HelmRelease
change: + source-controller | + kustomize-controller | + helm-controller

**Flux** (projet gradué de la CNCF) est un ensemble de contrôleurs, chacun avec ses CRD :

| Contrôleur              | Ressource                                          | Rôle                                             |
| ----------------------- | -------------------------------------------------- | ------------------------------------------------ |
| source-controller       | `GitRepository`, `OCIRepository`, `HelmRepository` | Télécharger une source et en publier une archive |
| kustomize-controller    | `Kustomization`                                    | Appliquer un dossier (Kustomize ou YAML brut)    |
| helm-controller         | `HelmRelease`                                      | Installer et mettre à jour un chart Helm         |
| notification-controller | `Alert`, `Receiver`                                | Prévenir Slack, recevoir un webhook Git          |

```yaml
apiVersion: source.toolkit.fluxcd.io/v1
kind: GitRepository
metadata: { name: apps, namespace: flux-system }
spec:
  interval: 1m
  url: https://git.example.com/zenika/apps
  ref: { branch: main }
---
apiVersion: kustomize.toolkit.fluxcd.io/v1
kind: Kustomization
metadata: { name: web-prod, namespace: flux-system }
spec:
  interval: 10m
  sourceRef: { kind: GitRepository, name: apps }
  path: ./web/overlays/prod
  prune: true
  wait: true
```

```bash
flux bootstrap github --owner=zenika --repository=fleet --path=clusters/prod
flux get kustomizations
flux reconcile kustomization web-prod --with-source   # sans attendre l'intervalle
```

> [!NOTE]
> `flux bootstrap` installe Flux **et** écrit ses propres manifestes dans le dépôt : Flux se gère lui-même en GitOps.

## La dérive corrigée

id: derive · type: solution · court: Dérive · apprendre: Ce qui arrive aux changements faits à la main
change: + Bouton « kubectl edit » | + Bouton « git rm configmap.yaml »

Quelqu'un passe `replicas` de 3 à 1 avec `kubectl edit` en production. À la boucle suivante, le kustomize-controller réapplique ce que dit Git : **la dérive est corrigée**.

Avec `prune: true`, un objet **supprimé du dépôt** est aussi supprimé du cluster. Par exemple, le développeur retire la ConfigMap de l'overlay (et sa ligne dans `kustomization.yaml`) :

```bash
git rm web/overlays/prod/configmap.yaml
git commit -m "web : retire web-config" && git push
```

La ConfigMap `web-config` existe encore dans le namespace, mais plus dans Git : elle est **orpheline**. Au cycle suivant, Flux la supprime (_prune_). Sans `prune: true`, elle resterait indéfiniment dans le cluster.

```bash
flux diff kustomization web-prod --path ./web/overlays/prod   # ce qui changerait
flux suspend kustomization web-prod                           # pause pendant un incident
flux resume kustomization web-prod
```

> [!WARNING]
> En GitOps, un correctif appliqué à la main est **effacé** au prochain cycle. En urgence : `flux suspend`, corriger, puis reporter le correctif dans Git avant `flux resume`.

> [!TIP]
> Pour une `HelmRelease`, la correction de dérive s'active explicitement : `spec.driftDetection.mode: enabled`.

## Promouvoir entre environnements

id: promotion · type: cas · court: Promotion · apprendre: Dossiers par environnement et mise à jour d'images
change: + Dossiers par cluster | + Automatisation d'images

Un dépôt GitOps type range l'état de chaque cluster dans son dossier :

```text
apps/web/base/                   manifestes communs
apps/web/overlays/recette/       tag 1.5.0
apps/web/overlays/prod/          tag 1.4.2
clusters/recette/web.yaml        Kustomization → apps/web/overlays/recette
clusters/prod/web.yaml           Kustomization → apps/web/overlays/prod
```

**Promouvoir** une version, c'est une **pull request** qui change le tag dans `overlays/prod`. La revue de code devient la validation de mise en production, et `git log` devient le journal des déploiements.

Flux sait aussi faire ce commit lui-même : `ImageRepository` scrute le registre, `ImagePolicy` choisit le tag (semver `>=1.4.0`), `ImageUpdateAutomation` écrit le nouveau tag dans Git. Pratique pour la recette, à réserver avec prudence pour la production.

```yaml
# dans le manifeste, un marqueur indique où écrire le tag
image: registry.example.com/web:1.5.0 # {"$imagepolicy": "flux-system:web"}
```

> [!TIP]
> Dans un dépôt GitOps, on écrit un **tag précis** (ou un digest), jamais `latest` : sinon Git ne dit plus ce qui tourne.

## Et Argo CD ?

id: argocd · type: compromis · court: Argo CD · apprendre: Comparer Flux et Argo CD
change: + Argo CD et son interface | + Interrogation de Git ou webhook

**Argo CD** (CNCF, gradué lui aussi) suit les mêmes principes avec une autre approche : un serveur central, une **interface web** riche, et une ressource `Application`.

Pour savoir qu'un commit est arrivé, Argo CD **interroge le dépôt** toutes les 3 minutes par défaut (`timeout.reconciliation`). Pour réagir tout de suite, on configure un **webhook** chez le fournisseur Git (GitHub, GitLab…) : chaque push prévient Argo CD, qui compare alors le dépôt au cluster.

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata: { name: web-prod, namespace: argocd }
spec:
  project: default
  source:
    repoURL: https://git.example.com/zenika/apps
    targetRevision: main
    path: web/overlays/prod
  destination: { server: https://kubernetes.default.svc, namespace: prod }
  syncPolicy:
    automated: { prune: true, selfHeal: true }
```

|                          | Flux                                               | Argo CD                                             |
| ------------------------ | -------------------------------------------------- | --------------------------------------------------- |
| Forme                    | Contrôleurs et CRD, piloté par `flux` et `kubectl` | Serveur, API, interface web et CLI `argocd`         |
| Interface                | Aucune intégrée (Weave GitOps, Headlamp…)          | Arbre des ressources, diff, sync en un clic         |
| Multi-clusters           | Un Flux par cluster, en général                    | Un Argo CD central qui pilote plusieurs clusters    |
| Helm                     | `HelmRelease`, vraie release Helm                  | Chart rendu en manifestes (`helm template`)         |
| Générer des applications | Kustomization et variables                         | `ApplicationSet` (par cluster, par dossier, par PR) |
| Mises à jour d'images    | Contrôleurs intégrés                               | Argo CD Image Updater, projet à part                |

> [!TIP]
> Flux convient aux équipes plateforme qui veulent du « tout CRD », léger et composable. Argo CD convient quand les équipes de développement veulent **voir** et déclencher leurs déploiements dans une interface. Les deux lisent les mêmes dossiers Kustomize et Helm : le dépôt reste le même.
