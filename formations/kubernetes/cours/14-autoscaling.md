---
numero: 14
titre: Autoscaling
chapitre: Autoscaling
resume: HPA et sa formule, stabilisation, VPA, et ajout automatique de nœuds.
duree: 40 min
niveau: Intermédiaire
scene: autoscaling
---

## Le HorizontalPodAutoscaler

id: hpa · type: solution · court: HPA · apprendre: Ajuster le nombre de répliques à la charge
change: + HPA cible 50 % CPU | + metrics-server | + Boutons de charge

Le **HPA** ajuste le nombre de répliques d'un Deployment (ou StatefulSet) selon une métrique. Toutes les 15 secondes, il applique :

```text
répliques voulues = ⌈ répliques actuelles × valeur mesurée / valeur cible ⌉
```

4 pods à 90 % de CPU pour une cible de 50 % : ⌈4 × 90 / 50⌉ = 8 pods.

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: web }
  minReplicas: 2
  maxReplicas: 8
  metrics:
    - type: Resource
      resource:
        name: cpu
        target: { type: Utilization, averageUtilization: 50 }
```

Le kubelet de chaque nœud mesure le CPU de ses pods ; le **metrics-server** collecte ces mesures et le HPA lit la **moyenne sur tous les pods** du Deployment (`averageUtilization`). Le pourcentage est calculé **par rapport aux requests** : sans requests CPU, pas de HPA CPU. Des métriques métier (requêtes par seconde) passent par un adaptateur Prometheus.

> [!TIP]
> Ne fixez pas `replicas` dans le Deployment quand un HPA le pilote : chaque `kubectl apply` le remettrait à la valeur du fichier.

## Stabiliser

id: stabilisation · type: compromis · court: Stabilisation · apprendre: Éviter le yo-yo des répliques
change: ~ Charge en dents de scie | + Fenêtre de stabilisation

Une charge qui oscille fait **osciller** les répliques : on crée des pods, on les détruit, on les recrée. Chaque démarrage coûte (préchauffage, cache vide).

Le champ `behavior` lisse les décisions : par défaut, le HPA monte **tout de suite** mais ne descend qu'après une **fenêtre de 5 minutes** où la recommandation reste basse.

```yaml
behavior:
  scaleDown:
    stabilizationWindowSeconds: 300
    policies: [{ type: Pods, value: 1, periodSeconds: 60 }]
  scaleUp:
    stabilizationWindowSeconds: 0
```

> [!TIP]
> Monter vite, descendre lentement : mieux vaut quelques pods de trop pendant 5 minutes qu'une coupure.

## Le VerticalPodAutoscaler

id: vpa · type: notion · court: VPA · apprendre: Ajuster les requests d'un pod
change: + VPA recommender | + VPA updater

Le **VPA** ne change pas le nombre de pods mais leur **taille** : il observe la consommation réelle et **recommande** des requests (et limits) adaptées.

Modes : `Off` (recommandation seulement, très utile pour dimensionner), `Initial` (appliquée à la création des pods), `Recreate` (il évince les pods pour les recréer avec les nouvelles valeurs), `InPlaceOrRecreate` (redimensionnement **sans redémarrage** quand c'est possible, depuis Kubernetes 1.33).

```bash
kubectl describe vpa web   # Recommendation: Target cpu 700m, memory 600Mi
```

> [!WARNING]
> Ne combinez pas VPA et HPA sur la **même** métrique (CPU) : chacun réagirait aux décisions de l'autre.

## Ajouter des nœuds

id: cluster-autoscaler · type: solution · court: Nœuds · apprendre: Faire grandir le cluster lui-même
change: + Cluster Autoscaler | ~ Pods Pending

Le HPA crée des pods… mais si les nœuds sont pleins, ils restent **Pending**. Le **Cluster Autoscaler** (ou **Karpenter**) surveille justement les pods Pending faute de place : il **ajoute un nœud** chez le fournisseur cloud. Quand des nœuds restent sous-utilisés, il les vide et les **retire**.

Karpenter va plus loin : il choisit le **type de machine** adapté aux pods en attente, au lieu d'agrandir un groupe de nœuds fixe.

> [!NOTE]
> Un nouveau nœud met une à plusieurs minutes à arriver. Pour absorber un pic brutal, gardez un peu de marge (pods « tampons » de faible priorité, préemptés au besoin).
