---
numero: 7
titre: Le protocole de groupe
chapitre: Le protocole de groupe
resume: Rebalance eager et cooperative, protocole consumer (KIP-848), liveness et static membership.
duree: 35 min
niveau: Avancé
scene: groupes
---

## Le protocole classic (eager)

id: eager · type: avous · court: Classic · apprendre: Le protocole classic : JoinGroup / SyncGroup

Ajoutez ou retirez un consumer. Chaque arrivée ou départ déclenche un **rebalance** :

1. les consumers s'enregistrent auprès du **coordinateur de groupe** (_join_) ;
2. le coordinateur désigne un **consumer leader** et lui envoie la liste des membres ;
3. le leader calcule le plan d'assignation et le renvoie ;
4. le coordinateur le propage à tous (_sync_).

Avec le `RangeAssignor` (eager), **tout le groupe s'arrête** pendant la réassignation : regardez le lag monter.

> [!NOTE]
> Autres déclencheurs : changement d'abonnement, ajout de partitions. `group.protocol=classic` reste le défaut, y compris en Kafka 4.x.

## Eager contre cooperative

id: cooperative · type: compromis · court: Cooperative · apprendre: Rebalance eager contre cooperative

Même scénario, avec le `CooperativeStickyAssignor`. Le protocole reste _JoinGroup / SyncGroup_, mais :

- **eager** : toutes les partitions sont révoquées, le groupe entier s'arrête ;
- **cooperative** : seules les partitions qui changent de consumer sont révoquées, les autres continuent d'être lues.

Le plan est _sticky_ : il garde au maximum les assignations existantes.

> [!TIP]
> Cooperative = moins de partitions déplacées, pas d'arrêt global. Mais tout le groupe participe encore à chaque rebalance.

## Le protocole consumer (KIP-848)

id: kip848 · type: solution · court: KIP-848 · apprendre: Le protocole consumer (KIP-848)
change: - Consumer leader | + Heartbeats

Les limites du classic se voient sur les grands groupes : tout le groupe participe à chaque rebalance, et un consumer lent bloque tout le monde.

Avec `group.protocol=consumer` (Kafka 4.0+, broker et client) :

1. chaque consumer envoie ses abonnements dans son **heartbeat** (bulles grises) ;
2. le **coordinateur calcule lui-même l'assignation** : plus de consumer leader ;
3. chaque consumer reçoit uniquement les partitions qu'il **gagne** (+P) ou **perd** (−P).

Le rebalance est **incrémental** : pas de barrière globale.

> [!TIP]
> L'assignor se choisit côté broker (`group.remote.assignor` : uniform ou range). En changer ne demande plus de redéployer les clients.

## Liveness

id: liveness · type: panne · court: Liveness · apprendre: Heartbeat, session.timeout.ms et max.poll.interval.ms

Un consumer est considéré vivant s'il remplit **deux conditions** :

- il envoie régulièrement un **heartbeat** : sans heartbeat pendant `session.timeout.ms` (45 s), il est exclu. Essayez **Crash**.
- il appelle régulièrement `poll()` : si un traitement dépasse `max.poll.interval.ms` (5 min), il est exclu **même s'il envoie encore ses heartbeats**. Essayez **Traitement trop long**.

Dans les deux cas, ses partitions sont réassignées. Le consumer lent rejoint le groupe à son prochain `poll()`. Durées accélérées.

> [!NOTE]
> Avec le protocole consumer, `session.timeout.ms` et l'intervalle de heartbeat se règlent côté broker (`group.consumer.*`). `max.poll.interval.ms` reste côté client.

## Le static membership

id: static · type: avous · court: Static · apprendre: Le static membership

Par défaut, un consumer qui redémarre **quitte puis rejoint** le groupe : deux rebalances. Sur un déploiement progressif de 50 instances, cela peut faire 100 rebalances.

Avec un identifiant stable, `group.instance.id`, le consumer retrouve **ses partitions** s'il revient avant l'expiration de sa session : **aucun rebalance**. Pendant son absence, ses partitions ne sont pas lues (le lag monte un peu).

Comparez **Redémarrer un consumer** avec et sans static membership.

> [!TIP]
> Static membership = des redémarrages (rolling update, Kubernetes) sans rebalance, au prix d'une courte pause sur les partitions concernées.

## Un consumer n'est pas thread safe

id: threads · type: compromis · court: Threads · apprendre: Pourquoi un consumer n'est pas thread safe

Un `KafkaConsumer` ne doit être utilisé que par **un seul thread** (seul `wakeup()` peut être appelé depuis un autre).

- **Une seule boucle** : les messages sont lus et traités dans la même boucle. L'ordre par partition est garanti.
- **Pool de threads** : les messages sont confiés à des workers. On gagne en parallélisme, mais l'ordre n'est **plus garanti**, et le commit des offsets devient délicat.

> [!TIP]
> Le parallélisme naturel de Kafka, c'est la partition. Pour paralléliser en gardant l'ordre : plus de partitions et plus de consumers.
