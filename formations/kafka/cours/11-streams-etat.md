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

On veut le chiffre d’affaires de chaque ville, mis à jour à chaque vente.

| Vente reçue          | Total publié dans `ca` |
| -------------------- | ---------------------- |
| `v-1 · Lille · 40 €` | `Lille → 40 €`         |
| `v-2 · Lille · 40 €` | `Lille → 80 €`         |
| `v-3 · Lyon · 25 €`  | `Lyon → 25 €`          |

**Dans la scène**, cliquez deux fois sur **Lille +40 €**, puis sur **Lyon +25 €**. Le total de Lille passe à 80 €, celui de Lyon à 25 €.

Deux choses se passent :

1. `groupBy` change la clé : `v-1` devient `Lille`. Toutes les ventes de Lille arrivent ainsi dans la même tâche (repartition, vue à la leçon précédente).
2. Le **state store** garde le total courant de chaque ville. Une nouvelle vente lit l’ancien total, ajoute son montant et écrit le nouveau.

```java
ventes
    .groupBy((id, v) -> v.ville())      // v-1 → Lille
    .aggregate(
        () -> 0L,                         // total de départ
        (ville, v, total) -> total + v.montant(),
        Materialized.as("ca-par-ville"))  // nom du store
    .toStream()
    .to("ca");
```

**À retenir.** `count` compte, `reduce` additionne des valeurs du même type, `aggregate` construit un résultat d’un autre type. Si la clé est déjà la bonne, `groupByKey()` évite la repartition.

## Corriger une vente dans une table

id: corriger · type: compromis · court: Ajout et retrait · apprendre: Expliquer le rôle du soustracteur d’une KTable groupée
change: ~ Remplacer une vente existante | − Retirer sa contribution précédente

Cette fois, les ventes sont lues comme une **KTable** : un nouveau message pour `v-42` **remplace** l’ancien au lieu de s’ajouter. Il faut donc retirer l’ancien montant avant d’ajouter le nouveau.

| `v-42` devient | Calcul              | Lille | Lyon |
| -------------- | ------------------- | ----- | ---- |
| Lille · 40 €   | +40 Lille           | 40    | 0    |
| Lille · 55 €   | −40 Lille +55 Lille | 55    | 0    |
| Lyon · 55 €    | −55 Lille +55 Lyon  | 0     | 55   |
| `null`         | −55 Lyon            | 0     | 0    |

**Dans la scène**, cliquez dans l’ordre sur **Corriger à 55 €**, **Déplacer à Lyon** puis **Supprimer la vente**. Comparez avec le tableau.

La dernière ligne est un **tombstone** : un message avec une valeur `null`, qui signifie « cette vente n’existe plus ».

```java
ventesTable
    .groupBy((id, v) -> KeyValue.pair(v.ville(), v.montant()))
    .aggregate(
        () -> 0L,
        (ville, montant, total) -> total + montant,  // ajout
        (ville, montant, total) -> total - montant); // retrait
```

**À retenir.** Sur une KTable, `aggregate` demande deux fonctions : une pour ajouter, une pour retirer.

## Choisir une jointure

id: vues · type: compromis · court: Événement ou vue · apprendre: Identifier quel côté déclenche le calcul d’une jointure

La question : quand la fiche produit change, faut-il republier le prix TTC ?

| Mode        | Un prix arrive   | La fiche change          |
| ----------- | ---------------- | ------------------------ |
| Flux–table  | publie une fiche | rien n’est publié        |
| Table–table | publie une fiche | republie la fiche à jour |

**Dans la scène**, en mode **Flux–table**, cliquez sur **Envoyer le prix**, puis sur **Modifier la fiche** : rien ne sort. Passez en **Table–table** et refaites la même chose : le changement de fiche republie `Téléviseur 65″ · 600 € TTC`.

- **Flux–table** : pour enrichir des événements (une commande, un prix).
- **Table–table** : pour tenir une vue à jour (la fiche produit affichée sur le site).
- **Flux–flux** : pour rapprocher deux événements proches dans le temps (un paiement et sa commande, à 5 minutes près).

## Perdre puis restaurer un store

id: restaurer · type: panne · court: Changelog · apprendre: Retracer la reconstruction d’un état local
change: − Copie locale | + Restauration depuis le changelog

Le state store vit sur le disque de l’instance (RocksDB). Si l’instance meurt, ou si la tâche part sur une autre machine, la copie locale est perdue.

Kafka Streams écrit chaque mise à jour du store dans un topic Kafka, le **changelog**. Pour reconstruire le store, il suffit de relire ce topic.

**Dans la scène** :

1. Cliquez sur **Ajouter une vente de 25 €** : le store et le changelog passent à 65 €.
2. Cliquez sur **Perdre le store** : la tâche relit le changelog.
3. Pendant la relecture, ajoutez une vente : elle attend. Le traitement reprend quand le store est revenu à 65 €.

| Topic interne | Sert à                                     |
| ------------- | ------------------------------------------ |
| repartition   | envoyer chaque message vers la bonne tâche |
| changelog     | reconstruire le store après une perte      |

> [!TIP]
> Avec `num.standby.replicas=1`, une autre instance tient une copie à jour du store. La reprise après une panne est bien plus rapide, au prix d’un disque et d’un trafic supplémentaires.

[Architecture de Kafka Streams](https://kafka.apache.org/41/streams/architecture/)
