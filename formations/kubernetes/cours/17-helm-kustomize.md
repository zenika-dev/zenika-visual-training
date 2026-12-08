---
numero: 17
titre: Helm et Kustomize
chapitre: Packager ses manifestes
resume: Un même déploiement pour plusieurs environnements, avec des charts Helm ou des overlays Kustomize.
duree: 40 min
niveau: Intermédiaire
scene: helm-kustomize
---

## Le copier-coller des manifestes

id: probleme · type: probleme · court: Copier-coller · apprendre: Pourquoi outiller ses manifestes

Une application, c'est vite un Deployment, un Service, un Ingress, une ConfigMap, un HPA, un PDB… multipliés par **trois environnements** : dev, recette, production.

On copie les fichiers et on change quelques valeurs (répliques, image, domaine). Puis une correction est faite en dev et **oubliée** en production. Les copies **divergent**.

Deux outils répondent au problème, avec deux philosophies :

- **Helm** : des **modèles** (templates) remplis par des **valeurs** ;
- **Kustomize** : une **base** en YAML pur, modifiée par des **patchs** par environnement.

> [!WARNING]
> Trois copies d'un même manifeste, c'est trois versions de la vérité.

## Helm

id: helm · type: notion · court: Helm · apprendre: Charts, values et releases
change: + Chart | + values par environnement

Un **chart** Helm est un paquet : `Chart.yaml` (nom, version), `values.yaml` (valeurs par défaut) et `templates/` (manifestes avec des trous en Go template).

```text
# templates/deployment.yaml
spec:
  replicas: {{ .Values.replicas }}
  template:
    spec:
      containers:
        - image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
```

```bash
helm install web ./web -f values-prod.yaml -n prod
helm upgrade web ./web --set image.tag=1.4.2
helm history web
helm rollback web 3
helm install pg oci://registry/charts/postgresql   # charts publiés (Artifact Hub)
```

Chaque installation est une **release** versionnée (révisions), ce qui permet le retour arrière.

> [!TIP]
> Helm brille pour **distribuer** une application à d'autres (un éditeur publie son chart) et pour installer l'outillage du cluster.

## Kustomize

id: kustomize · type: notion · court: Kustomize · apprendre: Base, overlays et patchs
change: + Base | + Overlays dev et prod

Kustomize part d'une **base** de manifestes ordinaires, valides tels quels. Chaque **overlay** la reprend et applique ses différences :

```text
base/           deployment.yaml  service.yaml  kustomization.yaml
overlays/dev/   kustomization.yaml
overlays/prod/  kustomization.yaml  replicas-patch.yaml
```

```yaml
# overlays/prod/kustomization.yaml
resources: [../../base]
namespace: prod
images:
  - { name: web, newTag: '1.4.2' }
patches:
  - path: replicas-patch.yaml
configMapGenerator:
  - name: web-config
    literals: [LOG_LEVEL=warn]
```

```bash
kubectl kustomize overlays/prod   # voir le résultat
kubectl apply -k overlays/prod
```

> [!TIP]
> Kustomize est intégré à `kubectl` et ne demande aucun langage de template : ce qu'on lit est du YAML Kubernetes.

## Lequel choisir ?

id: choisir · type: compromis · court: Choisir · apprendre: Helm ou Kustomize selon le besoin
change: + Trois cas : logiciel tiers, environnements, chart patché

Le schéma montre trois besoins concrets ; choisissez-en un pour voir quel outil y répond et ce qui circule.

| Besoin                                   | Helm | Kustomize |
| ---------------------------------------- | ---- | --------- |
| Installer un logiciel tiers              | ✔︎    |           |
| Distribuer son application à d'autres    | ✔︎    |           |
| Quelques variations entre environnements |      | ✔︎         |
| Lire exactement ce qui sera déployé      |      | ✔︎         |
| Logique (conditions, boucles)            | ✔︎    |           |
| Historique et rollback intégrés          | ✔︎    | (via Git) |

Les deux se combinent : Kustomize peut **rendre un chart Helm** puis le patcher (`helmCharts:`), et les outils GitOps (Flux, Argo CD) comprennent les deux.

> [!TIP]
> Bonne pratique dans les deux cas : `kubectl diff` (ou `helm diff`) avant d'appliquer, et la sortie générée relue en revue de code.
