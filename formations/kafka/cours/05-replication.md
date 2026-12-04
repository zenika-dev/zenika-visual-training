---
numero: 5
titre: La réplication
chapitre: Cohérence et garanties
resume: Copier chaque partition sur plusieurs brokers pour survivre aux pannes, sans perdre de messages.
duree: 15 min
niveau: Intermédiaire
scene: replication
---

## Une seule copie

id: seule · type: probleme · court: Une copie

Le topic `commandes` n'a qu'une partition, rangée sur **un seul broker**. Le producer y écrit, le consumer y lit : tout va bien.

Mais ce broker est un **point de défaillance unique**. Cliquez sur **Panne du broker** : plus aucune écriture ne passe, plus aucune lecture non plus. Et si son disque est perdu, les messages le sont aussi.

> [!TIP]
> Un disque finit toujours par lâcher. La question n'est pas _si_, mais _quand_.

## Leader et followers

id: copies · type: solution · court: Copies · apprendre: Leader, followers et facteur de réplication
change: + Deux brokers | + Deux followers qui recopient le leader

Avec `replication.factor=3`, chaque partition existe en **trois exemplaires**, sur trois brokers différents.

- Le **leader** (★) reçoit toutes les écritures et sert les lectures.
- Les **followers** lui envoient des requêtes `fetch`, exactement comme un consumer, et recopient les messages **dans le même ordre, aux mêmes offsets**.

Regardez les petites requêtes partir des followers et les messages revenir.

> [!NOTE]
> Les leaders sont répartis entre les brokers : sur un vrai cluster, chaque broker est leader de certaines partitions et follower d'autres.

## ISR et high watermark

id: isr · type: notion · court: ISR et HW · apprendre: In-sync replicas et high watermark
change: + Drapeau HW (high watermark) | ~ Le producer attend les acquittements (acks=all)

Les **ISR** (_in-sync replicas_) sont les réplicas à jour : le leader et les followers qui le suivent de près.

Un message n'est **lisible** qu'une fois copié par **tous** les ISR. La limite s'appelle le **high watermark** (drapeau rouge) : le consumer ne lit jamais au-delà.

Avec `acks=all`, le producer attend lui aussi (bulle qui pulse) que tous les ISR aient le message avant de recevoir son acquittement.

> [!TIP]
> Ce qui est sous le high watermark existe sur tous les ISR : on peut perdre un broker sans le perdre.

## Un follower prend du retard

id: lent · type: panne · court: Follower lent · apprendre: Sortie de l'ISR (replica.lag.time.max.ms)
change: ~ Le broker 3 devient lent

Le broker 3 est surchargé : il recopie de moins en moins vite. Le high watermark avance au rythme du plus lent : les messages s'accumulent au-dessus du drapeau (pâles) et le consumer **attend**. Un producer en `acks=all` attendrait aussi.

Après `replica.lag.time.max.ms` (30 s par défaut, accéléré ici), le leader le **retire de l'ISR**. Le high watermark repart : on continue avec deux copies à jour.

Cliquez sur **Rétablir le broker 3** : il rattrape son retard puis **rejoint l'ISR**.

> [!WARNING]
> Avec `min.insync.replicas=2`, si l'ISR descend à un seul réplica, les écritures `acks=all` sont refusées. Mieux vaut refuser qu'écrire sur une seule copie.

## Le leader tombe

id: bascule · type: panne · court: Bascule · apprendre: Élection d'un nouveau leader par le contrôleur
change: + Contrôleur KRaft

Cliquez sur **Panne du leader**.

Le **contrôleur** (quorum KRaft) détecte que le broker 1 ne donne plus de nouvelles. Il choisit un nouveau leader **parmi les ISR** : le broker 2, qui a tous les messages déjà validés.

Producer et consumer reçoivent les nouvelles métadonnées et se reconnectent au nouveau leader. **Aucun message validé n'est perdu.**

Quand le broker 1 revient, il redevient follower et rattrape son retard.

> [!TIP]
> C'est pour ça que l'élection se fait dans l'ISR : n'importe lequel de ses membres possède tout ce qui est sous le high watermark.

## Élection « unclean »

id: unclean · type: compromis · court: Unclean · apprendre: unclean.leader.election.enable : disponibilité ou données

Pire cas : il ne reste qu'un réplica **hors ISR**, en retard. Deux choix possibles, réglés par `unclean.leader.election.enable` :

- `false` (défaut) : on **attend** qu'un ISR revienne. La partition est indisponible, mais rien n'est perdu.
- `true` : on élit quand même le réplica en retard. La partition repart tout de suite, mais **les messages qu'il n'avait pas sont perdus**.

Choisissez le réglage, puis cliquez sur **Panne des ISR**.

> [!WARNING]
> Disponibilité ou cohérence : Kafka vous laisse choisir, partition par partition. Pour des paiements, gardez `false`.

## Récap

id: recap · type: recap · court: Récap

- Chaque partition a un **leader** et des **followers** (`replication.factor`).
- Les followers recopient le leader avec des requêtes `fetch`.
- Les **ISR** sont les réplicas à jour ; le **high watermark** marque ce qui est copié sur tous.
- Un follower trop lent sort de l'ISR, puis y revient quand il a rattrapé son retard.
- Si le leader tombe, le contrôleur en élit un nouveau **dans l'ISR** : aucun message validé n'est perdu.
- `unclean.leader.election.enable` arbitre entre disponibilité et perte de données.
