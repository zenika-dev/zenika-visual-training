---
numero: 13
section: streams
titre: Processeurs personnalisés et routage
chapitre: Kafka Streams
resume: Lire les headers, choisir une horloge, isoler les rejets, router selon un référentiel et filtrer les doublons.
duree: 40 min
niveau: Avancé
scene: streams-processeurs
---

## Accéder aux headers du record

id: headers · type: notion · court: Processor API · apprendre: Choisir entre le DSL, process et processValues

Le DSL couvre les opérations courantes. La **Processor API** donne accès au record et au contexte du processeur, y compris les headers, l’horodatage et les stores reliés au nœud. Un `Processor` raccordé par `process()` peut produire une autre clé. Un `FixedKeyProcessor` raccordé par `processValues()` conserve la clé.

Envoyez une commande avec ou sans header `origine`. Le processeur lit ce header et enrichit la valeur. La clé de commande reste identique.

```java
@Override
public void process(FixedKeyRecord<String, Commande> record) {
    Header header = record.headers().lastHeader("origine");
    String origine = header == null || header.value() == null
        ? "inconnue"
        : new String(header.value(), StandardCharsets.UTF_8);
    context.forward(record.withValue(record.value().avecOrigine(origine)));
}
```

Le processeur récupère son contexte dans `init()`. Pour lire un store, déclarez-le, fournissez ses Serdes, connectez-le au nœud et ouvrez-le avec `context.getStateStore(nom)`. Avec un traitement personnalisé qui exige le regroupement par une clé modifiée, placez une `repartition()` explicite avant le store.

Un processeur peut être relié à plusieurs stores nommés. Gardez une raison précise pour chacun, par exemple un total courant et un index de dédoublonnage. Leur état est géré par tâche.

## Programmer une ponctuation

id: ponctuer · type: avous · court: Les deux ponctuations · apprendre: Observer l’effet d’une source inactive sur STREAM_TIME

`context.schedule(intervalle, type, callback)` inscrit une **ponctuation**, une action périodique du processeur. Avec `STREAM_TIME`, la tâche doit recevoir des enregistrements qui font avancer le temps de flux. Avec `WALL_CLOCK_TIME`, la tâche vérifie l’horloge système dans sa boucle de traitement. Ce dernier mode fonctionne aussi quand la source est inactive, avec une précision qui dépend de la disponibilité du thread.

Dans la scène, avancez l’horloge système de cinq minutes sans envoyer de message. Comparez les deux compteurs. Faites ensuite avancer le timestamp des événements. Les deux horloges sont manipulées séparément dans cette simulation.

## Isoler les rejets de conversion

id: dlq · type: cas · court: Conversion et DLQ · apprendre: Router une erreur de conversion vers un topic de rejets

Lisez les ventes XML comme des chaînes, puis validez et convertissez chaque valeur vers le modèle Avro. À cette étape, la désérialisation Kafka a déjà réussi. Un résultat de conversion valide part vers `ventes-avro`. Un échec de conversion pris en charge part vers une **DLQ** (_dead-letter queue_), ici un topic Kafka réservé aux rejets.

Envoyez un XML valide, puis un XML invalide. Les deux traversent le même processeur. Seul l’enregistrement rejeté prend la branche DLQ.

Avec `split().branch(...)`, gardez un résultat explicite pour les deux issues. Incluez dans le rejet les éléments nécessaires à l’analyse et au retraitement, comme le topic d’origine et la cause, en évitant les données sensibles. Avec `processing.guarantee=exactly_once_v2`, les écritures Kafka de l’application et ses offsets peuvent faire partie de la même transaction. Cela ne couvre pas un effet externe à Kafka.

## Router selon un référentiel

id: routage · type: cas · court: Topic dynamique · apprendre: Utiliser une GlobalKTable pour choisir un topic de sortie

Une petite table de configuration associe chaque pays à un topic de vente. Chaque instance en possède une copie complète. La jointure avec la **GlobalKTable** recherche le pays porté par l’événement. Le `TopicNameExtractor` choisit ensuite le nom du topic à l’émission.

Envoyez une vente de France et une vente de Belgique. Activez **France vers ventes-fr-prioritaires**, puis renvoyez une vente française. La mise à jour de la configuration agit sur la vente suivante. Les sorties historiques restent dans leurs topics.

> [!TIP]
> Prévoyez le comportement pour un pays inconnu et provisionnez les topics que l’extracteur peut choisir.

## Dédupliquer avec un store

id: dedup · type: avous · court: Dédoublonnage par clé · apprendre: Distinguer une répétition d’une correction

Pour chaque identifiant de vente, le processeur mémorise l’empreinte de la dernière valeur publiée. Une valeur identique est ignorée. Une valeur différente met à jour le store et passe en sortie.

Envoyez deux fois **v-42 à 40 €**, puis envoyez **v-42 à 55 €**. Le second message de 40 € est filtré. La correction à 55 € ressort. Si 40 € est renvoyé après la correction, il ressort aussi. L’algorithme de l’atelier ne garde que la dernière empreinte.

> [!NOTE]
> Exercice. Pour dédupliquer pendant une durée définie, choisissez l’identifiant d’événement, la durée de conservation et la stratégie d’expiration. Vérifiez que la mémoire nécessaire reste compatible avec la cardinalité des clés.

[Processor API](https://kafka.apache.org/41/streams/developer-guide/processor-api/)
