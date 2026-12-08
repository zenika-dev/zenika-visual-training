---
numero: 19
titre: PostgreSQL avec CloudNativePG
chapitre: Opérateurs en pratique
resume: Un cluster PostgreSQL haute disponibilité décrit en vingt lignes, avec réplication, bascule automatique, sauvegardes et mises à jour.
duree: 45 min
niveau: Avancé
scene: cloudnativepg
section: pratique
---

## Un Cluster PostgreSQL

id: cluster · type: notion · court: Cluster · apprendre: Ce que crée l'opérateur pour une ressource Cluster
change: + Opérateur CloudNativePG | + Cluster à 3 instances

**CloudNativePG** (CNCF) est l'opérateur PostgreSQL le plus utilisé. On décrit le cluster voulu :

```yaml
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata: { name: pg }
spec:
  instances: 3
  imageName: ghcr.io/cloudnative-pg/postgresql:17.5
  storage: { size: 20Gi, storageClass: ssd }
  bootstrap:
    initdb: { database: app, owner: app }
```

L'opérateur crée :

- trois **pods** `pg-1`, `pg-2`, `pg-3`, chacun avec son **PVC** (il gère les pods lui-même, sans StatefulSet) ;
- un **primaire** et deux **réplicas**, répartis sur des nœuds différents ;
- trois **Services** : `pg-rw` (le primaire), `pg-ro` (les réplicas), `pg-r` (toutes les instances) ;
- un **Secret** `pg-app` avec l'utilisateur, le mot de passe et l'URI de connexion.

```bash
kubectl cnpg status pg      # extension kubectl : rôles, retard de réplication, sauvegardes
```

> [!TIP]
> L'application ne connaît que `pg-rw` et le Secret `pg-app`. Qui est primaire ne la regarde pas.

## Réplication et lectures

id: replication · type: notion · court: Réplication · apprendre: Écrire sur le primaire, lire sur les réplicas
change: + Flux WAL | + Lectures sur pg-ro

Le primaire écrit chaque modification dans son journal, le **WAL**. Les réplicas le reçoivent en **streaming** et le rejouent : ce sont des copies en lecture seule, à quelques millisecondes près.

- les **écritures** passent par `pg-rw` ;
- les **lectures** qui tolèrent un léger retard peuvent passer par `pg-ro` et soulager le primaire.

```yaml
spec:
  minSyncReplicas: 1 # au moins un réplica confirme chaque commit
  maxSyncReplicas: 1
```

> [!NOTE]
> Réplication **asynchrone** par défaut : rapide, mais une bascule peut perdre les dernières transactions. La réplication **synchrone** garantit qu'un réplica a reçu chaque commit, au prix d'un peu de latence.

## Bascule automatique

id: failover · type: panne · court: Bascule · apprendre: Ce qui se passe quand le primaire tombe
change: + Bouton « Arrêter le nœud du primaire »

Le nœud du primaire tombe. L'opérateur le détecte, choisit le réplica **le plus à jour** et le **promeut**. Le Service `pg-rw` pointe aussitôt vers le nouveau primaire : les applications se reconnectent, sans changer de configuration.

Quand l'ancien primaire revient, l'opérateur le **resynchronise** comme réplica (avec `pg_rewind`).

```bash
kubectl cnpg promote pg pg-2   # bascule volontaire (switchover), pour une maintenance
```

> [!WARNING]
> Les connexions ouvertes sont coupées pendant la bascule, quelques secondes. L'application doit savoir **se reconnecter** et rejouer une transaction interrompue.

## Sauvegardes et PITR

id: sauvegardes · type: solution · court: Sauvegardes · apprendre: Sauvegarde continue et restauration à un instant précis
change: + Stockage objet | + Archivage WAL continu

Un réplica n'est pas une sauvegarde : un `DROP TABLE` est répliqué partout en quelques millisecondes.

CloudNativePG combine deux mécanismes, envoyés vers un **stockage objet** (S3, GCS, Azure Blob) par le **plugin Barman Cloud** :

- une **sauvegarde de base** régulière ;
- l'**archivage continu des WAL**.

```yaml
apiVersion: postgresql.cnpg.io/v1
kind: ScheduledBackup
metadata: { name: pg-nuit }
spec:
  schedule: '0 0 2 * * *' # six champs : les secondes d'abord
  cluster: { name: pg }
  method: plugin
  pluginConfiguration: { name: barman-cloud.cloudnative-pg.io }
```

Avec une base et tous les WAL qui suivent, on restaure **à n'importe quel instant** (PITR) : « l'état d'hier à 14 h 31, juste avant l'erreur ». La restauration crée un **nouveau** Cluster qui démarre depuis la sauvegarde (`bootstrap.recovery` avec `recoveryTarget.targetTime`).

> [!IMPORTANT]
> Une sauvegarde qu'on n'a jamais restaurée n'est qu'un espoir. Planifiez des restaurations de test.

## Mettre à jour sans coupure

id: mise-a-jour · type: cas · court: Mise à jour · apprendre: L'ordre des redémarrages choisi par l'opérateur
change: + Bouton « imageName » : une version mineure de plus à chaque clic

On change `imageName` pour une version mineure. L'opérateur ne fait pas un rolling update aveugle, il suit l'ordre d'un DBA :

1. il met à jour les **réplicas** un par un, en attendant qu'ils rattrapent leur retard ;
2. il fait une **bascule** (switchover) vers un réplica déjà à jour ;
3. il met à jour l'ancien primaire, devenu réplica.

Une seule coupure courte, au moment de la bascule.

```yaml
spec:
  imageName: ghcr.io/cloudnative-pg/postgresql:17.6
  primaryUpdateStrategy: unsupervised # « supervised » : on déclenche la bascule soi-même
  primaryUpdateMethod: switchover
```

> [!TIP]
> C'est l'intérêt d'un opérateur : le savoir-faire d'exploitation PostgreSQL (ordre de redémarrage, promotion, resynchronisation) est codé et testé, pas réécrit dans un runbook.
