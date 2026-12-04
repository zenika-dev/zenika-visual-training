---
numero: 11
section: streams
titre: Agréger et restaurer l’état
chapitre: Kafka Streams
resume: Calculer le chiffre d’affaires par ville, traiter une correction et restaurer un store depuis son changelog.
duree: 35 min
niveau: Intermédiaire
scene: streams-etat
---

## Additionner des ventes par ville

id: agreger · type: solution · court: Agrégation de flux · apprendre: Suivre une agrégation incrémentale après repartition
change: + Clé ville | + State store local | + Topic CA

Le topic des ventes est initialement partitionné par identifiant de vente. Pour calculer le chiffre d’affaires par ville, choisissez la ville comme clé et regroupez les événements. La repartition réunit les ventes de Lille dans la même partition, donc dans la même tâche. Le **state store** conserve le total courant par ville.

Envoyez deux ventes de Lille de 40 € chacune, puis une vente de Lyon de 25 €. Le total de Lille passe de 40 à 80 € et le total de Lyon évolue indépendamment.

```java
KTable<String, Long> caParVille = ventes
    .groupBy((id, vente) -> vente.ville(), Grouped.with(Serdes.String(), venteSerde))
    .aggregate(
        () -> 0L,
        (ville, vente, total) -> total + vente.montantCentimes(),
        Materialized.<String, Long, KeyValueStore<Bytes, byte[]>>as("ca-par-ville")
            .withKeySerde(Serdes.String()).withValueSerde(Serdes.Long()));
caParVille.toStream().to("ca", Produced.with(Serdes.String(), Serdes.Long()));
```

`count` compte, `reduce` combine des valeurs du même type et `aggregate` laisse choisir le type de résultat. Quand la clé est déjà la bonne et que le partitionnement est compatible, `groupByKey()` évite un regroupement superflu. `cogroup` combine plusieurs flux groupés dans un agrégat.

## Corriger une vente dans une table

id: corriger · type: compromis · court: Ajout et retrait · apprendre: Expliquer le rôle du soustracteur d’une KTable groupée
change: ~ Remplacer une vente existante | − Retirer sa contribution précédente

Une `KTable` de ventes contient la dernière valeur de chaque identifiant de vente. À la différence d’un flux de nouvelles ventes, une correction de 40 à 55 € pour la vente `v-42` remplace sa contribution au total. Dans la scène, commencez par **Corriger à 55 €**, puis cliquez sur **Déplacer à Lyon** et **Supprimer la vente**.

Le regroupement d’une table rétracte l’ancienne contribution puis ajoute la nouvelle. Si la ville change, le retrait et l’ajout concernent deux clés de regroupement différentes. Avec une suppression représentée par un **tombstone** (valeur nulle), seule l’ancienne contribution est retirée.

> [!TIP]
> Exercice. Pour Lille = 40 € et Lyon = 0 €, prédisez les totaux après la correction à 55 €, le changement de ville et la suppression. Comparez au résultat affiché.

## Choisir une jointure

id: vues · type: compromis · court: Événement ou vue · apprendre: Identifier quel côté déclenche le calcul d’une jointure

Un prix arrive dans un flux tandis que le produit et le stock représentent leur valeur courante. Une jointure **flux–table** enrichit les événements du flux. Une jointure **table–table** construit une vue de l’état courant. Une mise à jour des deux côtés peut alors modifier cette vue. Deux `KStream` se joignent sur la clé et dans un intervalle temporel.

Dans la scène, modifiez la fiche produit en mode **Flux–table**, puis en mode **Table–table**. Dans le premier mode, le prix suivant déclenche une nouvelle sortie. Dans le second, la mise à jour de la fiche recalcule la vue si le prix existe déjà.

| Besoin                                                      | Modèle                              |
| ----------------------------------------------------------- | ----------------------------------- |
| Enrichir chaque nouvel événement avec un petit référentiel  | `KStream–GlobalKTable`              |
| Obtenir une fiche à jour à partir de prix, produit et stock | Chaîne de jointures `KTable–KTable` |
| Rapprocher deux événements qui arrivent séparément          | Jointure fenêtrée `KStream–KStream` |

## Perdre puis restaurer un store

id: restaurer · type: panne · court: Changelog · apprendre: Retracer la reconstruction d’un état local
change: − Copie locale | + Restauration depuis le changelog

Kafka Streams stocke l’état localement, par exemple dans RocksDB ou en mémoire. Un **changelog** journalise les mises à jour d’un store dont le logging est activé. Pour un store clé/valeur, le topic de changelog est compacté. Au redémarrage, la tâche peut rejouer ce topic pour rattraper ou reconstruire son état. Un topic de repartition redistribue les entrées, tandis que le changelog restaure l’état.

Enregistrez une vente, puis cliquez sur **Perdre le store**. Essayez d’injecter une vente pendant la restauration. Le simulateur reprend le traitement après la relecture. Le total recommence à évoluer depuis la valeur restaurée.

Une copie **standby** maintenue sur une autre instance réduit le rattrapage lors d’une bascule lorsque la répartition des instances le permet. Elle consomme de la mémoire, du disque et du débit de réplication applicative.

[Architecture de Kafka Streams](https://kafka.apache.org/41/streams/architecture/)
