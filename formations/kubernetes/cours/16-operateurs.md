---
numero: 16
titre: CRD et opérateurs
chapitre: Extensibilité
resume: Étendre l'API avec des CustomResourceDefinitions, le pattern opérateur et le chemin d'admission.
duree: 40 min
niveau: Avancé
scene: operateurs
---

## Étendre l'API : les CRD

id: crd · type: notion · court: CRD · apprendre: Ajouter ses propres types d'objets

Pods, Services, Deployments sont des **ressources** de l'API. Une **CustomResourceDefinition** (CRD) en ajoute de nouvelles : `Backup`, `Certificate`, `KafkaTopic`, `Database`…

Une fois la CRD installée, le nouveau type se manipule **exactement** comme les autres : `kubectl get backups`, RBAC, labels, `kubectl apply`, GitOps.

```yaml
apiVersion: apiextensions.k8s.io/v1
kind: CustomResourceDefinition
metadata:
  name: backups.zenika.com
spec:
  group: zenika.com
  names: { kind: Backup, plural: backups }
  scope: Namespaced
  versions:
    - name: v1
      served: true
      storage: true
      schema:
        openAPIV3Schema:
          type: object
          properties:
            spec:
              type: object
              properties:
                schedule: { type: string }
                retention: { type: integer, minimum: 1 }
```

> [!NOTE]
> Une CRD seule ne fait **rien** : elle stocke des objets dans etcd, validés par leur schéma. Il faut un contrôleur pour leur donner vie.

## Le pattern opérateur

id: operateur · type: notion · court: Opérateur · apprendre: Un contrôleur qui connaît un métier
change: + Opérateur | + Ressource Database

Un **opérateur** = une CRD + un **contrôleur** qui sait gérer une application précise, comme le ferait un administrateur expérimenté.

L'utilisateur décrit **ce qu'il veut** :

```yaml
apiVersion: zenika.com/v1
kind: Database
metadata: { name: pg-prod }
spec:
  instances: 3
  version: '17'
  backup: { schedule: '0 2 * * *' }
```

L'opérateur traduit en objets standards (StatefulSet ou pods, Services, Secrets, PVC, CronJobs…) et en **gestes métier** : initialiser la réplication, élire un primaire, sauvegarder, monter de version dans le bon ordre.

Opérateurs connus : **CloudNativePG** (PostgreSQL), **Strimzi** (Kafka), **cert-manager** (certificats), **Prometheus Operator**, **External Secrets**, **KEDA**…

> [!TIP]
> Un opérateur, c'est le savoir-faire d'exploitation transformé en code, qui tourne 24 h sur 24.

## Il réconcilie, lui aussi

id: reconciliation · type: solution · court: Réconciliation · apprendre: L'opérateur répare et applique les changements
change: + Bouton « Supprimer le Service » | + Bouton « instances: 5 »

Comme tout contrôleur, l'opérateur tourne en **boucle** : il compare ce que dit la ressource avec ce qui existe, et corrige.

- Quelqu'un supprime le Service par erreur : l'opérateur le **recrée**.
- On passe `instances: 3` à `5` : il ajoute deux réplicas **et** les configure pour la réplication.
- Il remonte ce qu'il observe dans `status` : `kubectl get database pg-prod` affiche l'état réel.

```bash
kubectl get database pg-prod -o jsonpath='{.status}'
```

> [!WARNING]
> Ne modifiez pas à la main les objets créés par un opérateur : il écrasera vos changements à la prochaine boucle. On modifie la ressource de haut niveau.

## Le chemin d'admission

id: admission · type: notion · court: Admission · apprendre: Ce qui se passe entre kubectl apply et etcd
change: + Webhooks de mutation et de validation

Avant d'être enregistré, chaque objet passe une suite d'étapes dans l'api-server :

1. **authentification** : qui es-tu ?
2. **autorisation** (RBAC) : as-tu le droit ?
3. **admission en mutation** : on peut **modifier** l'objet (ajouter des valeurs par défaut, injecter un sidecar, un label) ;
4. **validation du schéma** ;
5. **admission en validation** : on peut **refuser** l'objet (politiques Pod Security, Kyverno, `ValidatingAdmissionPolicy` en CEL) ;
6. écriture dans **etcd**.

Les opérateurs s'appuient souvent sur des **webhooks** d'admission pour valider leurs ressources (« `instances` doit être impair ») ou leur donner des valeurs par défaut.

> [!TIP]
> Un refus d'admission arrive **avant** l'écriture : l'objet n'existe pas. Lisez bien le message d'erreur de `kubectl apply`, il dit quel webhook a refusé.
