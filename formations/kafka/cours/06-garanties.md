---
numero: 6
titre: Les garanties de livraison
chapitre: Cohérence et garanties
resume: acks, idempotence, at least once / at most once et transactions.
duree: 30 min
niveau: Avancé
scene: garanties
---

## L'acquittement du producer

id: acks · type: avous · court: acks · apprendre: acks et min.insync.replicas

Quand le producer considère-t-il un envoi réussi ? Testez les trois valeurs de `acks` :

- **acks=0** : aucune réponse. Très rapide, mais aveugle.
- **acks=1** : dès que le leader a écrit. Si le leader tombe avant la réplication, le message acquitté est **perdu**.
- **acks=all** (défaut depuis Kafka 3.0) : quand tous les ISR l'ont.

Pour voir une perte : passez en `acks=1`, **ralentissez les followers**, puis **panne du leader** tout de suite.

Mais `acks=all` ne suffit pas : si l'ISR se réduit au leader seul, c'est l'équivalent d'`acks=1`. D'où `min.insync.replicas=2` : en dessous, l'écriture est **refusée** au lieu d'un faux succès. Essayez avec les followers ralentis.

> [!TIP]
> Producer fiable = `acks=all` + `min.insync.replicas=2` + `replication.factor=3`.

## L'idempotence du producer

id: idempotence · type: avous · court: Idempotence · apprendre: Le producer idempotent
change: ~ Le réseau perd des acquittements

Le réseau perd parfois l'**acquittement** d'un message pourtant bien écrit. Le producer ne reçoit rien, croit à un échec et **réessaie** (_retry_). Sans protection, le message est écrit **deux fois** (cube en pointillés).

Avec l'idempotence, chaque producer reçoit un **producerId** et numérote ses messages (**séquence**). Le broker retient la dernière séquence écrite par partition : un doublon est reconnu, ignoré et ré-acquitté.

> [!NOTE]
> `enable.idempotence=true` est le défaut depuis Kafka 3.0. Il impose `acks=all`, des retries et `max.in.flight.requests.per.connection ≤ 5` : l'ordre est préservé.

> [!TIP]
> Idempotence = une écriture unique et ordonnée, même quand le producer réessaie.

## At least once, at most once

id: livraison · type: compromis · court: Livraison · apprendre: Les garanties de livraison côté consumer
change: + Consumer qui débite des comptes | + Base de données

acks, ISR et idempotence protègent l'**écriture**. Mais si le **consumer** plante ? Un service lit le topic `paiements` et débite des comptes : 1. `poll()`, 2. débit en base, 3. commit de l'offset.

- **Traiter puis committer** : plantage entre 2 et 3 → au redémarrage, le message est relu, le compte est **débité deux fois** (_at least once_).
- **Committer puis traiter** : plantage entre les deux → le débit est **perdu** (_at most once_).

Choisissez l'ordre, puis cliquez sur **Planter entre les deux**.

> [!WARNING]
> L'ordre entre traitement et commit détermine la garantie. Exactly once ne couvre que les échanges dans Kafka : vers une base externe, dédoublonnez (idempotence métier).

## Les transactions

id: transactions · type: solution · court: Transactions · apprendre: Transactions et read_committed

**Le problème.** Un service valide une commande et écrit **deux** messages : la commande dans `commandes` et le débit dans `paiements`. S'il plante entre les deux, on obtient une commande sans paiement.

**La transaction** rend ces écritures **atomiques** : visibles ensemble, ou pas du tout.

1. `beginTransaction()` : le **coordinateur de transactions** passe la transaction en _Ongoing_.
2. Les `send()` écrivent tout de suite, mais les messages restent **en attente** (gris).
3. `commitTransaction()` : le coordinateur écrit un **marqueur C** dans chaque partition touchée. Avec `abortTransaction()`, il écrit **A** et les messages sont annulés (rose).

**Côté lecture**, le drapeau vert **LSO** (_last stable offset_) se pose sur le premier message d'une transaction ouverte :

- `read_committed` s'arrête au LSO et saute les messages annulés ;
- `read_uncommitted` (défaut) lit tout, tout de suite, même ce qui sera annulé.

Essayez **Plantage du producer** : au redémarrage, le même `transactional.id` fait monter l'**epoch** et le coordinateur annule la transaction abandonnée (_fencing_).

> [!TIP]
> Producer : un `transactional.id` stable et unique par instance. Consumer : `isolation.level=read_committed`, sinon les transactions ne protègent rien.

> [!NOTE]
> Avec `sendOffsetsToTransaction`, le commit des offsets lus entre dans la transaction : c'est l'exactly once lecture → traitement → écriture (Kafka Streams : `exactly_once_v2`).
