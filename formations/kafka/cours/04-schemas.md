---
numero: 4
titre: Les schémas
chapitre: La gestion des schémas
resume: Avro, le format des messages sérialisés et l'évolution des schémas.
duree: 35 min
niveau: Intermédiaire
scene: schemas
---

## JSON contre Avro

id: avro · type: probleme · court: Avro · apprendre: Pourquoi structurer la donnée avec un schéma

En JSON, chaque message répète le nom de chaque champ, et rien ne garantit sa structure.

Avec **Avro**, le schéma (écrit en JSON) décrit la structure une fois pour toutes. Le message ne contient plus **que les valeurs**, dans l'ordre du schéma, en binaire compact.

Basculez entre les deux formats : les octets affichés sont les vrais. En Avro, une `string` est encodée par sa longueur (varint zigzag) suivie de ses octets UTF-8.

> [!TIP]
> Un schéma, c'est des échanges plus sûrs, moins de traitement côté consumer et un stockage plus compact. Il permet aussi de générer le code (plugins Maven, Gradle).

## Le Schema Registry côté producer

id: registry · type: solution · court: Registry · apprendre: Magic byte, id de schéma et Schema Registry
change: + Schema Registry | ~ Le message porte l'id du schéma

Le message ne contient pas le schéma, seulement son **identifiant** :

- octet 0 : le **magic byte**, toujours 0 ;
- octets 1 à 4 : l'**id du schéma** dans le Schema Registry ;
- octets 5 et suivants : la donnée en binaire Avro.

Au premier envoi, le `KafkaAvroSerializer` enregistre le schéma (ou récupère son id) auprès du registry, puis le garde **en cache** : le registry n'est pas appelé à chaque message. Les schémas sont rangés par **subject**, par défaut `<topic>-value`.

> [!NOTE]
> En production, on désactive souvent `auto.register.schemas` : les schémas sont enregistrés par la CI.

> [!TIP]
> Le Schema Registry gère Avro, Protobuf et JSON Schema. Il ne voit jamais passer les messages, seulement les schémas.

## Désérialiser côté consumer

id: deserialisation · type: notion · court: Consumer · apprendre: La désérialisation côté consumer

Le consumer reçoit les octets tels que le producer les a écrits. Le `KafkaAvroDeserializer` :

- vérifie le magic byte et lit l'**id du schéma** (7) ;
- récupère le schéma auprès du registry la première fois (`GET /schemas/ids/7`), puis le garde en cache ;
- décode les valeurs Avro et reconstruit l'objet.

Par défaut, il produit un `GenericRecord`. Avec `specific.avro.reader=true`, il instancie la classe générée (`Client`).

> [!TIP]
> Producer et consumer ne se connaissent pas : seul le schéma, référencé par son id, les relie.

## Lire avec un autre schéma

id: lecteur · type: notion · court: Lecteur · apprendre: Lire une donnée écrite avec un autre schéma
change: + Bouton pour inverser le sens de lecture

Pour décoder un message Avro, on utilise **deux schémas** : celui avec lequel le message a été **écrit** (retrouvé grâce à l'id) et celui de l'application qui **lit**.

Avro compare les champs un par un, côté lecteur :

- le champ existe dans la donnée : il est **lu** ;
- il n'existe pas mais a une **valeur par défaut** : on prend le défaut ;
- il n'existe pas et **n'a pas de défaut** : **erreur**.

Les champs de la donnée que le lecteur ne connaît pas sont **ignorés**.

Ici V1 a un `fax`, V2 l'a remplacé par un `email` avec défaut `null`. Inversez le sens de lecture.

> [!WARNING]
> Le seul cas qui casse : le lecteur attend un champ que la donnée n'a pas, et ce champ n'a pas de défaut.

## BACKWARD, FORWARD, FULL

id: compat · type: avous · court: Compatibilité · apprendre: Les modes de compatibilité

Quand on propose une nouvelle version d'un schéma, le registry vérifie qu'elle reste compatible. Il ne fait que **deux tests**, avec la règle de l'étape précédente :

- **BACKWARD** : le **nouveau** schéma sait-il lire les **anciennes** données ? Si oui, on met à jour les **consumers d'abord**.
- **FORWARD** : l'**ancien** schéma sait-il lire les **nouvelles** données ? Si oui, on met à jour les **producers d'abord**.
- **FULL** : les deux tests passent, l'ordre de déploiement est indifférent.

Choisissez une modification de V1 et regardez les deux tests.

| modification                   | BACKWARD | FORWARD | FULL |
| ------------------------------ | :------: | :-----: | :--: |
| ajouter un champ avec défaut   |    ✓     |    ✓    |  ✓   |
| supprimer un champ avec défaut |    ✓     |    ✓    |  ✓   |
| supprimer un champ sans défaut |    ✓     |    ✗    |  ✗   |
| ajouter un champ sans défaut   |    ✗     |    ✓    |  ✗   |

> [!TIP]
> BACKWARD est le mode par défaut. Pour rester FULL, ne touchez qu'à des champs qui ont un défaut. Les modes `*_TRANSITIVE` font les mêmes tests contre toutes les versions précédentes.
