---
numero: 20
titre: Kafka avec Strimzi
chapitre: Opérateurs en pratique
resume: Un cluster Kafka KRaft, ses topics et ses utilisateurs en ressources Kubernetes, des redémarrages qui respectent les ISR et un rééquilibrage par Cruise Control.
duree: 45 min
niveau: Avancé
scene: strimzi
section: pratique
---

## Les opérateurs de Strimzi

id: operateurs · type: notion · court: Opérateurs · apprendre: Kafka, KafkaNodePool et le Cluster Operator
change: + Cluster Operator | + Contrôleurs KRaft | + Brokers

**Strimzi** (CNCF) fait tourner Apache Kafka sur Kubernetes. Le **Cluster Operator** surveille une ressource `Kafka` et des `KafkaNodePool`, qui décrivent des groupes de nœuds et leurs **rôles** :

```yaml
apiVersion: kafka.strimzi.io/v1beta2
kind: KafkaNodePool
metadata:
  name: brokers
  labels: { strimzi.io/cluster: events }
spec:
  replicas: 3
  roles: [broker]
  storage: { type: persistent-claim, size: 100Gi }
---
apiVersion: kafka.strimzi.io/v1beta2
kind: Kafka
metadata: { name: events }
spec:
  kafka:
    version: 4.1.0
    listeners:
      - { name: tls, port: 9093, type: internal, tls: true }
    config:
      default.replication.factor: 3
      min.insync.replicas: 2
  entityOperator: { topicOperator: {}, userOperator: {} }
```

Un second pool `controllers` (rôle `controller`, 3 répliques) porte le quorum **KRaft** qui remplace ZooKeeper. L'opérateur crée les pods, les PVC, les Services, les certificats TLS et les ConfigMaps de configuration.

> [!NOTE]
> Strimzi gère lui-même ses pods (les `StrimziPodSet`) plutôt que des StatefulSets : il peut ainsi redémarrer **le** broker qu'il a choisi, dans l'ordre qu'il a choisi.

## Topics et utilisateurs déclaratifs

id: entites · type: notion · court: Topics et utilisateurs · apprendre: KafkaTopic et KafkaUser avec l'Entity Operator
change: + Admin à la main | + KafkaTopic | + KafkaUser

Sans opérateur, un admin crée les topics et les droits **à la main**, depuis son terminal : `kafka-topics.sh --create`, `kafka-acls.sh --add`, puis il transmet le mot de passe à l'équipe. Rien n'en reste dans Git : on ne sait plus qui a créé quoi ni avec quelle configuration, la recette et la prod divergent, et les identifiants circulent par message.

L'**Entity Operator** remplace ces commandes par des ressources Kubernetes. Il contient deux contrôleurs :

- le **Topic Operator** synchronise des `KafkaTopic` avec les topics réels ;
- le **User Operator** crée des utilisateurs, leurs identifiants et leurs **ACL** à partir de `KafkaUser`.

```yaml
apiVersion: kafka.strimzi.io/v1beta2
kind: KafkaTopic
metadata:
  name: commandes
  labels: { strimzi.io/cluster: events }
spec:
  partitions: 6
  replicas: 3
  config: { retention.ms: 604800000 }
---
apiVersion: kafka.strimzi.io/v1beta2
kind: KafkaUser
metadata:
  name: facturation
  labels: { strimzi.io/cluster: events }
spec:
  authentication: { type: scram-sha-512 }
  authorization:
    type: simple
    acls:
      - resource: { type: topic, name: commandes }
        operations: [Read, Describe]
      - resource: { type: group, name: facturation }
        operations: [Read]
```

Le mot de passe arrive dans un **Secret** `facturation`, que l'application monte. Topics et droits vivent dans Git, relus en revue de code, appliqués par Flux ou Argo CD.

> [!TIP]
> Augmenter `partitions` dans le `KafkaTopic` ajoute des partitions. Les réduire est refusé : Kafka ne sait pas le faire.

## Redémarrer sans perdre la disponibilité

id: rolling · type: solution · court: Rolling update · apprendre: Un broker à la fois, en respectant les ISR
change: + Bouton « Changer la configuration » | + Bouton « kubectl delete de 2 brokers »

On modifie `spec.kafka.config` ou la version de Kafka. Chaque broker doit redémarrer. L'opérateur procède **un broker à la fois** :

1. il vérifie qu'arrêter ce broker ne fera passer **aucune partition** sous `min.insync.replicas` ;
2. si c'est le cas, il **attend** que les réplicas rattrapent ;
3. il redémarre le broker, attend qu'il soit de retour et à jour, puis passe au suivant ;
4. le broker qui porte le **contrôleur actif** passe en dernier.

Pendant ce temps, les producteurs en `acks=all` continuent d'écrire : chaque partition garde au moins deux réplicas synchrones.

```bash
kubectl annotate strimzipodset events-brokers strimzi.io/manual-rolling-update=true
```

> [!WARNING]
> Un `kubectl delete pod` sur plusieurs brokers à la fois ne fait pas cette vérification. L'opérateur **recrée** bien les pods supprimés, mais ils redémarrent ensemble : tant qu'ils ne sont pas revenus et à jour, les partitions passent sous `min.insync.replicas` et les écritures en `acks=all` sont refusées. On passe par l'opérateur.

## Rééquilibrer avec Cruise Control

id: cruise-control · type: cas · court: Cruise Control · apprendre: Déplacer les partitions vers de nouveaux brokers
change: + Broker 4 | + KafkaRebalance

On passe le pool de 3 à 4 brokers. Le nouveau broker démarre… **vide** : Kafka ne déplace jamais les partitions existantes de lui-même.

**Cruise Control**, activé dans la ressource `Kafka` (`cruiseControl: {}`), calcule un plan de déplacement (charge disque, réseau, nombre de leaders). On le demande avec une `KafkaRebalance` :

```yaml
apiVersion: kafka.strimzi.io/v1beta2
kind: KafkaRebalance
metadata:
  name: ajout-broker-4
  labels: { strimzi.io/cluster: events }
spec:
  mode: add-brokers
  brokers: [3]
```

```bash
kubectl get kafkarebalance ajout-broker-4          # ProposalReady : plan calculé
kubectl annotate kafkarebalance ajout-broker-4 strimzi.io/rebalance=approve
```

> [!TIP]
> Le plan est d'abord **proposé**, puis **approuvé** : on lit combien de données vont bouger avant de lancer un transfert qui peut durer des heures. `spec.cruiseControl.autoRebalance` automatise ce cycle lors des ajouts et retraits de brokers.

## Brancher les clients

id: clients · type: recap · court: Clients · apprendre: Listeners, Connect et la suite
change: + App interne | + Client externe, un seul LB | + Listener loadbalancer

Un client Kafka ne passe pas par une adresse unique. Il se connecte d'abord à l'adresse **bootstrap** et demande les **metadata** : la liste des brokers avec leur adresse, et le **leader** de chaque partition. Il écrit et lit ensuite **directement** sur le broker leader.

Chaque broker annonce donc une adresse (`advertised.listeners`), et cette adresse doit être **joignable par le client**. Dans le cluster, l'adresse interne du pod suffit. Depuis l'extérieur, elle ne mène nulle part : un seul LoadBalancer devant tous les brokers ne suffit pas, le client recevrait des adresses internes.

Les **listeners** de Strimzi règlent ce problème : chacun ouvre un port et annonce les bonnes adresses selon d'où vient le client.

```yaml
listeners:
  - { name: tls, port: 9093, type: internal, tls: true }
  - { name: external, port: 9094, type: loadbalancer, tls: true }
```

| Type               | Pour qui                                                                   |
| ------------------ | -------------------------------------------------------------------------- |
| `internal`         | Applications du même cluster Kubernetes                                    |
| `loadbalancer`     | Clients extérieurs, un LoadBalancer par broker                             |
| `ingress`, `route` | Clients extérieurs via un Ingress ou une Route OpenShift (TLS obligatoire) |
| `nodeport`         | Réseaux sans LoadBalancer                                                  |

Avec `loadbalancer`, Strimzi crée un LoadBalancer pour le bootstrap **et un par broker**, et annonce leurs adresses dans les metadata.

Strimzi pilote aussi l'écosystème : `KafkaConnect` et `KafkaConnector` pour les connecteurs, `KafkaMirrorMaker2` pour répliquer entre clusters, `KafkaBridge` pour une API HTTP.

> [!TIP]
> Partitions, réplication, ISR, groupes de consumers : tout ce qui se passe **dans** Kafka est animé dans la formation [Kafka](/kafka).
