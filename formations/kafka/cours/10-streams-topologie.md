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

**Le besoin.** Les caisses publient les prix hors taxes. Le site web de Lille veut, pour chaque produit, une fiche prête à afficher : son nom et son prix TTC.

Voici les messages de départ. Chaque message Kafka a une **clé** et une **valeur**.

```yaml
# topic prix-ht : un message par prix
clé: { produit: TV, magasin: Lille }
valeur: { prixHt: 500 }

clé: { produit: TV, magasin: Lyon }
valeur: { prixHt: 480 }
```

```yaml
# topic produits : une fiche par produit
clé: TV
valeur: { nom: Téléviseur, tva: 0.20 }
```

Et le message attendu en sortie :

```yaml
# topic prix-ttc
clé: TV
valeur: { nom: Téléviseur, prixTtc: 600 }
```

Pour passer de l’un à l’autre, l’application enchaîne quatre opérations :

1. `filter` : garder les prix de Lille. Le prix de Lyon s’arrête là.
2. `selectKey` : remplacer la clé `{ produit: TV, magasin: Lille }` par `TV`, la clé du catalogue.
3. `join` : chercher la fiche `TV` et calculer 500 × 1,20 = 600.
4. `to` : écrire le résultat dans `prix-ttc`.

Cet enchaînement s’appelle une **topologie**.

**Dans la scène**, cliquez sur **Prix de Lille**, puis sur **Prix de Lyon**, et suivez chaque message.

> [!NOTE]
> Kafka Streams est une bibliothèque Java, pas un serveur. Ce code tourne dans votre application, qui lit et écrit dans Kafka comme un consumer et un producer.

## Transformer et choisir la clé

id: stateless · type: avous · court: Filtrer et changer la clé · apprendre: Distinguer une transformation de valeur d’un changement de clé
change: ~ Clé produit + magasin vers identifiant produit

**Le problème.** Pour joindre un prix et sa fiche, l’application doit avoir les deux messages sous la main **au même endroit**.

Or un topic est découpé en partitions, et Kafka range chaque message selon sa clé : même clé, même partition. Avec 2 partitions, on peut par exemple obtenir :

```yaml
# prix-ht · partition 0
clé: { produit: TV, magasin: Lille }
valeur: { prixHt: 500 }

# produits · partition 1
clé: TV
valeur: { nom: Téléviseur }
```

L’application traite chaque partition séparément : une **tâche** lit la partition 0 des deux topics, une autre lit la partition 1. La tâche 0 a le prix mais pas la fiche. La tâche 1 a la fiche mais pas le prix. La jointure est impossible.

**La solution** : donner au prix la même clé que la fiche, `TV`.

```yaml
# avant selectKey
clé: { produit: TV, magasin: Lille }
valeur: { prixHt: 500 }

# après selectKey
clé: TV
valeur: { prixHt: 500 }
```

Changer la clé ne déplace pas le message : il est toujours dans la partition 0. Kafka Streams le **réécrit** donc dans un topic interne (le topic de **repartition**). Rangé cette fois avec la clé `TV`, il atterrit dans la partition 1, à côté de la fiche.

**Comparez avec `mapValues`**, qui ne touche qu’à la valeur :

```yaml
# avant mapValues
clé: { produit: TV, magasin: Lille }
valeur: { prixHt: 500 }

# après mapValues
clé: { produit: TV, magasin: Lille }
valeur: { prixHt: 500, prixTtc: 600 }
```

La clé ne change pas, le message reste dans sa partition : pas de repartition.

**Dans la scène**, cliquez sur **mapValues** : le message va directement à la jointure. Cliquez sur **selectKey** : il passe d’abord par le topic de repartition.

**À retenir.** `join`, `groupBy` et `aggregate` ont besoin que les messages à rapprocher aient la même clé. Si ce n’est pas le cas, changez la clé : Kafka Streams ajoute une repartition.

## Joindre un événement à une table

id: jointure · type: solution · court: KStream et KTable · apprendre: Lire une jointure à partir de la clé et de la valeur courante
change: + Lookup dans le catalogue | + Sortie enrichie

Un topic peut se lire de deux façons. Prenons ces messages, écrits dans l’ordre dans `produits` :

```yaml
# clé    valeur
1. TV     { nom: Téléviseur }
2. TV     { nom: Téléviseur 55″ }
3. Radio  { nom: Radio FM }
4. TV     null
```

**Lu comme un KStream**, ce sont 4 événements, traités un par un. C’est ce qu’on veut pour les prix : chaque nouveau prix doit produire une fiche.

**Lu comme une KTable**, c’est une table qui garde la **dernière valeur** de chaque clé :

| Après le message | Contenu de la table                       |
| ---------------- | ----------------------------------------- |
| 1                | `TV → Téléviseur`                         |
| 2                | `TV → Téléviseur 55″`                     |
| 3                | `TV → Téléviseur 55″`, `Radio → Radio FM` |
| 4                | `Radio → Radio FM` (`null` supprime TV)   |

C’est ce qu’on veut pour le catalogue : seule la fiche actuelle compte.

La jointure `KStream`–`KTable` fonctionne comme une recherche dans une `Map` : pour chaque prix reçu, l’application cherche la ligne de même clé dans la table. Sans ligne, rien n’est publié.

```java
KTable<String, Produit> produits =
    builder.table("produits");

builder.<ClePrix, Prix>stream("prix-ht")
  .filter((cle, p) ->
      cle.magasin().equals("Lille"))
  .selectKey((cle, p) -> cle.produit())
  .join(produits, (p, fiche) ->
      new Fiche(fiche.nom(),
          p.prixHt() * (1 + fiche.tva())))
  .to("prix-ttc");
```

**Dans la scène** :

1. **Envoyer le prix** : la table n’a pas de ligne `TV`, rien ne sort.
2. **Mettre à jour la fiche**, puis renvoyez le prix : la fiche `Téléviseur 55″ · 600 € TTC` sort.
3. **Supprimer la fiche**, puis renvoyez le prix : plus rien ne sort.

Mettre à jour la fiche ne publie rien à elle seule : seul un nouveau prix déclenche la jointure.

## Distribuer les tâches

id: taches · type: notion · court: Tasks et instances · apprendre: Relier le nombre de tâches aux partitions de la topologie
change: + Deux tâches | + Rééquilibrage sur deux instances

Les topics de l’exemple ont **2 partitions**, donc l’application a **2 tâches**. Une tâche, c’est la topologie complète appliquée à une partition :

| Tâche   | Lit                                    | Exemple de messages      |
| ------- | -------------------------------------- | ------------------------ |
| tâche 0 | partition 0 de `prix-ht` et `produits` | prix et fiche de `Radio` |
| tâche 1 | partition 1 de `prix-ht` et `produits` | prix et fiche de `TV`    |

Lancez la même application sur plusieurs machines : les tâches se répartissent entre elles, comme les partitions entre les consumers d’un groupe.

| Instances lancées | Répartition                           |
| ----------------- | ------------------------------------- |
| 1                 | les 2 tâches sur la même machine      |
| 2                 | une tâche par machine                 |
| 3                 | la troisième machine n’a rien à faire |

**Dans la scène**, activez **Deux instances** et regardez les tâches se répartir.

Ce qui relie les instances entre elles, c’est leur `application.id`. Il doit être identique sur toutes les machines :

```properties
application.id=prix-ttc
bootstrap.servers=kafka:9092
```

> [!NOTE]
> Exercice. Le topic `prix-ht` passe à 6 partitions, et `produits` aussi. Combien de tâches ? Combien d’instances utiles au maximum ?

[DSL Apache Kafka Streams](https://kafka.apache.org/41/streams/developer-guide/dsl-api/)
