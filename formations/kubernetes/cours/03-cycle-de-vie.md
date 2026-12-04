---
numero: 3
titre: Cycle de vie et sondes
chapitre: Pods
resume: Les phases d'un pod, les redémarrages, et les sondes qui disent à Kubernetes si une application est vivante.
duree: 35 min
niveau: Débutant
scene: cycle-de-vie
---

## Les phases d'un pod

id: phases · type: notion · court: Phases · apprendre: Les phases d'un pod et la restartPolicy

Un pod traverse des **phases** : `Pending` (pas encore placé, ou image en cours de téléchargement), `Running` (au moins un conteneur tourne), puis `Succeeded` ou `Failed` quand tous ses conteneurs se sont arrêtés.

Quand un conteneur s'arrête, le **kubelet** applique la `restartPolicy` du pod :

| restartPolicy     | Conteneur qui s'arrête en succès | En échec |
| ----------------- | -------------------------------- | -------- |
| `Always` (défaut) | relancé                          | relancé  |
| `OnFailure`       | terminé                          | relancé  |
| `Never`           | terminé                          | terminé  |

Le kubelet relance le conteneur **sur le même nœud, dans le même pod**. Il ne déplace jamais un pod.

> [!NOTE]
> `kubectl get pods` affiche aussi des états plus fins : `ContainerCreating`, `ImagePullBackOff`, `CrashLoopBackOff`, `Terminating`…

## CrashLoopBackOff

id: crashloop · type: panne · court: CrashLoop · apprendre: Lire un CrashLoopBackOff

L'application plante au démarrage (configuration manquante, base injoignable…). Le kubelet la relance, elle replante, il la relance encore, en **doublant le délai** à chaque fois : 10 s, 20 s, 40 s… jusqu'à 5 minutes. C'est le **CrashLoopBackOff**.

Le compteur `RESTARTS` grimpe. Pour comprendre, on lit les journaux **du conteneur précédent** et les événements :

```bash
kubectl logs web --previous
kubectl describe pod web    # Last State: Terminated, Reason: Error, Exit Code: 1
```

> [!TIP]
> Un CrashLoopBackOff n'est pas une panne de Kubernetes : c'est Kubernetes qui vous signale que votre conteneur s'arrête tout seul.

## La sonde de vivacité (liveness)

id: liveness · type: solution · court: Liveness · apprendre: Détecter une application bloquée
change: + livenessProbe | + Bouton « Bloquer l'application »

Une application peut être **bloquée** sans s'arrêter : un interblocage, une boucle infinie. Le processus tourne, Kubernetes n'y voit que du feu.

La **livenessProbe** interroge régulièrement le conteneur. Après `failureThreshold` échecs consécutifs, le kubelet **redémarre le conteneur**.

```yaml
livenessProbe:
  httpGet:
    path: /healthz
    port: 8080
  periodSeconds: 10
  timeoutSeconds: 1
  failureThreshold: 3
```

Trois façons de sonder : `httpGet` (code 200 à 399), `tcpSocket` (le port s'ouvre), `exec` (la commande renvoie 0). Il existe aussi `grpc`.

> [!WARNING]
> Une sonde trop agressive (timeout de 1 s sur un appel lent, seuil à 1) tue des applications qui allaient très bien.

## La sonde de démarrage (startup)

id: startup · type: solution · court: Startup · apprendre: Protéger un démarrage lent
change: + startupProbe | ~ Application qui met 30 s à démarrer

Certaines applications mettent longtemps à démarrer (une JVM qui charge un gros contexte). Pendant ce temps, la liveness échoue… et redémarre l'application **avant même qu'elle ait fini de démarrer**. Elle ne démarre jamais.

La **startupProbe** désactive les autres sondes tant qu'elle n'a pas réussi une première fois. Elle tolère un démarrage jusqu'à `failureThreshold × periodSeconds`.

```yaml
startupProbe:
  httpGet: { path: /healthz, port: 8080 }
  periodSeconds: 5
  failureThreshold: 30 # jusqu'à 150 s pour démarrer
```

Essayez avec et sans la startupProbe.

> [!TIP]
> Plutôt qu'un grand `initialDelaySeconds` sur la liveness, utilisez une startupProbe : elle laisse le temps au démarrage sans ralentir la détection ensuite.

## Une bonne sonde de vivacité

id: bonne-sonde · type: compromis · court: Bonne sonde · apprendre: Ce qu'une liveness ne doit pas vérifier
change: + Base de données | + Bouton « Couper la base »

Tentation fréquente : faire vérifier la base de données par la liveness. Coupez la base : **toutes** les répliques échouent leur liveness en même temps et redémarrent **en boucle**. Redémarrer ne répare pas la base, et la reprise devient une tempête de connexions.

Une bonne liveness :

- ne vérifie **que le processus lui-même** (il répond, il n'est pas bloqué) ;
- ne dépend d'**aucun service externe** ;
- est **légère** et répond vite.

La disponibilité des dépendances relève de la **readinessProbe**, qu'on verra avec les Services : elle retire le pod du trafic sans le redémarrer.

> [!IMPORTANT]
> Liveness : « dois-je redémarrer ? ». Readiness : « dois-je recevoir du trafic ? ». Ne les confondez pas.
