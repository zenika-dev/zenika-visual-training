---
numero: 11
titre: Volumes et stockage
chapitre: Volumes
resume: Système de fichiers éphémère, emptyDir, hostPath, PersistentVolumeClaim et provisionnement dynamique.
duree: 40 min
niveau: Intermédiaire
scene: stockage
---

## Un système de fichiers éphémère

id: ephemere · type: probleme · court: Éphémère · apprendre: Pourquoi les données d'un conteneur disparaissent

Le système de fichiers d'un conteneur est une couche **temporaire** posée sur l'image. Quand le conteneur redémarre, il repart de l'image : tout ce qu'il avait écrit **disparaît**.

Ici, l'application écrit des fichiers, puis plante. Au redémarrage : plus rien.

> [!WARNING]
> Un conteneur est jetable par conception. Toute donnée à garder doit vivre dans un **volume**.

## emptyDir : partager dans le pod

id: emptydir · type: notion · court: emptyDir · apprendre: Un volume qui vit le temps du pod
change: + Volume emptyDir | + Second conteneur

Un **volume** est déclaré au niveau du pod et monté dans un ou plusieurs conteneurs. Le plus simple, `emptyDir`, est un répertoire vide créé avec le pod :

- il **survit au redémarrage** d'un conteneur ;
- il est **partagé** entre les conteneurs du pod (cache, fichiers échangés avec un sidecar) ;
- il **disparaît avec le pod**.

```yaml
volumes:
  - name: cache
    emptyDir: { sizeLimit: 1Gi } # medium: Memory pour un tmpfs
```

> [!NOTE]
> emptyDir est parfait pour des données de travail. Pour des données à garder, il faut un stockage qui survive au pod.

## hostPath : lié au nœud

id: hostpath · type: compromis · court: hostPath · apprendre: Les limites d'un volume hostPath
change: + Volume hostPath | ~ Le pod change de nœud

`hostPath` monte un répertoire **du nœud** dans le pod. Les données survivent au pod… mais restent **sur ce nœud**. Si le pod est replacé ailleurs, il retrouve un répertoire vide.

C'est aussi une **faille** potentielle : un pod qui monte `/` ou `/var/run` peut prendre le contrôle du nœud.

Usages légitimes : les agents système (DaemonSets de logs, de métriques, CSI) qui ont besoin de lire le nœud.

> [!WARNING]
> Pas de hostPath pour des données applicatives. Les Pod Security Standards l'interdisent d'ailleurs en `baseline`.

## PersistentVolume et PersistentVolumeClaim

id: pvc · type: solution · court: PVC · apprendre: Un stockage qui suit le pod
change: + Disque réseau | + PVC et PV

Le stockage persistant se découpe en deux objets :

- le **PersistentVolume** (PV) : un vrai morceau de stockage (disque cloud, volume NFS, Ceph…), géré par l'administrateur ou créé automatiquement ;
- le **PersistentVolumeClaim** (PVC) : la **demande** d'une application (« 10 Gi en lecture-écriture »). Kubernetes la lie (`Bound`) à un PV qui convient.

Le pod ne référence que le PVC. S'il change de nœud, le disque est **détaché puis rattaché** au nouveau nœud : les données suivent.

```yaml
volumes:
  - name: data
    persistentVolumeClaim: { claimName: data-db }
```

> [!TIP]
> Le développeur demande (PVC), la plateforme fournit (PV) : ni l'un ni l'autre n'a besoin de connaître les détails de l'autre.

## StorageClass et provisionnement dynamique

id: storageclass · type: notion · court: StorageClass · apprendre: Créer les volumes à la demande
change: + StorageClass | + Provisionneur CSI

Personne ne crée les PV à la main : une **StorageClass** décrit un type de stockage, et son **provisionneur** (pilote CSI) crée le disque et le PV dès qu'un PVC le demande.

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data-db
spec:
  storageClassName: ssd
  accessModes: [ReadWriteOnce]
  resources:
    requests: { storage: 10Gi }
```

| Mode d'accès       | Sens                                          |
| ------------------ | --------------------------------------------- |
| `ReadWriteOnce`    | lecture-écriture par **un seul nœud**         |
| `ReadOnlyMany`     | lecture seule par plusieurs nœuds             |
| `ReadWriteMany`    | lecture-écriture par plusieurs (NFS, CephFS…) |
| `ReadWriteOncePod` | lecture-écriture par **un seul pod**          |

La `reclaimPolicy` dit ce que devient le disque quand le PVC est supprimé : `Delete` (détruit, par défaut) ou `Retain` (conservé).

> [!WARNING]
> `Delete` + `kubectl delete pvc` = données perdues. Pour une base de production, préférez `Retain` et des sauvegardes.
