---
numero: 5
titre: Le scheduler en action
chapitre: Placement des pods
resume: Filtrage et score, affinités, taints et tolérances, répartition par zone, priorités et préemption.
duree: 40 min
niveau: Intermédiaire
scene: scheduler
---

## Filtrer puis noter

id: filtrage-score · type: notion · court: Filtre et score · apprendre: Comment le scheduler choisit un nœud

Pour chaque pod `Pending`, le scheduler travaille en deux temps :

1. **Filtrage** : il écarte les nœuds impossibles (pas assez de CPU ou de mémoire, taint non toléré, sélecteur non satisfait, port déjà pris…).
2. **Score** : il note les nœuds restants (ressources équilibrées, image déjà présente, affinités préférées…) et prend le meilleur.

Puis il écrit le **binding** dans l'api-server. Si aucun nœud ne passe le filtre, le pod reste `Pending` et l'événement explique pourquoi :

```text
0/4 nodes are available: 1 Insufficient cpu, 1 node(s) had untolerated taint {gpu: true}.
```

> [!TIP]
> Un pod Pending ? `kubectl describe pod` : la raison est presque toujours écrite dans les événements.

## nodeSelector et affinité de nœud

id: affinite · type: notion · court: Affinité · apprendre: Attirer un pod vers certains nœuds
change: + Label disktype=ssd sur node-3 et node-4

Les nœuds portent des labels (`kubernetes.io/hostname`, `topology.kubernetes.io/zone`, ou les vôtres). Un pod peut les exiger :

```yaml
nodeSelector:
  disktype: ssd
```

L'**affinité de nœud** est plus expressive : obligatoire (`requiredDuringScheduling…`) ou simple préférence pondérée (`preferredDuringScheduling…`), avec des opérateurs `In`, `NotIn`, `Exists`.

```bash
kubectl label node node-3 disktype=ssd
```

> [!NOTE]
> `IgnoredDuringExecution` : si le label disparaît du nœud après coup, le pod n'est pas déplacé.

## Taints et tolérances

id: taints · type: notion · court: Taints · apprendre: Réserver des nœuds avec les taints
change: + Taint gpu=true:NoSchedule sur node-1

L'affinité **attire** un pod ; le **taint** **repousse** les pods. Un nœud « teinté » refuse tous les pods qui n'ont pas la **tolérance** correspondante.

```bash
kubectl taint node node-1 gpu=true:NoSchedule
```

```yaml
tolerations:
  - key: gpu
    operator: Equal
    value: 'true'
    effect: NoSchedule
```

Effets : `NoSchedule` (plus de nouveaux pods), `PreferNoSchedule`, `NoExecute` (expulse aussi les pods déjà présents). Le control plane est teinté ainsi pour ne pas recevoir vos applications.

> [!WARNING]
> Une tolérance **autorise** un nœud, elle n'y **envoie** pas le pod. Pour dédier des nœuds : taint sur le nœud, tolérance **et** affinité sur le pod.

## Répartir entre les zones

id: repartition · type: solution · court: Zones · apprendre: Répartir les répliques avec topologySpreadConstraints
change: + 3 zones | + Bouton « Panne de la zone b »

Six répliques, trois zones. Sans consigne, le scheduler peut en mettre la moitié dans la même zone : une panne de zone, et l'application perd la moitié de sa capacité.

```yaml
topologySpreadConstraints:
  - maxSkew: 1
    topologyKey: topology.kubernetes.io/zone
    whenUnsatisfiable: DoNotSchedule
    labelSelector:
      matchLabels: { app: web }
```

Alternative plus stricte : la **podAntiAffinity** (« jamais deux répliques sur le même nœud »).

> [!TIP]
> Répartir par zone puis par nœud, c'est la base de la haute disponibilité. Ça ne coûte qu'un bloc de YAML.

## Priorités et préemption

id: priorite · type: notion · court: Priorité · apprendre: Laisser passer les pods critiques
change: ~ Cluster plein | + Pod critique

Le cluster est plein. Un pod **critique** arrive. Avec une **PriorityClass** plus élevée, le scheduler **préempte** : il expulse des pods de plus faible priorité pour lui faire de la place.

```yaml
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata:
  name: critique
value: 100000
---
spec:
  priorityClassName: critique
```

Les pods expulsés repassent en `Pending` et attendront une place libre.

> [!WARNING]
> La préemption respecte les PodDisruptionBudgets autant que possible, mais pas toujours. Réservez les hautes priorités aux composants vraiment critiques.
