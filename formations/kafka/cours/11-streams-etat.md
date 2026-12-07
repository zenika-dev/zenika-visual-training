---
numero: 11
section: streams
titre: Agréger et restaurer l’état
chapitre: Kafka Streams
resume: Calculer le chiffre d’affaires par ville, corriger une vente et retrouver ses totaux après une panne.
duree: 35 min
niveau: Intermédiaire
scene: streams-etat
---

## Additionner des ventes par ville

id: agreger · type: solution · court: Agrégation de flux · apprendre: Suivre une agrégation incrémentale après repartition
change: + Clé ville | + State store local | + Topic CA

**Le besoin.** Afficher le chiffre d’affaires de chaque ville, à jour à chaque vente.

En entrée, une vente par message, avec son identifiant comme clé :

```yaml
# topic ventes
clé: v-1
valeur: { ville: Lille, montant: 40 }

clé: v-2
valeur: { ville: Lille, montant: 40 }

clé: v-3
valeur: { ville: Lyon, montant: 25 }
```

En sortie, un total par ville, republié à chaque vente :

```yaml
# topic ca
clé: Lille   valeur: 40
clé: Lille   valeur: 80
clé: Lyon    valeur: 25
```

**Étape 1 : regrouper par ville.** On additionne par ville, mais la clé est `v-1`. `groupBy` remplace la clé par la ville :

```yaml
# avant groupBy
clé: v-2
valeur: { ville: Lille, montant: 40 }

# après groupBy
clé: Lille
valeur: { ville: Lille, montant: 40 }
```

La clé change, donc Kafka Streams **repartitionne** (vu à la leçon précédente) : toutes les ventes de Lille arrivent dans la même tâche.

**Étape 2 : additionner.** La tâche garde le total courant de chaque ville dans un **state store**, une `Map` locale persistée sur disque. Pour chaque vente : lire l’ancien total, ajouter le montant, écrire le nouveau total, le publier.

| Vente | Store avant  | Store après             |
| ----- | ------------ | ----------------------- |
| v-1   | vide         | `Lille → 40`            |
| v-2   | `Lille → 40` | `Lille → 80`            |
| v-3   | `Lille → 80` | `Lille → 80, Lyon → 25` |

**Dans la scène**, cliquez deux fois sur **Lille +40 €**, puis sur **Lyon +25 €**.

```java
ventes
  // v-1 → Lille
  .groupBy((id, v) -> v.ville())
  .aggregate(
    () -> 0L,  // total de départ
    (ville, v, total) ->
        total + v.montant(),
    // nom du store
    Materialized.as("ca-par-ville"))
  .toStream()
  .to("ca");
```

**À retenir.** `count` compte, `reduce` combine des valeurs du même type, `aggregate` construit un résultat d’un autre type (ici un `Long` à partir de ventes). Si la clé est déjà la bonne, `groupByKey()` évite la repartition.

## Corriger une vente dans une table

id: corriger · type: compromis · court: Ajout et retrait · apprendre: Expliquer le rôle du soustracteur d’une KTable groupée
change: ~ Remplacer une vente existante | − Retirer sa contribution précédente

**Le besoin.** Une caisse peut **corriger** une vente déjà envoyée : elle republie la même clé `v-42` avec la bonne valeur. Le total ne doit compter que la dernière version.

Les ventes sont donc lues comme une **KTable** : un nouveau message `v-42` **remplace** l’ancien.

```yaml
# topic ventes, dans l’ordre
# clé   valeur
1. v-42  { ville: Lille, montant: 40 }
2. v-42  { ville: Lille, montant: 55 }
3. v-42  { ville: Lyon,  montant: 55 }
4. v-42  null
```

Additionner ne suffit plus : au message 2, il faut d’abord **retirer** les 40 € comptés au message 1. Kafka Streams fournit à l’agrégation l’ancienne valeur et la nouvelle :

| Message | Retire    | Ajoute    | Totaux publiés           |
| ------- | --------- | --------- | ------------------------ |
| 1       | —         | Lille +40 | `Lille → 40`             |
| 2       | Lille −40 | Lille +55 | `Lille → 55`             |
| 3       | Lille −55 | Lyon +55  | `Lille → 0`, `Lyon → 55` |
| 4       | Lyon −55  | —         | `Lyon → 0`               |

Le message 4 est un **tombstone** : une valeur `null`, qui veut dire « cette vente n’existe plus ».

**Dans la scène**, cliquez dans l’ordre sur **Corriger à 55 €**, **Déplacer à Lyon** puis **Supprimer la vente**, et comparez avec le tableau.

```java
ventesTable
  .groupBy((id, v) -> KeyValue.pair(
      v.ville(), v.montant()))
  .aggregate(
    () -> 0L,
    // ajout de la nouvelle valeur
    (ville, m, total) -> total + m,
    // retrait de l’ancienne
    (ville, m, total) -> total - m);
```

**À retenir.** Sur une KTable, `aggregate` prend deux fonctions : une pour ajouter, une pour retirer.

## Choisir une jointure

id: vues · type: compromis · court: Événement ou vue · apprendre: Identifier quel côté déclenche le calcul d’une jointure

On reprend la jointure de la leçon précédente : un prix, une fiche produit.

```yaml
# topic prix
clé: TV
valeur: { prixHt: 500 }

# topic produits
clé: TV
valeur: { nom: Téléviseur 55″, tva: 0.20 }
```

Puis la fiche change :

```yaml
# topic produits
clé: TV
valeur: { nom: Téléviseur 65″, tva: 0.20 }
```

**La question** : faut-il republier une fiche enrichie ?

| Jointure    | Ce qui sort après le changement de fiche |
| ----------- | ---------------------------------------- |
| Flux–table  | rien                                     |
| Table–table | `{ nom: Téléviseur 65″, prixTtc: 600 }`  |

En **flux–table**, seul un nouveau prix déclenche le calcul : la table n’est qu’un dictionnaire où l’on cherche. En **table–table**, un changement d’un côté ou de l’autre recalcule le résultat.

**Dans la scène**, en mode **Flux–table**, cliquez sur **Envoyer le prix**, puis sur **Modifier la fiche** : rien ne sort. Passez en **Table–table** et refaites la même chose.

- **Flux–table** : enrichir des événements (une commande, un prix).
- **Table–table** : tenir une vue à jour (la fiche affichée sur le site).
- **Flux–flux** : rapprocher deux événements proches dans le temps (un paiement et sa commande, à 5 minutes près).

## Perdre puis restaurer un store

id: restaurer · type: panne · court: Changelog · apprendre: Retracer la reconstruction d’un état local
change: − Copie locale | + Restauration depuis le changelog

Le state store est un fichier local (RocksDB) sur le disque de l’instance. Si l’instance meurt, ou si la tâche part sur une autre machine, ce fichier est perdu.

Kafka Streams écrit donc chaque mise à jour du store dans un topic interne, le **changelog**. Son nom est `<application.id>-<store>-changelog` :

```yaml
# topic changelog du store, nommé
# <application.id>-ca-par-ville-changelog
clé: Lille   valeur: 40
clé: Lille   valeur: 65
```

Pour reconstruire le store, la nouvelle tâche relit ce topic du début et garde la dernière valeur de chaque clé : `Lille → 65`. Le topic est compacté, il ne garde que la dernière valeur par clé, et la relecture reste courte.

**Dans la scène** :

1. Cliquez sur **Ajouter une vente de 25 €** : le store et le changelog passent de 40 à 65 €.
2. Cliquez sur **Perdre le store** : la tâche relit le changelog.
3. Pendant la relecture, ajoutez une vente : elle attend. Le traitement reprend quand le store est revenu à 65 €.

| Topic interne | Contenu                             | Sert à                                     |
| ------------- | ----------------------------------- | ------------------------------------------ |
| repartition   | les messages avec leur nouvelle clé | envoyer chaque message vers la bonne tâche |
| changelog     | les valeurs successives du store    | reconstruire le store après une perte      |

> [!TIP]
> Avec `num.standby.replicas=1`, une autre instance tient une copie à jour du store. La reprise après une panne est bien plus rapide, au prix d’un disque et d’un trafic supplémentaires.

[Architecture de Kafka Streams](https://kafka.apache.org/41/streams/architecture/)
