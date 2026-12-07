/* Fiches ouvertes au clic sur les éléments des scènes Kafka. L'ordre compte : la première fiche dont un motif correspond l'emporte. */
import { defineGlossaire } from '~/utils/glossary';

export default defineGlossaire({
  /* ---------- clients ---------- */
  producer: {
    titre: 'Producer',
    texte:
      'L’application qui **écrit** des messages dans un topic. Pour chaque message, elle choisit la partition (d’après la clé), regroupe les messages en lots et les envoie au broker leader de la partition.',
    motifs: [/^producer/i, /^KafkaProducer/, /^producteur/i, /^send\(record\)$/],
    lecon: 'production',
  },
  consumerGroup: {
    titre: 'Groupe de consumers',
    texte:
      'Des consumers qui partagent le même `group.id` se **répartissent les partitions** d’un topic : chaque partition est lue par un seul membre du groupe. Deux groupes différents lisent chacun tous les messages.',
    motifs: [/^group\.id/, /^coordinateur de groupe$/],
    lecon: 'groupes',
  },
  consumer: {
    titre: 'Consumer',
    texte:
      'L’application qui **lit** les messages d’un topic, partition par partition, dans l’ordre. Elle enregistre régulièrement sa position (l’**offset**) pour reprendre au bon endroit après un redémarrage.',
    motifs: [/^consumer/i, /^KafkaConsumer/, /^(analytics|earliest|latest)-\d/, /^facturation$/],
    lecon: 'consommation',
  },
  partitioner: {
    titre: 'Partitioner',
    texte:
      'Choisit la partition de chaque message. Avec une clé : `hash(clé) % nombre de partitions`, donc la même clé va toujours dans la même partition. Sans clé, les messages sont répartis par lots.',
    motifs: [/partitioner$/i],
    lecon: 'production',
  },
  serializer: {
    titre: 'Sérialiseur',
    texte:
      'Transforme la clé et la valeur (objets Java, JSON…) en **octets**, seul format que Kafka transporte. Le consumer fait l’inverse avec un désérialiseur.',
    motifs: [/s[ée]riali/i],
    lecon: 'production',
  },
  accumulator: {
    titre: 'Accumulateur et sender',
    texte:
      'Le producer ne part pas message par message : l’**accumulateur** remplit un lot par partition, puis le **sender** envoie les lots pleins (`batch.size`) ou après un court délai (`linger.ms`).',
    motifs: [/accumulator$/i, /^RecordAccumulator/, /^sender$/],
    lecon: 'production',
  },
  compression: {
    titre: 'Compression',
    texte:
      'Le producer compresse chaque lot (`lz4`, `zstd`…). Le broker le stocke tel quel, et le consumer le décompresse : moins de réseau et de disque, pour un peu de CPU côté clients.',
    motifs: [/^compress/i],
    lecon: 'production',
  },
  schemaRegistry: {
    titre: 'Schema Registry',
    texte:
      'Un service qui stocke les **schémas** (Avro, Protobuf, JSON Schema) des messages. Le producer y enregistre son schéma et n’envoie qu’un identifiant ; il refuse les évolutions incompatibles.',
    motifs: [/^Schema Registry/],
    lecon: 'schemas',
  },

  /* ---------- cluster ---------- */
  controller: {
    titre: 'Contrôleur KRaft',
    texte:
      'Des nœuds qui tiennent les **métadonnées du cluster** (topics, partitions, leaders) dans le journal `__cluster_metadata`. Quand un broker tombe, le contrôleur élit un nouveau leader pour ses partitions.',
    motifs: [/^controller \d/i, /^contr[ôo]leur KRaft$/i, /^quorum KRaft/],
    lecon: 'replication',
  },
  consumerOffsets: {
    titre: '__consumer_offsets',
    texte:
      'Le topic interne où les groupes enregistrent leur position de lecture (l’**offset committé**) pour chaque partition. Au redémarrage, un consumer reprend depuis cet offset.',
    motifs: [/^__consumer_offsets$/],
    lecon: 'consommation',
  },
  txCoordinator: {
    titre: 'Coordinateur de transactions',
    texte:
      'Le broker qui suit une transaction : il enregistre les partitions touchées, puis écrit un marqueur de validation ou d’annulation dans chacune. C’est la base de l’**exactly-once**.',
    motifs: [/^coordinateur de transactions$/],
    lecon: 'garanties',
  },
  isolation: {
    titre: 'Niveau d’isolation',
    texte:
      'Avec `isolation.level=read_committed`, le consumer ne voit que les messages des transactions validées. Avec `read_uncommitted` (par défaut), il voit tout, y compris ce qui sera annulé.',
    motifs: [/^read_(un)?committed$/],
    lecon: 'garanties',
  },
  logCleaner: {
    titre: 'Log cleaner',
    texte:
      'Une tâche de fond des brokers pour les topics **compactés** : elle ne garde que le dernier message de chaque clé et supprime les clés marquées par un message `null`.',
    motifs: [/^log cleaner/],
    lecon: 'fondamentaux',
  },
  replication: {
    titre: 'Réplication',
    texte:
      'Chaque partition a un **leader**, qui reçoit les écritures, et des **followers** qui en gardent une copie. Si le leader tombe, un follower à jour (dans l’ISR) prend le relais.',
    motifs: [/^cluster · broker leader/, /^brokers leaders$/],
    lecon: 'replication',
  },

  /* ---------- Kafka Streams ---------- */
  instanceStreams: {
    titre: 'Instance Kafka Streams',
    texte:
      'Une copie de votre application qui tourne quelque part. Toutes les instances avec le même `application.id` se partagent les **tâches**, comme des consumers d’un même groupe.',
    motifs: [/^instance/i],
    lecon: 'streams-topologie',
  },
  tache: {
    titre: 'Tâche (task)',
    texte:
      'La topologie appliquée à **une partition** de chaque topic d’entrée. Avec 4 partitions, l’application a 4 tâches, réparties entre threads et instances : c’est la limite du parallélisme.',
    motifs: [/^t[âa]che/i, /^entrées P\d/],
    lecon: 'streams-topologie',
  },
  repartition: {
    titre: 'Topic de repartition',
    texte:
      'Un topic interne créé par Kafka Streams quand une opération change la clé avant un `join` ou un `groupBy`. Les messages y sont réécrits pour que la même clé arrive dans la même tâche.',
    motifs: [/repartition/i],
    lecon: 'streams-topologie',
  },
  changelog: {
    titre: 'Changelog',
    texte:
      'Un topic interne qui journalise chaque mise à jour d’un **state store**. Si l’instance perd son disque, la tâche relit le changelog pour reconstruire le store.',
    motifs: [/^changelog$/i],
    lecon: 'streams-etat',
  },
  standby: {
    titre: 'Réplique standby',
    texte:
      'Une copie à jour d’un state store, tenue par une autre instance (`num.standby.replicas`). En cas de panne, la tâche y repart sans relire tout le changelog.',
    motifs: [/standby/i],
    lecon: 'streams-exploitation',
  },
  globalKTable: {
    titre: 'GlobalKTable',
    texte:
      'Une table copiée **en entier** dans chaque instance. Pratique pour un petit référentiel (pays, configuration) : la jointure peut utiliser n’importe quel champ du message, sans repartition.',
    motifs: [/GlobalKTable/],
    lecon: 'streams-processeurs',
  },
  ktable: {
    titre: 'KTable',
    texte:
      'Un topic lu comme une **table** : chaque message remplace la ligne de sa clé, un message `null` la supprime. On s’en sert pour un état courant (catalogue, solde, total).',
    motifs: [/KTable/, /^produits$/, /^CA par ville$/],
    types: ['cyl'],
    lecon: 'streams-topologie',
  },
  stateStore: {
    titre: 'State store',
    texte:
      'Une petite base locale (RocksDB ou mémoire) où une tâche garde son état : totaux, dernières valeurs, empreintes. Chaque mise à jour est aussi écrite dans un **changelog**.',
    motifs: [/store/i, /^empreintes$/, /^état actif$/, /^agrégat$/],
    lecon: 'streams-etat',
  },
  dlq: {
    titre: 'Dead-letter queue (DLQ)',
    texte:
      'Un topic où l’on range les messages impossibles à traiter, avec la cause de l’erreur, au lieu d’arrêter l’application. On les analyse et on les rejoue plus tard.',
    motifs: [/-dlq$/],
    lecon: 'streams-processeurs',
  },
  filter: {
    titre: 'filter',
    texte:
      'Garde ou écarte chaque message selon une condition. La clé ne change pas : aucune repartition.',
    motifs: [/^filter$/],
    lecon: 'streams-topologie',
  },
  mapSelect: {
    titre: 'mapValues et selectKey',
    texte:
      '`mapValues` transforme la valeur et garde la clé. `selectKey` (comme `map`) change la clé : si une jointure ou un regroupement suit, Kafka Streams ajoute une repartition.',
    motifs: [/^op[ée]rateur$/, /mapValues|selectKey/],
    lecon: 'streams-topologie',
  },
  join: {
    titre: 'Jointure',
    texte:
      'Rapproche deux sources **par leur clé**. Flux–table : chaque événement cherche la ligne courante de la table. Table–table : une vue recalculée à chaque changement. Flux–flux : deux événements proches dans le temps.',
    motifs: [/join/i, /^Flux–table$/],
    lecon: 'streams-topologie',
  },
  aggregate: {
    titre: 'groupBy et aggregate',
    texte:
      '`groupBy` choisit la clé de regroupement (la ville), `aggregate` met à jour un résultat par clé (le total) dans un state store, à chaque nouveau message.',
    motifs: [/^groupBy/, /^aggregate/],
    lecon: 'streams-etat',
  },
  split: {
    titre: 'split',
    texte:
      'Envoie chaque message dans une branche selon des conditions, par exemple les conversions réussies d’un côté et les erreurs de l’autre.',
    motifs: [/^split$/],
    lecon: 'streams-processeurs',
  },
  processor: {
    titre: 'Processor API',
    texte:
      'Pour ce que le DSL ne sait pas faire : lire les headers, utiliser un store à la main, programmer une action périodique. `processValues` garde la clé, `process` peut la changer.',
    motifs: [/^process(Values)?$/, /^convertir$/],
    lecon: 'streams-processeurs',
  },
  timestampExtractor: {
    titre: 'TimestampExtractor',
    texte:
      'Dit à Kafka Streams **quelle heure** attribuer à chaque message : par défaut celle du message Kafka, ou une date métier lue dans la valeur (l’heure du paiement).',
    motifs: [/^TimestampExtractor$/],
    lecon: 'streams-fenetres',
  },
  fenetre: {
    titre: 'Fenêtre',
    texte:
      'Une tranche de temps dans laquelle on agrège : **tumbling** (tranches fixes), **hopping** (tranches qui se chevauchent), **session** (tant que l’activité continue). La période de grâce accepte les retardataires.',
    motifs: [/^fen[êe]tre/i, /^\[\d+:\d+/, /^(Tumbling|Hopping|Session)$/],
    lecon: 'streams-fenetres',
  },
  ponctuation: {
    titre: 'Ponctuation',
    texte:
      'Une action lancée à intervalle régulier par un processeur. `WALL_CLOCK_TIME` suit l’horloge de la machine ; `STREAM_TIME` n’avance que quand des messages arrivent.',
    motifs: [/^(STREAM|WALL_CLOCK)_TIME$/, /^horloge système$/],
    lecon: 'streams-processeurs',
  },
  topicNameExtractor: {
    titre: 'TopicNameExtractor',
    texte:
      'Choisit le topic de sortie **pour chaque message**, par exemple d’après le pays de la vente. Les topics possibles doivent exister à l’avance.',
    motifs: [/^TopicNameExtractor$/],
    lecon: 'streams-processeurs',
  },
  testDriver: {
    titre: 'TopologyTestDriver',
    texte:
      'Exécute la topologie **sans Kafka**, dans un test unitaire. On écrit dans un `TestInputTopic`, on lit un `TestOutputTopic` : rapide et déterministe.',
    motifs: [/^TopologyTestDriver$/, /^Test(Input|Output)Topic$/],
    lecon: 'streams-exploitation',
  },

  /* ---------- stockage ---------- */
  partition: {
    titre: 'Partition',
    texte:
      'Un topic est découpé en partitions : des journaux où les messages sont **ajoutés à la fin**, numérotés par un offset. L’ordre est garanti dans une partition, pas entre partitions.',
    motifs: [/^P\d+\b/, /· P\d+$/, /^partition P\d/],
    lecon: 'fondamentaux',
  },
  broker: {
    titre: 'Broker',
    texte:
      'Un serveur Kafka. Il stocke les partitions sur disque et répond aux producers et aux consumers. Un cluster compte plusieurs brokers pour répartir la charge et répliquer les données.',
    motifs: [/^B\d+$/, /^broker \d/i, /^pad-b\d/, /^log-b\d/],
    lecon: 'fondamentaux',
  },
  topic: {
    titre: 'Topic',
    texte:
      'Un flux de messages nommé, par exemple `commandes`. Les producers y écrivent, les consumers y lisent. Il est découpé en **partitions** et les messages y restent selon la rétention, même après lecture.',
    motifs: [
      /^topic /,
      /^(prix-(ht|ttc)|prix|produits|ventes|commandes|ca|CA par ville|fiches enrichies)( |$)/,
      /^ventes-/,
    ],
    types: ['block', 'pad', 'log'],
    lecon: 'fondamentaux',
  },
});
