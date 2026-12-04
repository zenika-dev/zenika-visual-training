---
numero: 3
titre: La consommation
chapitre: La consommation de messages
resume: poll(), groupes de consumers, scalabilité et gestion des offsets.
duree: 25 min
niveau: Intermédiaire
scene: consommation
---

## Le consumer tire les données

id: poll · type: notion · court: poll() · apprendre: Le modèle pull : poll() et fetch

Kafka ne pousse rien : c'est le consumer qui appelle `poll()` en boucle.

À chaque tour, il envoie une requête **fetch** (bulle blanche) : « P2 à partir de l'offset 7 ». Il reçoit un lot de `ConsumerRecord` (topic, partition, offset, timestamp, headers, clé, valeur), et sa **position** (▲) avance d'autant.

Seul, un consumer lit **toutes les partitions** des topics auxquels il est abonné. S'il est plus lent que le producer, il ne gêne personne : il accumule simplement du **lag**.

> [!TIP]
> Pull = le consumer choisit son débit, et peut relire le passé : les messages restent dans le log.

## Un groupe de consumers

id: groupe · type: avous · court: Groupe · apprendre: Le groupe de consumers (group.id)
change: + Boutons « + consumer » et « − consumer »

Un consumer seul ne suit plus : le producer va plus vite que lui et le lag monte. Ajoutez des consumers avec **+ consumer**.

Des consumers qui partagent le même `group.id` forment un **groupe** : ils se **répartissent** les partitions. Une partition n'est lue que par un seul membre du groupe à la fois.

La façon dont la répartition est recalculée (le _rebalance_) est détaillée dans la leçon sur le protocole de groupe.

> [!TIP]
> Une partition, un seul lecteur dans le groupe : c'est ce qui préserve l'ordre par partition.

## Plusieurs groupes, un même topic

id: groupes · type: notion · court: Groupes · apprendre: Plusieurs groupes indépendants
change: + Groupe analytics

Deux applications lisent le topic : la **facturation** (2 consumers) et l'**analytics** (1 consumer, plus rapide). Chacune a son propre `group.id`.

Chaque groupe est **indépendant** : il reçoit **tous** les messages et garde ses propres positions (▲ vert et ▲ bleu). Les données ne sont pas copiées : les deux groupes lisent le même log.

> [!TIP]
> Entre groupes : diffusion, chacun reçoit tout. Dans un groupe : répartition, chacun sa part.

## Plus de consumers que de partitions

id: scalabilite · type: compromis · court: Scalabilité · apprendre: La limite : un consumer par partition

4 partitions, 5 consumers : le cinquième ne reçoit aucune partition et **reste inactif**. Il attend, prêt à prendre le relais si un membre quitte le groupe.

Le nombre de consumers actifs d'un groupe est **limité par le nombre de partitions**. Pour aller plus loin, il faut ajouter des partitions au topic, ce qui change la répartition des clés.

Retirez et ajoutez des consumers pour observer la redistribution.

> [!WARNING]
> Parallélisme maximal d'un groupe = nombre de partitions. Choisissez-le dès la création du topic.

## Le commit des offsets

id: offsets · type: panne · court: Offsets · apprendre: Le commit des offsets dans __consumer_offsets
change: + Coordinateur de groupe | + Curseur creux : dernier offset commité

Chaque consumer enregistre régulièrement sa progression : il **commit** ses offsets (bulles dorées) auprès du coordinateur de groupe, qui les range dans le topic interne `__consumer_offsets`.

▲ plein = position courante, △ creux = dernier offset commité.

Cliquez sur **Crash d'un consumer** : après le délai de session, ses partitions sont réassignées et le remplaçant repart du **dernier commit**. Les messages entre △ et ▲ sont **relus** (compteur « retraités »).

> [!NOTE]
> Par défaut, le commit est automatique : `enable.auto.commit=true`, toutes les 5 s (`auto.commit.interval.ms`).

## Où commencer ? auto.offset.reset

id: reset · type: notion · court: Reset · apprendre: auto.offset.reset : earliest ou latest

Quand un groupe démarre **sans offset commité**, d'où lit-il ? C'est `auto.offset.reset` qui décide :

- `latest` (défaut) : seulement les nouveaux messages, arrivés après le démarrage ;
- `earliest` : depuis le début du log, tout l'historique encore retenu ;
- `none` : une erreur.

Ici, deux groupes tout neufs démarrent en même temps sur un topic qui contient déjà de l'historique.

> [!TIP]
> `auto.offset.reset` ne joue qu'au premier démarrage d'un groupe (ou si son offset commité a expiré). Ensuite, c'est le commit qui fait foi.
