---
numero: 13
section: streams
titre: Processeurs personnalisés et routage
chapitre: Kafka Streams
resume: Lire un header, déclencher une action périodique, isoler les messages invalides, router par pays et filtrer les doublons.
duree: 40 min
niveau: Avancé
scene: streams-processeurs
---

## Accéder aux headers du record

id: headers · type: notion · court: Processor API · apprendre: Choisir entre le DSL, process et processValues

**Le besoin.** Le site web ajoute un header `origine` aux commandes qu’il publie. On veut recopier cette origine **dans la valeur**, pour que les services suivants la voient.

Un message Kafka a, en plus de sa clé et de sa valeur, des **headers** et un **timestamp** :

```yaml
# topic commandes
clé: commande-42
valeur: { client: c-7, total: 120 }
headers: { origine: web }
timestamp: 10:04
```

Ce qu’on veut en sortie :

```yaml
# topic commandes-enrichies
clé: commande-42
valeur: { client: c-7, total: 120, origine: web }
```

Et sans header : `origine: inconnue`.

Les opérations du DSL (`filter`, `mapValues`…) ne reçoivent que la clé et la valeur : pas les headers. La **Processor API** donne accès au message entier.

**Dans la scène**, cliquez sur **Avec header** puis **Sans header**. La clé `commande-42` ne change pas.

```java
class AjouteOrigine implements
    FixedKeyProcessor<String, Cmd, Cmd> {

  FixedKeyProcessorContext<String, Cmd> ctx;

  public void init(
    FixedKeyProcessorContext<String, Cmd> c
  ) {
    ctx = c;
  }

  public void process(
      FixedKeyRecord<String, Cmd> r) {
    Header h = r.headers()
        .lastHeader("origine");
    String origine = h == null
        ? "inconnue"
        : new String(h.value(), UTF_8);
    ctx.forward(r.withValue(
        r.value().avecOrigine(origine)));
  }
}

commandes
  .processValues(AjouteOrigine::new)
  .to("commandes-enrichies");
```

**À retenir.** `processValues()` ne peut pas changer la clé, donc pas de repartition. `process()` peut la changer, et déclenche une repartition si une jointure ou un regroupement suit.

## Programmer une ponctuation

id: ponctuer · type: avous · court: Les deux ponctuations · apprendre: Observer l’effet d’une source inactive sur STREAM_TIME

**Le besoin.** Publier toutes les 5 minutes un bilan du nombre de commandes reçues :

```yaml
# topic bilans
clé: bilan
valeur: { de: 10:00, à: 10:05, commandes: 12 }
```

Ce message n’est provoqué par aucune commande en particulier : il dépend du temps. C’est une **ponctuation**, une action lancée à intervalle régulier par le processeur.

Deux horloges peuvent la déclencher :

| Type              | Avance quand…                    | Si plus aucune commande n’arrive |
| ----------------- | -------------------------------- | -------------------------------- |
| `WALL_CLOCK_TIME` | l’heure de la machine avance     | le bilan est publié quand même   |
| `STREAM_TIME`     | une commande plus récente arrive | aucun bilan n’est publié         |

**Dans la scène**, cliquez sur **Avancer le système de 5 min** : seule la ponctuation système se déclenche. Cliquez sur **Avancer le timestamp de 5 min** : c’est au tour de la ponctuation de flux.

```java
// dans init()
ctx.schedule(
    Duration.ofMinutes(5),
    PunctuationType.WALL_CLOCK_TIME,
    maintenant -> publierBilan());
```

## Isoler les rejets de conversion

id: dlq · type: cas · court: Conversion et DLQ · apprendre: Router une erreur de conversion vers un topic de rejets

**Le besoin.** D’anciennes caisses envoient leurs ventes en XML. L’application les convertit vers le format commun, en Avro.

```yaml
# topic ventes-xml
clé: v-42
valeur: <vente ville="Lille" montant="40"/>
```

```yaml
# topic ventes-avro
clé: v-42
valeur: { ville: Lille, montant: 40 }
```

Certains XML sont mal formés. Une exception arrêterait toute l’application : on envoie plutôt ces messages dans un topic à part, la **DLQ** (_dead-letter queue_), avec de quoi les comprendre :

```yaml
# topic ventes-dlq
clé: v-43
valeur:
  original: <vente ville="Lyon" montant=
  erreur: XML mal formé, ligne 1
```

**Dans la scène**, cliquez sur **XML valide** puis **XML invalide**.

```java
ventesXml
  // ok ou erreur, sans exception
  .mapValues(Conversion::tenter)
  .split()
  .branch((cle, r) -> r.estValide(),
    Branched.withConsumer(ok -> ok
      .mapValues(Resultat::vente)
      .to("ventes-avro")))
  .defaultBranch(
    Branched.withConsumer(ko -> ko
      .mapValues(Resultat::erreur)
      .to("ventes-dlq")));
```

> [!TIP]
> Gardez le message d’origine et la cause de l’erreur dans la DLQ : c’est ce qu’il faudra pour corriger puis rejouer.

## Router selon un référentiel

id: routage · type: cas · court: Topic dynamique · apprendre: Utiliser une GlobalKTable pour choisir un topic de sortie

**Le besoin.** Chaque pays a son topic de ventes. La correspondance est dans un petit topic de configuration, modifiable sans redéployer :

```yaml
# topic routage (lu comme GlobalKTable)
clé: FR   valeur: ventes-fr
clé: BE   valeur: ventes-be
```

Une vente arrive :

```yaml
# topic ventes
clé: v-42
valeur: { pays: FR, montant: 40 }
```

L’application cherche `FR` dans la configuration et écrit la vente dans `ventes-fr`. Si on publie ensuite `FR → ventes-fr-prioritaires`, les ventes FR suivantes partent dans ce nouveau topic. Les ventes déjà publiées ne bougent pas.

**Dans la scène**, cliquez sur **Vente FR** et **Vente BE**. Activez **France vers ventes-fr-prioritaires**, puis renvoyez une vente FR.

La clé de la vente (`v-42`) n’est pas celle de la configuration (`FR`). Avec une **GlobalKTable**, ce n’est pas grave : chaque instance en a une copie complète, et on indique quel champ utiliser pour la recherche. Pas de repartition.

```java
ventes
  // la vente v-42 cherche la ligne FR
  .join(config,
      (cle, v) -> v.pays(),
      Routage::new)
  // topic choisi message par message
  .to((cle, r, ctx) -> r.topic());
```

> [!WARNING]
> Si le pays est absent de la configuration, `join` laisse tomber la vente. Prévoyez un topic par défaut (`leftJoin`) et créez à l’avance tous les topics possibles.

## Dédupliquer avec un store

id: dedup · type: avous · court: Dédoublonnage par clé · apprendre: Distinguer une répétition d’une correction

**Le besoin.** Une caisse renvoie parfois la même vente deux fois. On veut ignorer les doublons, mais laisser passer les corrections.

```yaml
# topic ventes, dans l’ordre
# clé   valeur
1. v-42  { montant: 40 }
2. v-42  { montant: 40 } # doublon
3. v-42  { montant: 55 } # correction
```

Le processeur garde dans un store la dernière valeur vue pour chaque clé :

| Message | Store avant | Résultat           |
| ------- | ----------- | ------------------ |
| 1       | rien        | publié             |
| 2       | `v-42 → 40` | ignoré (identique) |
| 3       | `v-42 → 40` | publié (différent) |

**Dans la scène**, cliquez deux fois sur **v-42 à 40 €**, puis sur **v-42 à 55 €**.

```java
public void process(
    FixedKeyRecord<String, Vente> r) {
  Vente avant = store.get(r.key());
  if (r.value().equals(avant)) {
    return;  // doublon : rien ne sort
  }
  store.put(r.key(), r.value());
  ctx.forward(r);
}
```

> [!NOTE]
> Exercice. Ce store garde une ligne par vente, pour toujours. Comment le limiter aux ventes des dernières 24 h ?

[Processor API](https://kafka.apache.org/41/streams/developer-guide/processor-api/)
