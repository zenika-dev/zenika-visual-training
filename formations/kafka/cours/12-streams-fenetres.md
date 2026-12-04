---
numero: 12
section: streams
titre: Fenêtres et événements en retard
chapitre: Kafka Streams
resume: Choisir l’horodatage, comparer les fenêtres et vérifier la fermeture d’un agrégat après la période de grâce.
duree: 30 min
niveau: Intermédiaire
scene: streams-fenetres
---

## Choisir quelle horloge utiliser

id: horloges · type: notion · court: Trois horloges · apprendre: Distinguer l’événement, l’ingestion et le traitement

Une vente se produit à 10 h 04. Elle arrive dans Kafka à 10 h 12 et l’application la traite à 10 h 18. Le **temps de l’événement** décrit la vente, le **temps d’ingestion** décrit son entrée dans Kafka et le **temps de traitement** décrit quand l’application travaille dessus.

Basculez entre les horloges et classez cette vente dans une fenêtre de dix minutes. Le choix de l’horodatage peut changer le résultat par période.

Par défaut, l’extracteur s’appuie sur le timestamp du record. Celui-ci peut être le temps fourni par le producteur (`CreateTime`) ou le temps d’ajout par le broker (`LogAppendTime`), selon la configuration. Un `TimestampExtractor` permet d’utiliser une date métier portée par la valeur. Définissez le traitement des dates malformées avant de déployer.

## Comparer les découpages

id: decoupages · type: avous · court: Tumbling, hopping et session · apprendre: Prédire les fenêtres auxquelles appartient une vente

La scène montre trois ventes aux minutes 2, 8 et 17. Basculez entre les modes pour observer les regroupements.

- **Tumbling**. Des intervalles fixes de dix minutes se succèdent. La minute 8 appartient à `[0, 10[`.
- **Hopping**. Des fenêtres de dix minutes démarrent toutes les cinq minutes. La minute 8 appartient à `[0, 10[` et `[5, 15[`.
- **Session**. Un écart supérieur à cinq minutes ouvre une nouvelle session pour cette clé. Les trois ventes forment trois sessions avec ce seuil. Un événement tardif entre deux sessions peut les rapprocher et les fusionner tant que la grâce le permet.

```java
Duration dixMinutes = Duration.ofMinutes(10);
TimeWindows fixes = TimeWindows.ofSizeAndGrace(dixMinutes, Duration.ofMinutes(3));
TimeWindows chevauchantes = fixes.advanceBy(Duration.ofMinutes(5));
SessionWindows sessions =
    SessionWindows.ofInactivityGapAndGrace(Duration.ofMinutes(5), Duration.ofMinutes(3));
```

Les fenêtres fixes sont alignées sur l’époque Unix. Un jour de 24 h et un jour civil dans un fuseau soumis au changement d’heure répondent à des besoins différents. Pour un bilan civil, calculez explicitement la date métier avec le fuseau voulu.

## Accepter ou refuser un retard

id: grace · type: avous · court: Période de grâce · apprendre: Tester l’acceptation d’une vente tardive selon le stream time
change: + Fenêtre [0, 10[ | + Grâce de 3 min

Dans la scène, la fenêtre `[0, 10[` contient une première vente de 40 €. L’heure de fermeture retenue est la minute 13 en **stream time**, le temps de flux. Dans cet exemple à une tâche et une partition, il avance avec le plus grand timestamp observé.

Cliquez sur **Avancer à 12**, puis **Envoyer une vente à 08**. La fenêtre accepte encore la vente et son total augmente de 25 €. Avancez ensuite à 14 et renvoyez une vente à 08. Cette fois, la fenêtre est close et la vente est écartée pour cette agrégation.

La clé d’un agrégat fenêtré est un `Windowed<K>` et identifie à la fois la clé métier et sa fenêtre. Pour écrire cette clé dans un topic, utilisez le Serde fenêtré adapté. La grâce règle le retard accepté. La rétention du store règle combien de temps l’état reste disponible.

## Publier le résultat final

id: suppression · type: compromis · court: Suppress · apprendre: Comparer des mises à jour intermédiaires à un résultat final
change: + Tampon jusqu’à la fermeture

Par défaut, la table d’agrégats peut émettre des mises à jour pendant que le total évolue, avec regroupement éventuel par le cache. `Suppressed.untilWindowCloses(...)` attend la fermeture d’une fenêtre avant de publier son résultat final.

La scène applique la suppression à la fenêtre `[0, 10[` et affiche son total retenu dans le tampon. Ajoutez une vente tardive à la minute 08, puis avancez à 14 pour publier le total final une seule fois. La fermeture est déclenchée par le temps de flux. Une source inactive peut donc laisser la publication en attente.

```java
KTable<Windowed<String>, Long> finals =
    ca.suppress(Suppressed.untilWindowCloses(
        Suppressed.BufferConfig.maxBytes(16_000_000L).shutDownWhenFull()));
```

Le tampon doit pouvoir contenir les fenêtres ouvertes. Mesurez son volume et choisissez un comportement explicite en cas de saturation. Une limite stricte peut arrêter le traitement pour préserver la garantie d’émission finale.

[Opérations fenêtrées dans le DSL](https://kafka.apache.org/41/streams/developer-guide/dsl-api/#windowing)
