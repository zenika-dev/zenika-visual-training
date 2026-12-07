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

Le site web ajoute un header `origine=web` aux commandes. On veut recopier cette origine dans la commande. Les opérations du DSL (`filter`, `mapValues`…) ne voient que la clé et la valeur : pas les headers.

La **Processor API** donne accès à tout le message : clé, valeur, headers, timestamp.

| Commande reçue                       | Commande publiée                     |
| ------------------------------------ | ------------------------------------ |
| `commande-42` · header `origine=web` | `commande-42` · `origine : web`      |
| `commande-42` · sans header          | `commande-42` · `origine : inconnue` |

**Dans la scène**, cliquez sur **Avec header** puis **Sans header**. La clé `commande-42` ne change pas.

```java
class AjouteOrigine
    implements FixedKeyProcessor<String, Cmd, Cmd> {

  private FixedKeyProcessorContext<String, Cmd> ctx;

  public void init(FixedKeyProcessorContext<String, Cmd> ctx) {
    this.ctx = ctx;
  }

  public void process(FixedKeyRecord<String, Cmd> record) {
    Header h = record.headers().lastHeader("origine");
    String origine = h == null
        ? "inconnue"
        : new String(h.value(), UTF_8);
    Cmd cmd = record.value().avecOrigine(origine);
    ctx.forward(record.withValue(cmd));
  }
}

commandes.processValues(AjouteOrigine::new)
         .to("commandes-enrichies");
```

**À retenir.** `processValues()` garde la clé, donc pas de repartition. `process()` peut changer la clé.

## Programmer une ponctuation

id: ponctuer · type: avous · court: Les deux ponctuations · apprendre: Observer l’effet d’une source inactive sur STREAM_TIME

Une **ponctuation** est une action lancée à intervalle régulier par le processeur : publier un bilan toutes les 5 minutes, purger un store…

Deux horloges peuvent la déclencher :

| Type              | Avance quand…                 | Si aucun message n’arrive |
| ----------------- | ----------------------------- | ------------------------- |
| `WALL_CLOCK_TIME` | l’heure de la machine avance  | se déclenche quand même   |
| `STREAM_TIME`     | un message plus récent arrive | ne se déclenche jamais    |

**Dans la scène**, cliquez sur **Avancer le système de 5 min** : seule la ponctuation système se déclenche. Cliquez sur **Avancer le timestamp de 5 min** : c’est au tour de la ponctuation de flux.

```java
context.schedule(
    Duration.ofMinutes(5),
    PunctuationType.WALL_CLOCK_TIME,
    maintenant -> publierBilan());
```

## Isoler les rejets de conversion

id: dlq · type: cas · court: Conversion et DLQ · apprendre: Router une erreur de conversion vers un topic de rejets

Des caisses anciennes envoient leurs ventes en XML. L’application les convertit en Avro. Certains XML sont mal formés : une exception arrêterait toute l’application.

On envoie donc les messages invalides dans un topic à part, la **DLQ** (_dead-letter queue_), pour les analyser plus tard.

| Message reçu | Sortie        |
| ------------ | ------------- |
| XML valide   | `ventes-avro` |
| XML invalide | `ventes-dlq`  |

**Dans la scène**, cliquez sur **XML valide** puis **XML invalide**.

```java
ventesXml
    .mapValues(Conversion::tenter)  // ok ou erreur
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
> Dans le message de rejet, gardez le XML d’origine et la cause de l’erreur : c’est ce qu’il faudra pour corriger et rejouer.

## Router selon un référentiel

id: routage · type: cas · court: Topic dynamique · apprendre: Utiliser une GlobalKTable pour choisir un topic de sortie

Chaque pays a son topic de ventes. La correspondance est dans une petite table de configuration, que l’on peut modifier sans redéployer.

| Configuration                 | Vente FR →               | Vente BE →  |
| ----------------------------- | ------------------------ | ----------- |
| `FR → ventes-fr`              | `ventes-fr`              | `ventes-be` |
| `FR → ventes-fr-prioritaires` | `ventes-fr-prioritaires` | `ventes-be` |

**Dans la scène**, cliquez sur **Vente FR** et **Vente BE**. Activez **France vers ventes-fr-prioritaires**, puis renvoyez une vente FR : elle part dans le nouveau topic. Les ventes déjà publiées ne bougent pas.

La configuration est une **GlobalKTable** : chaque instance en a une copie complète. Le nom du topic est choisi au moment d’écrire :

```java
ventes
    // pays de la vente → topic configuré
    .join(config, (cle, v) -> v.pays(), Routage::new)
    .to((cle, routage, ctx) -> routage.topic());
```

> [!WARNING]
> Un pays absent de la configuration : la vente disparaît avec `join`. Prévoyez un topic par défaut et créez à l’avance tous les topics possibles.

## Dédupliquer avec un store

id: dedup · type: avous · court: Dédoublonnage par clé · apprendre: Distinguer une répétition d’une correction

Une caisse renvoie parfois la même vente deux fois. On veut ignorer les doublons, mais laisser passer les corrections.

Le processeur garde dans un store la dernière valeur vue pour chaque vente :

| Message reçu  | Store avant | Résultat             |
| ------------- | ----------- | -------------------- |
| `v-42 · 40 €` | absente     | publiée              |
| `v-42 · 40 €` | 40 €        | ignorée (doublon)    |
| `v-42 · 55 €` | 40 €        | publiée (correction) |

**Dans la scène**, cliquez deux fois sur **v-42 à 40 €**, puis sur **v-42 à 55 €**.

```java
public void process(FixedKeyRecord<String, Vente> r) {
    Vente derniere = store.get(r.key());
    if (r.value().equals(derniere)) {
        return;  // doublon : on s’arrête là
    }
    store.put(r.key(), r.value());
    ctx.forward(r);
}
```

> [!NOTE]
> Exercice. Ce store garde une ligne par vente, pour toujours. Comment le limiter aux ventes des dernières 24 h ?

[Processor API](https://kafka.apache.org/41/streams/developer-guide/processor-api/)
