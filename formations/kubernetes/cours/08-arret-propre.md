---
numero: 8
titre: Arrêt propre et disponibilité
chapitre: Disponibilité
resume: SIGTERM, preStop et délai de grâce, puis PodDisruptionBudget et drain d'un nœud.
duree: 35 min
niveau: Intermédiaire
scene: arret-propre
---

## Le pod qui s'arrête trop vite

id: sigterm · type: panne · court: Arrêt brutal · apprendre: Pourquoi un arrêt de pod coupe des requêtes
change: + Bouton « Supprimer un pod »

À chaque déploiement, scale-down ou maintenance, des pods sont supprimés. Si l'application s'arrête **instantanément**, des requêtes échouent :

- celles **en cours** de traitement sont coupées net ;
- et surtout, retirer le pod des **endpoints** du Service prend un peu de temps (kube-proxy, ingress, load balancers à mettre à jour). Pendant ce délai, du trafic **arrive encore** vers un pod déjà mort.

Supprimez un pod et regardez le taux de réussite.

> [!WARNING]
> « Zéro coupure » ne vient pas tout seul avec le rolling update : il faut aussi que chaque pod sache **mourir proprement**.

## La séquence d'arrêt

id: sequence · type: solution · court: Arrêt propre · apprendre: SIGTERM, preStop et terminationGracePeriodSeconds
change: + preStop sleep 5 | + Gestion de SIGTERM

Quand un pod est supprimé, **en parallèle** :

1. il passe `Terminating` et est **retiré des endpoints** des Services ;
2. le kubelet exécute le hook **preStop**, puis envoie **SIGTERM** au conteneur ;
3. si le conteneur tourne encore après `terminationGracePeriodSeconds` (30 s par défaut), il reçoit **SIGKILL**.

La recette :

```yaml
spec:
  terminationGracePeriodSeconds: 30
  containers:
    - name: web
      lifecycle:
        preStop:
          exec:
            command: ['sleep', '5'] # laisse le temps aux endpoints de se mettre à jour
```

Et dans l'application : à la réception de **SIGTERM**, cesser d'accepter de nouvelles connexions, **finir** les requêtes en cours, fermer proprement, puis sortir.

> [!TIP]
> preStop couvre le retard des endpoints, SIGTERM couvre les requêtes en cours, le délai de grâce borne le tout.

## Le PodDisruptionBudget

id: pdb · type: solution · court: PDB · apprendre: Limiter les interruptions volontaires
change: + Mise à jour des nœuds | + Bouton « PDB minAvailable: 2 »

On met à jour les nœuds du cluster : chacun doit être vidé. Sans précaution, l'outil vide plusieurs nœuds à la fois et **toutes** les répliques disparaissent en même temps.

Le **PodDisruptionBudget** fixe un minimum garanti face aux interruptions **volontaires** (drain, mise à jour de nœud, autoscaler) :

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: web
spec:
  minAvailable: 2 # ou maxUnavailable: 1
  selector:
    matchLabels: { app: web }
```

Une éviction qui ferait passer sous le seuil est **refusée** (HTTP 429) : l'outil réessaie quand un remplaçant est Ready.

> [!WARNING]
> Le PDB ne protège pas des pannes (un nœud qui crashe). Et un PDB trop strict (`minAvailable` = nombre de répliques) bloque toute maintenance.

## Vider un nœud

id: drain · type: cas · court: Drain · apprendre: Cordon, drain et uncordon
change: + Boutons cordon, drain, uncordon

Maintenance de **node-1** (mise à jour du noyau, remplacement de la machine) :

```bash
kubectl cordon node-1      # plus de nouveaux pods ici (SchedulingDisabled)
kubectl drain node-1 --ignore-daemonsets --delete-emptydir-data
# … maintenance …
kubectl uncordon node-1    # le nœud accepte de nouveau des pods
```

`drain` **évince** les pods un par un, en respectant les PodDisruptionBudgets ; leurs contrôleurs les recréent sur les autres nœuds. Les pods des DaemonSets restent, et les pods isolés (sans contrôleur) bloquent le drain sauf avec `--force`, car ils seraient perdus.

> [!NOTE]
> Après `uncordon`, les pods ne reviennent pas d'eux-mêmes sur node-1 : seuls les nouveaux pods y seront placés.
