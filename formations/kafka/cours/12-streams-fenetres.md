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

**Le besoin.** Le chiffre d’affaires de Lille par tranche de 10 minutes. En sortie, un total par ville **et** par tranche :

```yaml
# topic ca-10min
clé: { ville: Lille, fenêtre: [10:00, 10:10[ }
valeur: 40
```

Pour ranger une vente dans une tranche, il faut une heure. Or un message en porte plusieurs :

```yaml
# topic ventes
clé: v-42
valeur:
  ville: Lille
  montant: 40
  payeeA: 10:04 # le client paie
timestamp: 10:12 # arrivée dans Kafka
# lue par l’application à 10:18
```

| Horloge    | Heure   | Tranche          |
| ---------- | ------- | ---------------- |
| Événement  | 10 h 04 | `[10:00, 10:10[` |
| Ingestion  | 10 h 12 | `[10:10, 10:20[` |
| Traitement | 10 h 18 | `[10:10, 10:20[` |

**Dans la scène**, basculez entre **Événement**, **Ingestion** et **Traitement** : la vente change de tranche.

Pour un chiffre d’affaires, c’est l’heure du paiement qui compte : le temps de l’**événement**. Par défaut, Kafka Streams prend le `timestamp` du message. Pour lire `payeeA` dans la valeur, écrivez un `TimestampExtractor` :

```java
public long extract(
    ConsumerRecord<Object, Object> r,
    long partitionTime) {
  Vente v = (Vente) r.value();
  return v.payeeA().toEpochMilli();
}
```

## Comparer les découpages

id: decoupages · type: avous · court: Tumbling, hopping et session · apprendre: Prédire les fenêtres auxquelles appartient une vente

Trois ventes de Lille, payées aux minutes **2**, **8** et **17** :

```yaml
# topic ventes
# clé  valeur
v-1    { montant: 40, minute: 2 }
v-2    { montant: 25, minute: 8 }
v-3    { montant: 10, minute: 17 }
```

Chaque type de fenêtre les regroupe différemment :

| Fenêtre  | Règle                             | Ventes regroupées                                  |
| -------- | --------------------------------- | -------------------------------------------------- |
| Tumbling | 10 min, sans chevauchement        | `[0, 10[` : 2, 8 · `[10, 20[` : 17                 |
| Hopping  | 10 min, une nouvelle toutes les 5 | `[0, 10[` : 2, 8 · `[5, 15[` : 8 · `[10, 20[` : 17 |
| Session  | se ferme après 5 min sans vente   | `{2}` · `{8}` · `{17}`                             |

Avec la fenêtre tumbling, la sortie devient :

```yaml
# topic ca-10min
clé: { ville: Lille, fenêtre: [0, 10[ }
valeur: 65
clé: { ville: Lille, fenêtre: [10, 20[ }
valeur: 10
```

En hopping, la vente de la minute 8 compte dans **deux** fenêtres : `[0, 10[` et `[5, 15[`.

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
TimeWindows.ofSizeWithNoGrace(dix)
    .advanceBy(cinq);
// session
SessionWindows
    .ofInactivityGapWithNoGrace(cinq);
```

## Accepter ou refuser un retard

id: grace · type: avous · court: Période de grâce · apprendre: Tester l’acceptation d’une vente tardive selon le stream time
change: + Fenêtre [0, 10[ | + Grâce de 3 min

Une vente payée à la minute 8 peut arriver dans Kafka bien plus tard, à cause du réseau ou d’une caisse hors ligne :

```yaml
clé: v-7
valeur: { montant: 25, minute: 8 }
# reçue quand d’autres ventes de la minute 12
# ou 14 sont déjà passées
```

La fenêtre `[0, 10[` doit-elle encore l’accepter ? La **période de grâce** répond : avec 3 minutes, la fenêtre reste ouverte jusqu’à la minute **13**.

« Minute 13 » ne se lit pas sur l’horloge murale, mais sur le **temps de flux** (_stream time_) : le plus grand timestamp d’événement déjà reçu.

| Temps de flux | Vente `v-7` (minute 8) | Total de `[0, 10[`        |
| ------------- | ---------------------- | ------------------------- |
| 12            | acceptée               | 40 → 65                   |
| 14            | refusée                | reste 40 : fenêtre fermée |

**Dans la scène**, cliquez sur **Avancer à 12**, puis **Envoyer une vente à 08** : le total passe à 65 €. Cliquez sur **Avancer à 14** et renvoyez la vente : elle est écartée.

```java
TimeWindows.ofSizeAndGrace(
    Duration.ofMinutes(10),  // taille
    Duration.ofMinutes(3));  // grâce
```

## Publier le résultat final

id: suppression · type: compromis · court: Suppress · apprendre: Comparer des mises à jour intermédiaires à un résultat final
change: + Tampon jusqu’à la fermeture

Par défaut, chaque vente republie le total de sa fenêtre :

```yaml
# topic ca-10min, sans suppress
clé: { ville: Lille, fenêtre: [0, 10[ }
valeur: 40
clé: { ville: Lille, fenêtre: [0, 10[ }
valeur: 65
```

Un tableau de bord s’en accommode : il affiche la dernière valeur. Un service de facturation, lui, ne veut **qu’un seul** message par fenêtre, le total définitif :

```yaml
# topic ca-10min, avec suppress
clé: { ville: Lille, fenêtre: [0, 10[ }
valeur: 65   # publié à la fermeture
```

`suppress` garde le total en mémoire et ne le publie qu’à la fermeture de la fenêtre : fin de la fenêtre + grâce, soit la minute 13 ici.

**Dans la scène**, envoyez une vente à 08 : le total est retenu, rien n’est publié. Cliquez sur **Avancer à 14** : la fenêtre se ferme et le total final est publié une seule fois.

```java
ca.suppress(
  Suppressed.untilWindowCloses(
    BufferConfig.unbounded()));
```

> [!WARNING]
> La fermeture dépend du temps de flux. Si plus aucune vente n’arrive, le temps n’avance plus et le total final n’est jamais publié.

[Opérations fenêtrées dans le DSL](https://kafka.apache.org/41/streams/developer-guide/dsl-api/#windowing)
