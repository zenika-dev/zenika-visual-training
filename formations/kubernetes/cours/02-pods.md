---
numero: 2
titre: Le pod
chapitre: Premiers pas et pods
resume: La plus petite unité de Kubernetes, son manifeste, ses conteneurs auxiliaires, ses labels et sa sécurité.
duree: 45 min
niveau: Débutant
scene: pods
---

## Un pod, des conteneurs

id: pod · type: notion · court: Le pod · apprendre: Ce qu'un pod partage entre ses conteneurs

Kubernetes ne lance jamais un conteneur seul : il lance un **pod**, une enveloppe qui contient un ou plusieurs conteneurs.

Les conteneurs d'un même pod :

- partagent la même **adresse IP** et se parlent en `localhost` (ici `proxy` → `app` sur le port 8080) ;
- peuvent partager des **volumes** ;
- sont toujours placés **ensemble sur le même nœud** et démarrés, arrêtés ensemble.

```bash
kubectl run web --image=nginx:1.27
kubectl get pods -o wide        # IP et nœud du pod
kubectl describe pod web        # détails et événements
```

> [!TIP]
> Un conteneur par pod est la règle. On n'en ajoute un second que s'il doit vivre et mourir avec le premier.

## Le manifeste

id: manifeste · type: notion · court: Manifeste · apprendre: Décrire un pod en YAML et l'appliquer
change: + Manifeste YAML | + kubectl apply

En pratique, on décrit les objets dans un **manifeste** YAML : `apiVersion`, `kind`, `metadata` (nom, labels) et `spec` (l'état désiré).

`kubectl apply -f` envoie le manifeste depuis le poste client au `kube-apiserver`. Celui-ci le valide, puis l’enregistre dans `etcd`, sur le plan de contrôle. Quand le pod est affecté à un nœud, son kubelet le démarre. On modifie le manifeste et on le réapplique pour mettre l’objet à jour.

```bash
kubectl run web --image=nginx --dry-run=client -o yaml > pod.yaml
kubectl apply -f pod.yaml
kubectl explain pod.spec.containers   # la documentation de chaque champ
kubectl delete -f pod.yaml
```

Champs à connaître : `image`, `imagePullPolicy` (`IfNotPresent`, `Always`), `command` et `args` (qui remplacent l'`ENTRYPOINT` et le `CMD` de l'image), `ports`.

> [!NOTE]
> Plusieurs objets peuvent vivre dans un même fichier, séparés par `---`.

## Le conteneur auxiliaire (sidecar)

id: sidecar · type: solution · court: Sidecar · apprendre: Le motif sidecar
change: + Conteneur log-shipper | + Volume partagé

L'application écrit ses journaux dans un fichier. Plutôt que de modifier son code, on ajoute un **second conteneur** dans le pod, qui lit ce fichier via un **volume partagé** et l'envoie vers la plateforme de logs.

Autres usages classiques : un proxy (TLS, maillage de services), un agent qui rafraîchit une configuration, un adaptateur de métriques.

Depuis Kubernetes 1.29, un sidecar se déclare comme un `initContainer` avec `restartPolicy: Always` : il démarre **avant** l'application et s'arrête **après** elle.

> [!TIP]
> Le sidecar ajoute une fonction sans toucher à l'image de l'application.

## Les conteneurs d'initialisation

id: init · type: solution · court: initContainers · apprendre: Préparer le pod avant l'application
change: + 2 initContainers | + Bouton « Base disponible »

Les **initContainers** s'exécutent **l'un après l'autre**, chacun jusqu'au bout, **avant** les conteneurs de l'application. Si l'un échoue, il est relancé.

Ici : le premier attend que la base réponde, le second lance les migrations. Tant qu'ils ne sont pas terminés, le pod affiche `Init:0/2`, puis `Init:1/2`.

Coupez la base pour voir le pod rester bloqué à l'initialisation.

```yaml
initContainers:
  - name: attend-db
    image: busybox
    command: ['sh', '-c', 'until nc -z db 5432; do sleep 2; done']
```

> [!TIP]
> Les initContainers gardent l'image de l'application légère : les outils de préparation n'y sont pas.

## Labels et sélecteurs

id: labels · type: notion · court: Labels · apprendre: Organiser et sélectionner avec les labels
change: + 6 pods étiquetés | + Boutons de sélection

Un **label** est une paire clé-valeur posée sur un objet : `app=web`, `env=prod`, `tier=front`. Il ne change rien au fonctionnement du pod : il sert à **sélectionner**.

Les sélecteurs sont partout : `kubectl`, Services, ReplicaSets, NetworkPolicies… Essayez `app=web,env=prod` : une coche marque les pods qui ont les deux labels. Les autres restent visibles en gris.

```bash
kubectl get pods --show-labels
kubectl get pods -l app=web,env=prod
kubectl get pods -l 'env in (prod,staging)'
kubectl label pod web-1 tier=front
```

Les **annotations** ressemblent aux labels mais ne servent pas à sélectionner : elles portent des informations pour les outils (auteur, configuration d'un ingress controller, hash d'un déploiement…).

> [!TIP]
> Les labels sont le ciment de Kubernetes : les objets se trouvent entre eux par sélecteur, jamais par nom.

## Les namespaces

id: namespaces · type: notion · court: Namespaces · apprendre: Isoler par namespace
change: + Namespaces dev, prod et kube-system

Un **namespace** découpe le cluster en espaces logiques : les noms y sont uniques, mais `web` peut exister à la fois dans `dev` et dans `prod`.

C'est aussi l'unité sur laquelle on pose des **droits** (RBAC), des **quotas** et des **règles réseau**.

```bash
kubectl get namespaces
kubectl create namespace dev
kubectl get pods -n kube-system
kubectl config set-context --current --namespace=dev
```

> [!WARNING]
> Un namespace n'est **pas** une frontière réseau : sans NetworkPolicy, les pods de `dev` peuvent joindre ceux de `prod`. Supprimer un namespace supprime tout ce qu'il contient.

## Le securityContext

id: securite · type: solution · court: Sécurité · apprendre: Durcir un pod avec le securityContext
change: + securityContext | ~ Tentatives d'intrusion bloquées

Par défaut, beaucoup d'images tournent en **root** avec un système de fichiers modifiable. Le `securityContext` réduit ce qu'un attaquant peut faire s'il prend la main sur le conteneur :

```yaml
securityContext:
  runAsNonRoot: true
  runAsUser: 1000
  readOnlyRootFilesystem: true
  allowPrivilegeEscalation: false
  capabilities:
    drop: ['ALL']
```

Pour enquêter sur un pod durci (sans shell ni outils), `kubectl debug` ajoute un conteneur éphémère :

```bash
kubectl logs web -c app --previous
kubectl debug -it web --image=busybox --target=app
```

> [!TIP]
> Non-root, système de fichiers en lecture seule, aucune capability : c'est la base de tout pod en production.
