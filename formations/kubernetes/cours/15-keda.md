---
numero: 15
titre: Autoscaling piloté par les événements
chapitre: KEDA
resume: Quand le CPU ment, mettre à l'échelle sur le lag Kafka, descendre à zéro, et un Job par lot de messages.
duree: 35 min
niveau: Avancé
scene: keda
---

## Quand le CPU ne dit rien

id: limites-hpa · type: probleme · court: Limites du HPA · apprendre: Pourquoi le CPU est un mauvais signal pour un consumer

Des consumers lisent un topic Kafka et appellent une API lente pour chaque message. Ils passent leur temps à **attendre** : leur CPU reste à 15 %.

Un pic de messages arrive. Le **lag** (messages en attente) explose… et le HPA CPU ne bouge pas : pour lui, tout va bien.

Pour un traitement asynchrone, le bon signal n'est pas « à quel point je suis occupé » mais « **combien de travail m'attend** » : la longueur d'une file, le lag d'un groupe de consumers, le nombre de messages SQS…

> [!WARNING]
> Un HPA sur le CPU convient aux services qui calculent. Pour ceux qui attendent (I/O, files de messages), il faut une métrique externe.

## KEDA et le ScaledObject

id: scaledobject · type: solution · court: ScaledObject · apprendre: Mettre à l'échelle sur le lag Kafka
change: + KEDA | + ScaledObject sur le lag

**KEDA** (Kubernetes Event-Driven Autoscaling) est un opérateur qui connaît plus de 70 sources d'événements (« scalers ») : Kafka, RabbitMQ, SQS, Prometheus, Redis, cron… Il interroge la source et pilote un HPA à votre place.

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata: { name: consumers }
spec:
  scaleTargetRef: { name: consumers }
  minReplicaCount: 1
  maxReplicaCount: 6 # pas plus que de partitions !
  triggers:
    - type: kafka
      metadata:
        bootstrapServers: kafka:9092
        consumerGroup: commandes
        topic: commandes
        lagThreshold: '100' # 100 messages de lag par réplique
```

Le lag grimpe à 600 : KEDA vise 6 répliques, le lag fond, puis il redescend.

> [!IMPORTANT]
> Dans un groupe Kafka, chaque partition n'est lue que par un consumer. Au-delà du nombre de partitions, les répliques en plus restent inactives.

## Descendre à zéro

id: scale-zero · type: notion · court: Scale to zero · apprendre: Ne rien faire tourner quand il n'y a rien à faire
change: ~ minReplicaCount: 0

Le HPA ne descend jamais sous 1 réplique. KEDA, si : avec `minReplicaCount: 0`, quand la source est vide depuis `cooldownPeriod`, il passe le Deployment à **zéro**.

Quand un message arrive, KEDA, qui continue de surveiller la source (`pollingInterval`), **active** le Deployment (0 → 1), puis laisse le HPA prendre le relais.

Idéal pour les traitements de nuit, les environnements de recette, les traitements rares : on ne paie rien en attendant.

> [!NOTE]
> Le premier message attend le démarrage d'un pod (quelques secondes) : acceptable pour un traitement asynchrone, pas pour une API synchrone.

## Un Job par lot : le ScaledJob

id: scaledjob · type: notion · court: ScaledJob · apprendre: Traiter des lots longs avec des Jobs
change: + ScaledJob | ~ Messages longs à traiter

Certains traitements sont longs (encoder une vidéo, générer un rapport). Les confier à un Deployment pose problème : un scale-down peut **tuer un pod en plein travail**.

Le **ScaledJob** crée des **Jobs** au lieu de répliques : chaque Job prend un lot de messages, le traite jusqu'au bout, puis se termine. Aucun travail n'est interrompu par une descente.

```yaml
kind: ScaledJob
spec:
  jobTargetRef: { template: { ... } }
  maxReplicaCount: 10
  triggers: [{ type: rabbitmq, metadata: { queueName: videos, value: '1' } }]
```

> [!TIP]
> Travail court et continu : ScaledObject. Travail long et ponctuel : ScaledJob.
