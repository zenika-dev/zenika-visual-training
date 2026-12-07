---
numero: 12
section: streams
titre: Fenêtres et événements en retard
chapitre: Kafka Streams
resume: Compter des ventes par tranche de 10 minutes, accepter un retard et publier un seul total final.
duree: 30 min
niveau: Intermédiaire
scene: streams-fenetres
---

## Choisir quelle horloge utiliser

id: horloges · type: notion · court: Trois horloges · apprendre: Distinguer l’événement, l’ingestion et le traitement

On veut le chiffre d’affaires par tranche de 10 minutes. Une même vente porte trois heures différentes :

| Horloge                        | Heure   | Tranche          |
| ------------------------------ | ------- | ---------------- |
| Événement : le client paie     | 10 h 04 | `[10:00, 10:10[` |
| Ingestion : arrivée dans Kafka | 10 h 12 | `[10:10, 10:20[` |
| Traitement : lecture par l’app | 10 h 18 | `[10:10, 10:20[` |

**Dans la scène**, basculez entre **Événement**, **Ingestion** et **Traitement**. La vente change de tranche.

Pour un chiffre d’affaires, c’est l’heure du paiement qui compte : le temps de l’**événement**. Par défaut, Kafka Streams prend le timestamp du message Kafka. Si l’heure de paiement est dans la valeur, lisez-la avec un `TimestampExtractor` :

```java
public long extract(ConsumerRecord<Object, Object> record,
                    long partitionTime) {
    Vente vente = (Vente) record.value();
    // heure du paiement
    return vente.payeeA().toEpochMilli();
}
```

## Comparer les découpages

id: decoupages · type: avous · court: Tumbling, hopping et session · apprendre: Prédire les fenêtres auxquelles appartient une vente

Trois ventes arrivent aux minutes **2**, **8** et **17**. Voici comment chaque type de fenêtre les regroupe :

| Fenêtre  | Règle                                  | Regroupement obtenu                                |
| -------- | -------------------------------------- | -------------------------------------------------- |
| Tumbling | tranches de 10 min, sans chevauchement | `[0, 10[` : 2, 8 · `[10, 20[` : 17                 |
| Hopping  | 10 min, une nouvelle toutes les 5 min  | `[0, 10[` : 2, 8 · `[5, 15[` : 8 · `[10, 20[` : 17 |
| Session  | se ferme après 5 min sans vente        | `{2}` · `{8}` · `{17}`                             |

**Dans la scène**, basculez entre les trois modes et vérifiez le tableau.

- **Tumbling** : un total par quart d’heure, par heure, par jour.
- **Hopping** : une moyenne glissante (les 10 dernières minutes, recalculées toutes les 5 minutes).
- **Session** : une visite sur un site, qui dure tant que l’utilisateur clique.

```java
Duration dix = Duration.ofMinutes(10);
Duration cinq = Duration.ofMinutes(5);

// tumbling
TimeWindows.ofSizeWithNoGrace(dix);
// hopping
TimeWindows.ofSizeWithNoGrace(dix).advanceBy(cinq);
// session
SessionWindows.ofInactivityGapWithNoGrace(cinq);
```

## Accepter ou refuser un retard

id: grace · type: avous · court: Période de grâce · apprendre: Tester l’acceptation d’une vente tardive selon le stream time
change: + Fenêtre [0, 10[ | + Grâce de 3 min

Une vente payée à la minute 8 peut arriver dans Kafka à la minute 12, à cause du réseau ou d’une caisse hors ligne. La fenêtre `[0, 10[` doit-elle encore l’accepter ?

La **période de grâce** répond : ici 3 minutes. La fenêtre `[0, 10[` reste ouverte jusqu’à la minute **13**.

| Temps de flux | Vente reçue       | Résultat                 |
| ------------- | ----------------- | ------------------------ |
| 12            | payée à 08 · 25 € | acceptée : 40 € → 65 €   |
| 14            | payée à 08 · 25 € | refusée : fenêtre fermée |

**Dans la scène**, cliquez sur **Avancer à 12**, puis **Envoyer une vente à 08** : le total passe à 65 €. Cliquez sur **Avancer à 14** et renvoyez la vente : elle est écartée.

Le **temps de flux** (_stream time_) n’est pas l’horloge murale : c’est le plus grand timestamp d’événement déjà reçu. Il n’avance que si des messages arrivent.

```java
TimeWindows.ofSizeAndGrace(
    Duration.ofMinutes(10),   // taille
    Duration.ofMinutes(3));   // grâce
```

## Publier le résultat final

id: suppression · type: compromis · court: Suppress · apprendre: Comparer des mises à jour intermédiaires à un résultat final
change: + Tampon jusqu’à la fermeture

Par défaut, chaque vente publie le nouveau total de sa fenêtre : `40 €`, puis `65 €`… Un service de facturation, lui, ne veut qu’**un seul** message par fenêtre : le total définitif.

`suppress` garde le total en mémoire et ne le publie qu’à la fermeture de la fenêtre (fin de la fenêtre + grâce).

**Dans la scène**, envoyez une vente à 08 : le total est retenu, rien n’est publié. Cliquez sur **Avancer à 14** : la fenêtre se ferme et le total final est publié une seule fois.

```java
ca.suppress(Suppressed.untilWindowCloses(
    Suppressed.BufferConfig.unbounded()));
```

> [!WARNING]
> La fermeture dépend du temps de flux. Si plus aucune vente n’arrive, le temps n’avance plus et le total final n’est jamais publié.

[Opérations fenêtrées dans le DSL](https://kafka.apache.org/41/streams/developer-guide/dsl-api/#windowing)
