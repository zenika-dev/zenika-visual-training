---
numero: 12
titre: StatefulSets
chapitre: StatefulSets
resume: Identité stable, Service headless, un volume par réplique, ordre de démarrage et de mise à jour.
duree: 35 min
niveau: Intermédiaire
scene: statefulsets
---

## Une identité stable

id: identite · type: notion · court: Identité · apprendre: Ce que garantit un StatefulSet

Un Deployment traite ses pods comme du **bétail** : noms aléatoires, interchangeables. Une base de données répliquée, un cluster Kafka ou ZooKeeper ont besoin de membres **identifiables** : « le n° 0 est le primaire, le n° 2 a telles données ».

Le **StatefulSet** donne à chaque pod :

- un **nom stable et ordonné** : `db-0`, `db-1`, `db-2` ;
- une création **dans l'ordre** : `db-1` ne démarre que quand `db-0` est Ready (et l'arrêt se fait dans l'ordre inverse) ;
- une identité réseau et un volume qui le **suivent** s'il est recréé.

> [!TIP]
> `podManagementPolicy: Parallel` lève l'ordre de démarrage quand l'application n'en a pas besoin.

## Le Service headless

id: headless · type: notion · court: Headless · apprendre: Joindre un pod précis par son nom
change: + Service classique contre headless | + Redémarrer db-0

Un Service classique répartit sur n'importe quel pod. Une réplique de base de données, elle, doit joindre **le primaire**, pas un pod au hasard.

Le **Service headless** (`clusterIP: None`) n'a pas d'adresse virtuelle : son DNS renvoie directement les IP des pods, et chaque pod d'un StatefulSet obtient **son propre nom** :

```text
db-0.db.prod.svc.cluster.local
db-1.db.prod.svc.cluster.local
```

```yaml
apiVersion: v1
kind: Service
metadata:
  name: db
spec:
  clusterIP: None
  selector: { app: db }
  ports: [{ port: 5432 }]
```

Dans le schéma, comparez : avec le **Service classique**, une écriture sur trois tombe sur une réplique et est refusée. Avec le **Service headless**, l'application demande `db-0.db` et joint toujours le primaire. Redémarrez db-0 : son IP change, son nom reste.

> [!NOTE]
> Le StatefulSet référence ce Service dans `serviceName: db`.

## Un volume par réplique

id: stockage · type: solution · court: volumeClaimTemplates · apprendre: Chaque réplique garde son volume
change: + volumeClaimTemplates | + Bouton « Supprimer db-1 »

Avec un Deployment, toutes les répliques partageraient le même PVC. Le StatefulSet, lui, crée **un PVC par pod** à partir d'un modèle :

```yaml
volumeClaimTemplates:
  - metadata: { name: data }
    spec:
      accessModes: [ReadWriteOnce]
      storageClassName: ssd
      resources: { requests: { storage: 20Gi } }
```

On obtient `data-db-0`, `data-db-1`, `data-db-2`. Supprimez `db-1` : il est recréé **avec le même nom**, éventuellement sur un autre nœud, et **rattaché à son PVC** `data-db-1`. Ses données sont intactes.

> [!WARNING]
> Supprimer ou réduire le StatefulSet ne supprime **pas** les PVC (sauf `persistentVolumeClaimRetentionPolicy`). C'est voulu : les données d'abord.

## Mise à jour et précautions

id: mise-a-jour · type: compromis · court: Mise à jour · apprendre: Le rolling update ordonné et ses limites
change: + Rolling update de db-2 vers db-0

Le rolling update d'un StatefulSet remplace les pods **un par un, du plus grand numéro au plus petit**, en attendant que chacun soit Ready. `partition: 2` ne met à jour que les pods de numéro ≥ 2 : un canary naturel.

Ce que le StatefulSet ne fait **pas** :

- configurer la réplication, élire un primaire, gérer une bascule ;
- sauvegarder ou restaurer ;
- savoir que `db-0` est le primaire et qu'il vaudrait mieux le mettre à jour en dernier, après une bascule.

> [!IMPORTANT]
> Pour une base de données en production, on ajoute un **opérateur** qui connaît le métier (CloudNativePG pour PostgreSQL, Strimzi pour Kafka). On les verra en pratique.
