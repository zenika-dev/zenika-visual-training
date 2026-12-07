---
numero: 10
section: streams
titre: Construire une topologie Kafka Streams
chapitre: Kafka Streams
resume: Transformer un prix hors taxes de Lille en fiche produit TTC, étape par étape.
duree: 35 min
niveau: Intermédiaire
scene: streams-topologie
---

## Du topic d’entrée au topic de sortie

id: topologie · type: probleme · court: Topologie · apprendre: Repérer les sources, les transformations et la sortie
change: + Topic prix-ht | + Catalogue produits | + Topic prix-ttc

Une enseigne publie ses prix hors taxes dans le topic `prix-ht`. Elle veut un topic `prix-ttc` avec la fiche complète des produits vendus à Lille.

| Topic      | Clé           | Valeur                           |
| ---------- | ------------- | -------------------------------- |
| `prix-ht`  | `(TV, Lille)` | `500 €`                          |
| `prix-ht`  | `(TV, Lyon)`  | `480 €`                          |
| `produits` | `TV`          | `Téléviseur`                     |
| `prix-ttc` | `TV`          | `Téléviseur · Lille · 600 € TTC` |

Le prix de Lyon n’apparaît pas en sortie : il est écarté.

**Dans la scène**, cliquez sur **Prix de Lille** puis sur **Prix de Lyon**. Le premier traverse `filter`, puis `join`, et arrive dans `prix-ttc`. Le second s’arrête au filtre.

Ce graphe s’appelle une **topologie** : une source qui lit un topic, des opérations, une sortie qui écrit dans un topic. **Kafka Streams** est une simple bibliothèque Java : le calcul tourne dans votre application, pas dans les brokers.

> [!TIP]
> `builder.build().describe()` affiche la topologie en texte. Relisez-la avant de déployer.

## Transformer et choisir la clé

id: stateless · type: avous · court: Filtrer et changer la clé · apprendre: Distinguer une transformation de valeur d’un changement de clé
change: ~ Clé produit + magasin vers identifiant produit

La jointure avec le catalogue cherche le produit par sa clé `TV`. Or le prix arrive avec la clé `(TV, Lille)`. Il faut donc changer la clé avant la jointure.

| Opération   | Entrée                | Sortie                |
| ----------- | --------------------- | --------------------- |
| `mapValues` | `(TV, Lille) · 500 €` | `(TV, Lille) · 600 €` |
| `selectKey` | `(TV, Lille) · 500 €` | `TV · 500 €`          |

**Dans la scène**, essayez **mapValues** puis **selectKey**. Avec `mapValues`, le message va droit au traitement suivant. Avec `selectKey`, il passe d’abord par un topic de **repartition**.

Pourquoi ? Kafka range les messages dans les partitions selon leur clé. Avec une nouvelle clé, le message n’est peut-être plus dans la bonne partition. Kafka Streams le réécrit donc dans un topic interne, rangé par la nouvelle clé.

> [!WARNING]
> Chaque repartition coûte une écriture et une lecture de plus dans Kafka. Changez la clé une seule fois, au bon endroit.

**À retenir.** `filter` et `mapValues` gardent la clé. `selectKey`, `map` et `groupBy` la changent et peuvent déclencher une repartition.

## Joindre un événement à une table

id: jointure · type: solution · court: KStream et KTable · apprendre: Lire une jointure à partir de la clé et de la valeur courante
change: + Lookup dans le catalogue | + Sortie enrichie

Les deux topics ne se lisent pas de la même façon :

- `prix-ht` est un **KStream** : chaque message est un nouvel événement. Deux prix pour `TV` donnent deux calculs.
- `produits` est une **KTable** : chaque message remplace la ligne de sa clé. Deux fiches pour `TV` laissent une seule ligne, la dernière. Une valeur `null` supprime la ligne.

**Dans la scène** :

1. Cliquez sur **Envoyer le prix** : le catalogue n’a pas de fiche `TV`, rien ne sort.
2. Cliquez sur **Mettre à jour la fiche**, puis renvoyez le prix : la sortie contient `Téléviseur 55″ · 600 € TTC`.
3. Cliquez sur **Supprimer la fiche**, puis renvoyez le prix : plus rien ne sort.

Mettre à jour la fiche ne produit rien à elle seule. C’est l’arrivée d’un prix qui déclenche la jointure.

```java
// Serdes par défaut définis dans la configuration
KTable<String, Produit> produits =
    builder.table("produits");
KStream<ClePrix, Prix> prix =
    builder.stream("prix-ht");

prix.filter((cle, p) -> cle.magasin().equals("Lille"))
    // (TV, Lille) → TV
    .selectKey((cle, p) -> cle.produitId())
    // 500 € → 600 € TTC
    .join(produits, (p, fiche) -> ficheTtc(fiche, p))
    .to("prix-ttc");
```

> [!NOTE]
> Pour cette jointure, `prix-ht` et `produits` doivent avoir le même nombre de partitions. Si le catalogue est petit, une **GlobalKTable** en copie tout le contenu dans chaque instance et lève cette contrainte.

## Distribuer les tâches

id: taches · type: notion · court: Tasks et instances · apprendre: Relier le nombre de tâches aux partitions de la topologie
change: + Deux tâches | + Rééquilibrage sur deux instances

Les topics de l’exemple ont **2 partitions**. Kafka Streams crée donc **2 tâches** :

| Tâche   | Lit                                    |
| ------- | -------------------------------------- |
| tâche 0 | partition 0 de `prix-ht` et `produits` |
| tâche 1 | partition 1 de `prix-ht` et `produits` |

**Dans la scène**, activez **Deux instances**. Les deux tâches se répartissent entre les deux instances. Il y a toujours 2 tâches : le nombre de partitions fixe le parallélisme maximal. Une troisième instance n’aurait rien à faire.

Toutes les instances d’une même application partagent le même `application.id`. Ce nom les regroupe, comme un groupe de consommateurs.

```properties
application.id=prix-ttc
bootstrap.servers=kafka:9092
```

> [!NOTE]
> Exercice. Le prix `(TV, Lille)` est rangé dans la partition 1 de `prix-ht`. La fiche `TV` est dans la partition 0 de `produits`. Quelle étape permet à une même tâche de voir les deux ?

[DSL Apache Kafka Streams](https://kafka.apache.org/41/streams/developer-guide/dsl-api/)
