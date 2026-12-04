---
numero: 2
titre: La production
chapitre: La production de messages
resume: Ce que fait le KafkaProducer entre send() et l'écriture sur le broker.
duree: 30 min
niveau: Intermédiaire
scene: production
---

## Le pipeline d'un producer

id: pipeline · type: notion · court: Pipeline · apprendre: Le pipeline interne d'un KafkaProducer

Votre code crée un `ProducerRecord {topic, key, value}` et appelle `send()`. Cet appel est **asynchrone** : il rend la main tout de suite.

Dans le `KafkaProducer`, le record traverse ensuite :

- le **serializer** : objet → octets ;
- le **partitioner** : quelle partition ?
- l'**accumulator** : un batch par partition ;
- le **sender**, un thread d'I/O, qui envoie les batches au broker leader.

Quand le broker a répondu, le **callback** reçoit un `RecordMetadata` : topic, partition, offset, timestamp.

> [!WARNING]
> `send()` ne veut pas dire « écrit ». C'est le callback (ou le `Future`) qui dit où et si le message a été écrit. Pensez aussi à `flush()` / `close()` avant d'arrêter l'application.

## Tout devient octets

id: serialisation · type: notion · court: Sérialisation · apprendre: Pourquoi tout devient tableau d'octets

Le cluster ne stocke ni texte ni objets : il garde des **tableaux d'octets**. Avant l'envoi, la clé passe dans le `key.serializer` et la valeur dans le `value.serializer`.

Avec `StringSerializer`, la clé `"alice"` devient 5 octets UTF-8, et la valeur JSON une quarantaine. Les octets affichés sont les vrais.

Le consumer devra utiliser le `Deserializer` correspondant.

> [!TIP]
> Kafka ne connaît ni Java, ni JSON, ni Avro. Le format est un contrat entre ceux qui écrivent et ceux qui lisent.

## Le partitioner : la clé décide

id: cle · type: notion · court: Clé · apprendre: Le partitioner : murmur2(clé) % partitions
change: + Topic de 3 partitions | + Calcul du partitioner

Si la clé n'est pas nulle, la partition est choisie ainsi :

`murmur2(octets de la clé) % nombre de partitions`

Le calcul affiché est le vrai, le même que `Utils.murmur2` du client Java. Conséquence : une même clé va **toujours** dans la même partition, et les événements d'`alice` restent dans l'ordre.

Un partitioner personnalisé reste possible avec `partitioner.class`.

> [!WARNING]
> Ajouter des partitions à un topic existant change le modulo : une clé ne tombe plus au même endroit qu'avant.

## Sans clé : le partitionnement sticky

id: sticky · type: compromis · court: Sans clé · apprendre: Le partitionnement sticky sans clé
change: + Bouton « avec clé / sans clé »

Si la clé est **nulle**, il n'y a rien à hasher. Plutôt que d'envoyer chaque message sur une partition différente (ce qui ferait de tout petits batches), le producer **remplit un batch sur une partition**, puis passe à une autre : c'est le partitionnement **sticky**.

Depuis Kafka 3.3 (KIP-794), il favorise en plus les partitions des brokers les plus rapides.

Basculez entre les deux modes pour comparer.

> [!TIP]
> Sans clé : bonne répartition et gros batches, mais aucune garantie d'ordre entre deux messages.

## Le batching

id: batching · type: avous · court: Batching · apprendre: batch.size et linger.ms
change: + RecordAccumulator : un batch par partition

Envoyer chaque message seul coûterait une requête réseau par message. Le producer les regroupe dans un **batch par partition**.

Un batch part quand il est **plein** (`batch.size`, 16 Ko par défaut) ou quand **le délai est écoulé** (`linger.ms`, 5 ms par défaut depuis Kafka 4.0, 0 avant).

Comparez les deux réglages : nombre de requêtes et taille moyenne des batches. Les durées sont ralenties pour être visibles.

> [!TIP]
> Un peu de latence achète beaucoup de débit : moins de requêtes, des batches plus gros, une meilleure compression.

## La compression

id: compression · type: compromis · court: Compression · apprendre: Les codecs de compression
change: + Compresseur entre l'accumulator et le broker

Le producer compresse **le batch entier** (`compression.type`). Plus le batch est gros, plus la compression est efficace : ses messages se ressemblent.

Avec le réglage par défaut du topic (`compression.type=producer`), le broker stocke le batch compressé, les followers le répliquent sous cette forme et le consumer le décompresse à la lecture. On gagne sur le réseau, la réplication et le disque.

Dans la partition, chaque bloc rose représente un batch stocké. Le nombre sur le bloc indique combien de messages il contient. Chaque message conserve son propre offset.

Changez de codec et regardez combien de temps le batch reste dans le compresseur :

- **gzip** : très compact mais lent ;
- **snappy** et **lz4** : très rapides, compression moyenne (lz4 est le choix courant) ;
- **zstd** : presque aussi compact que gzip, pour bien moins de CPU.

> [!NOTE]
> Les valeurs affichées sont des ordres de grandeur : elles dépendent beaucoup des données.

## La garantie d'ordre

id: ordre · type: notion · court: Ordre · apprendre: La garantie d'ordre par partition
change: ~ Cubes numérotés par clé : a3 = 3e message d'alice

Kafka garantit l'ordre **à l'intérieur d'une partition seulement**.

Le consumer lit les partitions en parallèle : l'ordre global d'envoi est perdu. Mais pour une clé donnée tout arrive dans l'ordre, puisque tous ses messages sont dans la même partition.

Avec l'idempotence (activée par défaut), cet ordre tient même en cas de _retry_, tant que `max.in.flight.requests.per.connection ≤ 5`.

> [!TIP]
> Besoin d'ordre entre des événements ? Donnez-leur la même clé.
