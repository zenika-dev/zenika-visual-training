---
numero: 4
titre: Ressources et QoS
chapitre: Pods
resume: Requests et limits, OOMKilled, throttling CPU, classes de QoS et éviction sous pression.
duree: 40 min
niveau: Intermédiaire
scene: ressources-qos
---

## Les requests : réserver sa place

id: requests · type: notion · court: Requests · apprendre: Ce que le scheduler fait des requests

Chaque conteneur déclare ce dont il a besoin : ses **requests** de CPU et de mémoire. Le scheduler ne place un pod que sur un nœud où **la somme des requests** tient dans la capacité allouable.

Unités : le CPU se compte en cœurs (`1`, `500m` = un demi-cœur), la mémoire en octets (`512Mi`, `2Gi`).

Regardez le dernier pod : il demande `3` CPU. Il reste 2 CPU libres sur chaque nœud, soit 4 au total, mais **aucun nœud** n'en a 3 : il reste **Pending**.

```bash
kubectl describe node node-1   # Allocatable, Allocated resources
kubectl describe pod gros      # 0/2 nodes are available: 2 Insufficient cpu
```

> [!IMPORTANT]
> Le scheduler regarde les **requests**, jamais la consommation réelle. Un pod sans request est vu comme « gratuit » et peut surcharger un nœud.

## Limite mémoire : OOMKilled

id: memoire · type: panne · court: OOMKilled · apprendre: Ce qui se passe au-delà de la limite mémoire
change: + limits.memory 512Mi | ~ Fuite mémoire

La **limit** mémoire est un plafond dur. L'application a une fuite : sa consommation grimpe. Dès qu'elle dépasse `512Mi`, le noyau **tue** le processus : `OOMKilled` (code de sortie 137). Le kubelet le redémarre, et ça recommence.

```yaml
resources:
  requests: { cpu: 250m, memory: 256Mi }
  limits: { memory: 512Mi }
```

```bash
kubectl describe pod web   # Last State: Terminated, Reason: OOMKilled
```

> [!TIP]
> La mémoire ne se partage pas, ne se ralentit pas : on la dépasse et on meurt. Fixez toujours une limit mémoire, réaliste.

## Limite CPU : le throttling

id: cpu · type: compromis · court: Throttling · apprendre: L'effet d'une limite CPU
change: + Bouton « Limite CPU » | + Latence des requêtes

Le CPU, lui, se **partage**. Au-delà de sa limit, un conteneur n'est pas tué : il est **bridé** (_throttled_). Sur chaque période de 100 ms, il n'a droit qu'à sa part, puis il attend.

Activez la limite : le pod traite moins vite et la **latence** monte, alors même que le nœud a du CPU libre.

Beaucoup d'équipes ne posent donc **pas de limit CPU** mais une request juste : le conteneur profite du CPU inutilisé du nœud, et la request lui garantit sa part en cas de contention.

> [!WARNING]
> Une limit CPU trop basse ralentit tout, y compris le démarrage, et peut faire échouer des sondes.

## Les classes de QoS

id: qos · type: notion · court: QoS · apprendre: Guaranteed, Burstable et BestEffort

Selon ses requests et limits, chaque pod reçoit une **classe de qualité de service** :

| Classe         | Condition                                             |
| -------------- | ----------------------------------------------------- |
| **Guaranteed** | requests = limits, pour le CPU et la mémoire, partout |
| **Burstable**  | au moins une request, sans être Guaranteed            |
| **BestEffort** | aucune request ni limit                               |

```bash
kubectl get pod web -o jsonpath='{.status.qosClass}'
```

La classe décide de **l'ordre de sacrifice** quand le nœud manque de mémoire.

> [!TIP]
> Bases de données et composants critiques : Guaranteed. Applications classiques : Burstable. BestEffort : jamais en production.

## Éviction sous pression mémoire

id: eviction · type: panne · court: Éviction · apprendre: Qui est expulsé quand le nœud sature
change: ~ La mémoire du nœud se remplit

La mémoire du nœud s'épuise. Avant que le système ne s'effondre, le **kubelet expulse** des pods (`Evicted`), dans cet ordre :

1. les **BestEffort** ;
2. les **Burstable** qui dépassent leurs requests, les plus gourmands d'abord ;
3. les **Guaranteed** en dernier recours.

Les pods expulsés gérés par un contrôleur seront recréés ailleurs. Le nœud signale `MemoryPressure` et n'accepte plus de nouveaux pods tant qu'elle dure.

> [!IMPORTANT]
> Des requests honnêtes protègent votre pod : c'est ce qui le range parmi les derniers à être expulsés.
