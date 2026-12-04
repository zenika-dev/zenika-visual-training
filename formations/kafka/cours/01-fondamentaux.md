---
numero: 1
titre: Les fondamentaux
chapitre: Concepts et fondamentaux
resume: Du journal en ajout seul au cluster de brokers piloté par KRaft.
duree: 35 min
niveau: Débutant
scene: fondamentaux
---

## Un commit log

id: log · type: notion · court: Commit log · apprendre: Pourquoi Kafka est un commit log

Au cœur de Kafka, il n'y a pas une file d'attente mais un **journal** : on ne fait qu'**ajouter à la fin** (_append only_).

Chaque message reçoit un numéro croissant dans ce journal : son **offset** (le nombre sur chaque cube). Un message écrit est **immuable** : on ne le modifie pas, seule la rétention le supprimera.

Le consumer lit dans l'ordre et retient simplement sa position (▲). Lire ne supprime rien.

> [!TIP]
> Un topic Kafka est un journal en ajout seul. Un consumer n'est qu'un curseur qui avance dans ce journal.

## Producers et consumers indépendants

id: independants · type: notion · court: Indépendants · apprendre: Producers et consumers découplés
change: + Consumer A (rapide) et consumer B (lent) | ~ Le producer alterne rafales et pauses

Le producer écrit sans savoir qui lira. Les consumers lisent **à leur rythme**, sans gêner le producer ni les autres lecteurs.

Deux applications lisent le même journal : **A** est rapide et colle à la fin, **B** est plus lent. Pendant une **rafale**, B prend du retard (le **lag**) ; quand le producer se calme, il rattrape.

Si B sort de la partie visible du log, une flèche indique son offset. Rien n'est perdu pour lui : les messages sont toujours sur le disque.

> [!TIP]
> Kafka découple les systèmes dans le temps : le producer n'attend pas les consumers, et chaque consumer garde sa propre position.

## Un topic, plusieurs partitions

id: partitions · type: notion · court: Partitions · apprendre: Topic, partitions et clés
change: + Partitions P1 et P2 | ~ Couleur du cube = clé du message

Un **topic** regroupe des messages d'un même sujet (ici `commandes`). Pour passer à l'échelle, il est découpé en **partitions** : chacune est un commit log indépendant, avec ses propres offsets.

La couleur représente la **clé** du message. Observez : une même clé tombe toujours dans la même partition. On verra pourquoi avec le partitioner.

> [!WARNING]
> L'ordre des messages est garanti à l'intérieur d'une partition, jamais entre partitions.

## Les partitions réparties sur le cluster

id: cluster · type: notion · court: Cluster · apprendre: Répartition sur un cluster de brokers
change: + Brokers 2 et 3 | ~ Une partition par broker

Un **broker** est un serveur Kafka. Le cluster répartit les partitions d'un topic sur ses brokers : P0 vit sur le broker 1, P1 sur le 2, P2 sur le 3.

Le producer envoie chaque message **directement** au broker qui héberge la partition, et le consumer lit de la même façon : aucun point central sur le chemin des données.

Sur le disque d'un broker, une partition est un répertoire : `commandes-0`, `commandes-1`…

> [!TIP]
> La partition est l'unité de parallélisme : plus de partitions sur plus de brokers, c'est plus de débit.

## Segments et rétention

id: segments · type: notion · court: Segments · apprendre: Segments et rétention
change: + Fichiers de segments | ~ Traits noirs : limites de segment

Dans le répertoire d'une partition, le journal est découpé en **segments**. Seul le dernier, le **segment actif** (jaune), reçoit des écritures.

Chaque segment porte le nom de son premier offset, avec un `.index` (offset → position dans le fichier) et un `.timeindex`. Quand il atteint `segment.bytes` (1 Go) ou `segment.ms` (7 jours), il est fermé et un nouveau démarre.

Avec `cleanup.policy=delete`, la rétention (`retention.ms`, 7 jours par défaut) supprime les **segments entiers** les plus anciens, jamais un message isolé.

> [!TIP]
> Écriture séquentielle en fin de fichier, suppression par segments entiers : c'est ce qui rend Kafka si rapide sur disque.

## La compaction : garder le dernier état

id: compaction · type: notion · court: Compaction · apprendre: La compaction par clé
change: + Log cleaner | ~ Lettre sur le cube = clé (A = alice, B = bob…)

Avec `cleanup.policy=compact`, Kafka raisonne en **clé** : pour chaque clé, il ne garde que le message le plus récent.

Le **log cleaner**, une tâche de fond, relit les segments fermés et ne garde que la dernière valeur de chaque clé (les cubes pâles disparaissent). Les **offsets ne changent pas** : il reste des trous dans la numérotation.

`alice` et `chloe` écrivent souvent, `dan` et `farid` rarement. Après compaction, chaque clé n'a plus qu'un message, quelle que soit son activité.

Cliquez sur **Supprimer bob** : le producer envoie un _tombstone_ (valeur nulle). Au passage suivant, le cleaner efface la clé.

> [!TIP]
> `delete` = un historique limité dans le temps. `compact` = la dernière valeur de chaque clé, sans limite de temps. On peut combiner les deux : `delete,compact`.

## KRaft : le quorum de controllers

id: kraft · type: notion · court: KRaft · apprendre: Le quorum KRaft et le controller actif
change: + Trois controllers | + Heartbeats des brokers

Qui sait quels brokers existent, quels topics, et qui héberge quelle partition ? Avant Kafka 4.0, ces **métadonnées** vivaient dans ZooKeeper, un second système à opérer.

Depuis Kafka 4.0, Kafka les gère lui-même avec **KRaft** (Kafka + Raft) : un **quorum de controllers** (3 ou 5 en production) tient un journal interne `__cluster_metadata`. Un seul controller est **actif** (★) ; les autres le suivent et peuvent prendre le relais.

Les brokers envoient des heartbeats (bulles grises) au controller actif et reçoivent les métadonnées (violet). Cliquez sur **Panne du controller actif**.

> [!NOTE]
> Le rôle d'un nœud se règle avec `process.roles` : broker, controller, ou les deux.

> [!TIP]
> Le controller ne voit passer aucun message métier : il gère l'état du cluster (topics, partitions, leaders, ISR). Pendant l'élection, les messages continuent de circuler.
