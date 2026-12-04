---
numero: 6
titre: Contrôleurs et réconciliation
chapitre: Contrôleurs
resume: La boucle de réconciliation, les ReplicaSets, les DaemonSets, les Jobs et les CronJobs.
duree: 45 min
niveau: Débutant
scene: controleurs
---

## La boucle de réconciliation

id: boucle · type: notion · court: Réconciliation · apprendre: Le principe de la boucle de contrôle

Un pod seul n'est pas recréé s'il disparaît. Pour cela, on confie les pods à un **contrôleur**.

Un contrôleur répète sans fin la même boucle :

1. **observer** l'état réel (via l'api-server) ;
2. **comparer** à l'état désiré (`replicas: 3`) ;
3. **agir** pour réduire l'écart : créer ou supprimer des pods.

Regardez : un pod disparaît régulièrement, le contrôleur le remplace aussitôt.

> [!TIP]
> Tout Kubernetes fonctionne ainsi : on déclare un état désiré, des boucles le font advenir et le maintiennent.

## Le ReplicaSet

id: replicaset · type: solution · court: ReplicaSet · apprendre: Maintenir un nombre de répliques
change: + Boutons Supprimer et Scale

Le **ReplicaSet** maintient un nombre de pods identiques, créés à partir d'un **modèle** (`template`).

```yaml
apiVersion: apps/v1
kind: ReplicaSet
metadata:
  name: web
spec:
  replicas: 3
  selector:
    matchLabels: { app: web }
  template:
    metadata:
      labels: { app: web }
    spec:
      containers:
        - name: web
          image: nginx:1.27
```

```bash
kubectl scale rs web --replicas=5
kubectl delete pod web-x7k2p    # aussitôt remplacé
```

> [!NOTE]
> On manipule rarement un ReplicaSet directement : le **Deployment** le fait pour nous, et ajoute les mises à jour progressives.

## Le sélecteur fait foi

id: selecteur · type: compromis · court: Sélecteur · apprendre: Comment un ReplicaSet reconnaît ses pods
change: + Bouton « Relabelliser un pod » | + Bouton « Pod app=web en trop »

Un ReplicaSet ne compte pas « ses » pods par nom : il compte **les pods qui correspondent à son sélecteur**.

- Retirez le label `app=web` d'un pod : il sort du compte, le ReplicaSet en **crée un nouveau**. L'ancien continue de tourner, orphelin : pratique pour **déboguer** un pod hors trafic.
- Créez à la main un pod `app=web` : le ReplicaSet en compte un de trop et en **supprime** un.

```bash
kubectl label pod web-x7k2p app=debug --overwrite
```

> [!WARNING]
> Deux contrôleurs avec des sélecteurs qui se chevauchent se battent pour les mêmes pods. Des labels précis évitent ça.

## Le DaemonSet

id: daemonset · type: notion · court: DaemonSet · apprendre: Un pod par nœud avec le DaemonSet
change: + Bouton « Ajouter un nœud »

Le **DaemonSet** ne compte pas de répliques : il garantit **un pod sur chaque nœud** (ou sur un sous-ensemble, via `nodeSelector`).

Un nouveau nœud rejoint le cluster : il reçoit aussitôt son pod. Un nœud part : son pod part avec lui.

Usages typiques : collecte de logs (Fluent Bit), métriques de nœud (node-exporter), réseau (CNI, kube-proxy), stockage (CSI).

> [!TIP]
> DaemonSet : « sur chaque machine ». ReplicaSet : « N exemplaires, peu importe où ».

## Les Jobs

id: job · type: notion · court: Job · apprendre: Exécuter une tâche jusqu'au bout
change: + Job completions 5, parallelism 2

Un **Job** lance des pods qui doivent **se terminer avec succès**, et non tourner indéfiniment : migration, import, calcul.

```yaml
apiVersion: batch/v1
kind: Job
spec:
  completions: 5 # 5 réussites attendues
  parallelism: 2 # 2 pods à la fois
  backoffLimit: 4 # 4 échecs tolérés
  template:
    spec:
      restartPolicy: OnFailure
      containers: [...]
```

Un pod échoue ? Le Job le relance, dans la limite de `backoffLimit`. `activeDeadlineSeconds` borne la durée totale, `ttlSecondsAfterFinished` nettoie le Job une fois fini.

> [!WARNING]
> Un Job peut exécuter **plusieurs fois** le même travail (pod relancé, nœud perdu). Rendez vos traitements idempotents.

## Les CronJobs

id: cronjob · type: notion · court: CronJob · apprendre: Planifier des Jobs
change: + CronJob toutes les minutes | + Job trop long

Le **CronJob** crée un Job selon un horaire au format cron :

```yaml
apiVersion: batch/v1
kind: CronJob
spec:
  schedule: '*/1 * * * *'
  timeZone: Europe/Paris
  concurrencyPolicy: Forbid
  successfulJobsHistoryLimit: 3
  jobTemplate: { ... }
```

Si un Job dure plus longtemps que l'intervalle, `concurrencyPolicy` décide : `Allow` (en parallèle), `Forbid` (on saute ce tour), `Replace` (on remplace l'ancien).

> [!TIP]
> `kubectl create job --from=cronjob/backup backup-manuel` lance une exécution tout de suite, pour tester.
