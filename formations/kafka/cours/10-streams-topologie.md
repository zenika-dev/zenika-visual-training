---
numero: 10
section: streams
titre: Construire une topologie Kafka Streams
chapitre: Kafka Streams
resume: Enrichir les prix d’un catalogue et suivre la clé, les topics et les tâches qui exécutent la topologie.
duree: 35 min
niveau: Intermédiaire
scene: streams-topologie
---

## Du topic d’entrée au topic de sortie

id: topologie · type: probleme · court: Topologie · apprendre: Repérer les sources, les transformations et la sortie
change: + Topic prix-ht | + Catalogue produits | + Topic prix-ttc

Une enseigne publie des prix hors taxes et la fiche de chaque produit dans deux topics. Elle veut produire la fiche enrichie des produits de Lille, avec leur prix TTC. **Kafka Streams** est une bibliothèque Java embarquée dans l’application. Les brokers stockent les événements. L’application les lit, exécute la transformation, puis publie le résultat dans Kafka.

Le même modèle sert à tenir un stock, calculer des points de fidélité ou rapprocher des opérations pour détecter une fraude. Le calcul se met à jour au fil des événements. L’exemple du catalogue vient de l’atelier Kafka Streams de Zenika.

Envoyez un prix de **Lille** puis un prix de **Lyon**. Suivez le trajet dans le graphe. Le premier traverse le filtre et la jointure avec le catalogue, puis atteint la sortie. Le second s’arrête au filtre.

Une **topologie** est le graphe de traitement déclaré par l’application. Un processeur source lit un topic, les processeurs intermédiaires transforment les enregistrements et un processeur de sortie les publie. `StreamsBuilder` construit ce graphe et `KafkaStreams.start()` le met en service. En Spring, le cycle de vie peut être géré avec `@EnableKafkaStreams` et un `StreamsBuilder` configuré comme bean.

> [!TIP]
> Nommez les nœuds avec `Named.as()` ou `withName()` selon l’opérateur. `builder.build().describe()` permet de relire les sources, sous-topologies et topics intermédiaires avant de déployer.

## Transformer et choisir la clé

id: stateless · type: avous · court: Filtrer et changer la clé · apprendre: Distinguer une transformation de valeur d’un changement de clé
change: ~ Clé produit + magasin vers identifiant produit

Un filtre ou un calcul de TVA peut travailler sur un seul enregistrement. Essayez **mapValues** et **selectKey** dans la scène. Observez la clé à la sortie du processeur, puis suivez le message dans le topic de repartition quand la clé change. La scène représente une jointure par produit située en aval.

| Opération                     | Rôle                                              | Effet sur la clé |
| ----------------------------- | ------------------------------------------------- | ---------------- |
| `filter`, `filterNot`         | Garder ou écarter un événement                    | Conservée        |
| `mapValues`, `flatMapValues`  | Transformer la valeur en une ou plusieurs valeurs | Conservée        |
| `map`, `flatMap`, `selectKey` | Transformer l’enregistrement ou choisir une clé   | Peut changer     |

Changer la clé dans le graphe et repartitionner dans Kafka sont deux opérations distinctes. Lorsqu’une opération aval exige des données réparties par la nouvelle clé, le DSL peut écrire et relire un **topic interne de repartition**. Un `repartition()` explicite permet de fixer son nom, ses Serdes et le nombre de partitions. Chaque passage supplémentaire consomme du débit réseau et disque.

## Joindre un événement à une table

id: jointure · type: solution · court: KStream et KTable · apprendre: Lire une jointure à partir de la clé et de la valeur courante
change: + Lookup dans le catalogue | + Sortie enrichie

Un **KStream** porte les événements successifs. Une **KTable** interprète ses enregistrements comme des mises à jour par clé. Dans le catalogue, deux valeurs successives de `TV` modifient une seule ligne et une valeur nulle supprime cette ligne.

Avec la jointure interne de la scène, envoyez un prix pour une fiche absente. Cliquez ensuite sur **Mettre à jour la fiche**, puis renvoyez le prix. Dans la jointure `KStream–KTable` illustrée ici, la publication de la fiche met à jour la table. Le prochain prix déclenche la jointure.

```java
KTable<String, Produit> produits = builder.table(
    "produits", Consumed.with(Serdes.String(), produitSerde));
KStream<ClePrix, Prix> prix = builder.stream(
    "prix-ht", Consumed.with(clePrixSerde, prixSerde));

prix.filter((cle, valeur) -> "Lille".equals(cle.magasin()), Named.as("filtrer-lille"))
    .selectKey((cle, valeur) -> cle.produitId(), Named.as("cle-produit"))
    .join(produits, (valeur, produit) -> ficheTtc(produit, valeur),
          Joined.with(Serdes.String(), prixSerde, produitSerde))
    .to("prix-ttc", Produced.with(Serdes.String(), ficheSerde));
```

Les types métier, Serdes et `ficheTtc` viennent de l’application. Une jointure locale par clé exige le même nombre de partitions et une stratégie compatible des deux côtés. Une **GlobalKTable** réplique toutes les partitions du référentiel dans chaque instance et permet un lookup avec une clé dérivée de l’événement. Elle convient aux petits référentiels, avec un coût de stockage par instance.

## Distribuer les tâches

id: taches · type: notion · court: Tasks et instances · apprendre: Relier le nombre de tâches aux partitions de la topologie
change: + Deux tâches | + Rééquilibrage sur deux instances

Les deux topics de l’exemple ont deux partitions co-partitionnées. Dans cette sous-topologie, la tâche 0 traite les partitions 0 des deux topics et la tâche 1 traite les partitions 1. Une même tâche exécute son propre traitement sur ses partitions.

Activez **Deux instances**. Les tâches se répartissent entre elles. Le nombre de tâches reste de deux. Une instance peut héberger un ou plusieurs threads de traitement et un thread peut prendre plusieurs tâches.

Les instances qui exécutent la même application partagent `application.id`. Ce nom identifie notamment leur groupe de consommateurs et préfixe leurs topics internes. Configurez aussi `bootstrap.servers` et les Serdes par défaut, ou indiquez-les localement avec `Consumed.with` et `Produced.with`. Les topics d’entrée et de sortie doivent être disponibles.

> [!NOTE]
> Exercice. Dessinez la topologie visible après `describe()`, repérez le changement de clé et prédisez où iront deux prix du même produit après repartition.

[DSL Apache Kafka Streams](https://kafka.apache.org/41/streams/developer-guide/dsl-api/)
