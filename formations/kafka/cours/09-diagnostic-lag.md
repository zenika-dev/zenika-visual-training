---
numero: 9
section: pratique
titre: Le lag monte, où est le bouchon ?
chapitre: Diagnostic en production
resume: Une alerte de facturation, trois causes possibles. Observer les partitions, tester une action et mesurer le rattrapage.
duree: 15 min
niveau: Intermédiaire
scene: diagnostic-lag
---

## Une alerte sur la facturation

id: alerte · type: probleme · court: Alerte · apprendre: Choisir les signaux à comparer avant d’agir

Des commandes sont déjà en attente au déclenchement de l’alerte. De nouvelles commandes arrivent plus vite que la facturation ne les lit. Comparez l’évolution des compteurs et du retard de **chaque partition** pendant quelques secondes. Le retard touche-t-il une seule partition ou tout le groupe ?

Dans la scène, le **lag de lecture** est l’écart entre la fin du log et la position de lecture. En exploitation, la commande `kafka-consumer-groups.sh --describe` compare l’offset committé du groupe à la fin du log. Une lecture peut avoir avancé avant le prochain commit. Comparez les mesures sur le même intervalle et vérifiez quel offset chacune utilise.

> [!TIP]
> Le total donne la taille du retard. Sa répartition et son évolution aident à localiser la cause.

[Décrire un consumer group](https://kafka.apache.org/44/operations/basic-kafka-operations/#managing-consumer-groups) · [Métriques des consumers](https://kafka.apache.org/44/operations/monitoring/#consumer-fetch-metrics)

## Un pic de commandes

id: rafale · type: avous · court: Rafale · apprendre: Reconnaître un retard temporaire qui se résorbe

Cliquez sur **Lancer une rafale**. Comparez le lag des quatre partitions pendant le pic, puis après le retour au débit normal. À quel moment la file recommence-t-elle à se vider ?

Ici, le groupe rattrape son retard quand le débit de lecture repasse au-dessus du débit entrant. Si le rattrapage tient dans le délai acceptable pour la facturation, surveillez la décrue. Si le délai est trop long ou les rafales fréquentes, mesurez la capacité de traitement avant d’ajuster le nombre d’instances.

> [!TIP]
> Un lag qui monte pendant un pic et redescend ensuite raconte une autre histoire qu’un lag qui augmente à débit entrant stable.

## La dépendance en aval ralentit

id: dependance · type: panne · court: Dépendance · apprendre: Relier le lag au temps de traitement de l’application

Le volume entrant reste stable. Chaque consumer attend davantage entre deux lectures parce qu’une opération de facturation en aval répond lentement. Le retard finit par monter sur plusieurs partitions.

Cliquez sur **Dépendance lente** pour simuler son rétablissement. Les lots déjà engagés terminent d’abord, puis les lectures accélèrent. Attendez de voir le lag diminuer.

> [!TIP]
> Côté application, mesurez le temps de traitement et la latence de la dépendance. Augmenter le nombre de consumers peut accroître la pression sur cette même dépendance.

## Une seule partition accumule du retard

id: partition · type: compromis · court: Clé chaude · apprendre: Évaluer les limites du parallélisme pour une clé chaude

Une rafale de commandes d’Alice arrive en continu. Repérez la partition qui reçoit ses cubes. Cliquez sur **Ajouter un consumer** et regardez le compteur de consumers assignés. Les quatre partitions ont déjà un lecteur dans ce groupe. Le cinquième reste inactif.

Désactivez **Trafic concentré sur Alice**. Le débit total reste identique et les nouvelles commandes se répartissent entre plusieurs clés. Le retard de la partition d’Alice peut alors se résorber. La scène change la distribution du trafic entrant. Les commandes déjà écrites restent dans leur partition.

> [!WARNING]
> Si le trafic d’une seule clé reste élevé, réduire le coût du traitement ou limiter le débit de cette clé sont deux pistes. Changer la clé de partitionnement exige de redéfinir l’ordre que l’application doit préserver.

**Le réflexe à emporter**. Localisez le retard par partition, comparez les débits et le temps de traitement, puis vérifiez la décrue après votre action.
