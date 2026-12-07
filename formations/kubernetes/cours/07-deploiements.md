---
numero: 7
titre: Déployer sans coupure
chapitre: Stratégies de déploiement
resume: Le Deployment, le rolling update et ses réglages, Recreate, le rollback, puis blue/green et canary.
duree: 45 min
niveau: Intermédiaire
scene: deploiements
---

## Le Deployment

id: deployment · type: notion · court: Deployment · apprendre: Deployment, ReplicaSet et pods

Mettre à jour un ReplicaSet à la main est pénible : il faudrait créer le nouveau, monter ses répliques, descendre l'ancien, en surveillant le trafic.

Le **Deployment** fait ce travail. Il possède des ReplicaSets, qui possèdent des pods. À chaque changement du modèle de pod (une nouvelle image, une variable), il crée un **nouveau ReplicaSet** et bascule progressivement les répliques de l'ancien vers le nouveau.

```bash
kubectl create deployment web --image=nginx:1.26 --replicas=3
kubectl set image deployment/web nginx=nginx:1.27
kubectl rollout status deployment/web
kubectl rollout history deployment/web
```

Les anciens ReplicaSets sont gardés à zéro réplique (`revisionHistoryLimit`) : c'est ce qui permet le retour arrière.

> [!TIP]
> En pratique, on écrit des Deployments, jamais des ReplicaSets ni des pods isolés.

## Le rolling update

id: rolling · type: solution · court: Rolling update · apprendre: Régler maxSurge et maxUnavailable
change: + Service et trafic | + Réglages maxSurge / maxUnavailable

Par défaut, le Deployment remplace les pods **petit à petit** (`RollingUpdate`). Deux réglages bornent la manœuvre :

- `maxSurge` : combien de pods **en plus** du nombre voulu pendant la mise à jour ;
- `maxUnavailable` : combien de pods **peuvent manquer**.

```yaml
strategy:
  type: RollingUpdate
  rollingUpdate:
    maxSurge: 1
    maxUnavailable: 0
```

Comparez les trois réglages avec les compteurs **Pods Ready** et **Pods au total** :

- `maxSurge: 1, maxUnavailable: 0` : il crée un v2, attend qu'il soit **Ready**, supprime un v1, et recommence. Jamais plus de 4 pods, jamais moins de 3 Ready : la capacité ne baisse jamais, mais c'est lent.
- `maxSurge: 1, maxUnavailable: 1` : il supprime un v1 **sans attendre** et crée deux v2 d'un coup. Plus rapide, mais on descend à 2 pods Ready.
- `maxSurge: 3, maxUnavailable: 0` : il crée **les trois** v2 d'un coup (6 pods au total), puis supprime les v1. Rapide et sans perte de capacité, à condition d'avoir la place pour doubler.

> [!IMPORTANT]
> « Ready » repose sur la **readinessProbe**. Sans elle, un pod est Ready dès que son conteneur démarre, même s'il n'est pas prêt à servir.

## La stratégie Recreate

id: recreate · type: compromis · court: Recreate · apprendre: Quand accepter une coupure
change: ~ strategy: Recreate

Avec `strategy: Recreate`, tous les anciens pods sont supprimés **avant** que les nouveaux ne démarrent. Il y a donc une **coupure**.

Pourquoi l'accepter ? Quand deux versions **ne peuvent pas cohabiter** : un schéma de base incompatible, un volume qui ne s'attache qu'à un seul pod, une licence limitée à une instance.

| Stratégie     | Coupure | Deux versions en même temps | Ressources en plus |
| ------------- | ------- | --------------------------- | ------------------ |
| RollingUpdate | non     | oui                         | `maxSurge`         |
| Recreate      | oui     | non                         | aucune             |

> [!TIP]
> RollingUpdate par défaut. Recreate quand la cohabitation est impossible.

## La version qui ne démarre pas

id: rollback · type: panne · court: Rollback · apprendre: Une mise à jour bloquée et son retour arrière
change: + Version v3 cassée | + Bouton « rollout undo »

On déploie une **v3** qui plante au démarrage. Grâce à `maxUnavailable: 0`, les pods v2 ne sont pas supprimés tant que les v3 ne sont pas Ready : le service continue, la mise à jour est simplement **bloquée**.

Au bout de `progressDeadlineSeconds` (10 min par défaut), le Deployment se déclare en échec (`ProgressDeadlineExceeded`). Kubernetes ne revient **pas** en arrière tout seul :

```bash
kubectl rollout status deployment/web     # attend… puis échoue
kubectl rollout undo deployment/web       # revient à la révision précédente
kubectl rollout undo deployment/web --to-revision=2
```

> [!TIP]
> readinessProbe + `maxUnavailable: 0` : une mauvaise version reste bloquée à la porte au lieu de remplacer la bonne.

## Blue/green et canary

id: canary · type: notion · court: Canary · apprendre: Exposer une nouvelle version à une partie du trafic
change: + Deployment canary v2 | ~ Trafic partagé

Au-delà du rolling update, deux stratégies réduisent le risque :

- **Blue/green** : la v2 tourne à côté de la v1, complète ; on bascule le **sélecteur du Service** d'un coup, et on revient d'un coup si besoin.
- **Canary** : une petite part du trafic va vers la v2. Ici, 4 pods stables et 1 pod canary derrière le même Service (`app=web`) : environ **20 %** du trafic pour la v2. On observe, puis on promeut.

Pour un découpage précis (1 %, par en-tête HTTP…), on passe par la **Gateway API** (poids sur les routes) ou des outils comme **Argo Rollouts** et **Flagger**, qui automatisent l'analyse et la promotion.

> [!TIP]
> Avec un seul Service, la part de trafic du canary = sa part des pods. Pour aller plus fin, il faut pondérer au niveau du routage.
