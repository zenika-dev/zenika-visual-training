---
numero: 1
titre: L'architecture d'un cluster
chapitre: Contexte et architecture
resume: Du conteneur isolé au cluster qui se répare tout seul, en passant par le control plane et les nœuds.
duree: 30 min
niveau: Débutant
scene: architecture
---

## Des conteneurs sans chef d'orchestre

id: sans-orchestrateur · type: probleme · court: Sans orchestrateur · apprendre: Pourquoi un orchestrateur

Trois machines font tourner des conteneurs, lancés à la main ou par des scripts. Tant que tout va bien, ça marche.

Mais quand la **machine 2** tombe, ses conteneurs disparaissent avec elle. Personne ne le remarque, personne ne les relance ailleurs. Il faut qu'un humain s'en aperçoive, choisisse une autre machine et relance tout.

Ajoutez à ça les mises à jour, la répartition de charge, la mise à l'échelle : à la main, ça ne tient pas.

> [!WARNING]
> Lancer des conteneurs est facile. Les garder en vie sur un parc de machines qui tombent, c'est le vrai problème.

## Le control plane

id: control-plane · type: notion · court: Control plane · apprendre: Le rôle de chaque composant du control plane
change: + kube-apiserver, etcd, scheduler, controller-manager | + kubectl

Kubernetes ajoute un **cerveau** au-dessus des machines : le **control plane**.

- **kube-apiserver** est la seule porte d'entrée. `kubectl`, les nœuds et les autres composants ne parlent qu'à lui.
- **etcd** est la base clé-valeur où est rangé l'**état désiré** de tout le cluster. Seul l'api-server y écrit.
- Le **scheduler** surveille les pods sans nœud et choisit où les placer.
- Le **controller-manager** fait tourner des boucles de contrôle : il compare l'état désiré à l'état réel et corrige l'écart.

Observez : personne ne se parle directement, tout passe par l'api-server.

> [!TIP]
> On ne dit pas à Kubernetes **quoi faire**, on lui décrit **ce qu'on veut**. Les contrôleurs se chargent du reste, en boucle.

## Les nœuds de travail

id: workers · type: notion · court: Nœuds · apprendre: Le rôle du kubelet sur chaque nœud
change: + kubelet sur chaque nœud | ~ Les machines deviennent des nœuds

Chaque machine devient un **nœud** (_node_). Sur chacun tourne un agent, le **kubelet** :

- il demande à l'api-server quels pods il doit faire tourner ;
- il les démarre via le **container runtime** (containerd, CRI-O) ;
- il remonte régulièrement leur état et un **battement de cœur** (les petits paquets gris).

Un troisième composant, **kube-proxy**, programme le réseau du nœud pour que les Services fonctionnent. On le retrouvera avec les Services.

> [!NOTE]
> Le kubelet ne démarre que les pods que l'api-server lui a attribués. Il ne décide jamais seul de l'endroit où tourne un pod.

## De kubectl apply au pod Running

id: apply · type: solution · court: kubectl apply · apprendre: Le parcours d'un pod, de la commande au conteneur
change: + Carte kubectl get pods | + Bouton « Créer un pod »

Suivons un pod de bout en bout, en cliquant sur **Créer un pod** :

1. `kubectl apply` envoie le manifeste à l'**api-server**, qui l'enregistre dans **etcd**. Le pod est **Pending** : il n'a pas de nœud.
2. Le **scheduler** le voit, choisit le nœud le moins chargé et écrit ce choix (le _binding_) via l'api-server.
3. Le **kubelet** du nœud choisi voit qu'un pod lui est attribué : il tire l'image et crée le conteneur (**ContainerCreating**).
4. Le conteneur démarre, le kubelet remonte l'état **Running**.

```bash
kubectl apply -f pod.yaml
kubectl get pods -o wide --watch
```

> [!TIP]
> Chaque étape est un composant qui observe l'api-server et réagit à un changement. Aucun ne donne d'ordre direct à un autre.

## Un nœud tombe

id: panne-noeud · type: panne · court: Panne de nœud · apprendre: Comment le cluster se répare seul
change: ~ node-2 s'arrête | + Remplacement automatique des pods

Les pods tournent sur trois nœuds. Soudain, **node-2** s'arrête : ses battements de cœur n'arrivent plus.

Au bout d'un délai de grâce, le **controller-manager** marque le nœud **NotReady**. L'état désiré dit « 6 pods », l'état réel n'en compte plus que 4 : il en crée 2 nouveaux, que le scheduler place sur les nœuds restants.

Personne n'est intervenu. Redémarrez node-2 : il revient vide, prêt à recevoir les prochains pods.

> [!IMPORTANT]
> Ce remplacement automatique ne vaut que pour des pods gérés par un contrôleur (ReplicaSet, Deployment, StatefulSet…). Un pod créé seul, à la main, n'est **pas** recréé.

## Récapitulatif

id: recap · type: recap · court: Récap

| Composant          | Où            | Rôle                                                    |
| ------------------ | ------------- | ------------------------------------------------------- |
| kube-apiserver     | control plane | Porte d'entrée unique, valide et enregistre             |
| etcd               | control plane | Stocke l'état désiré du cluster                         |
| scheduler          | control plane | Choisit un nœud pour chaque pod Pending                 |
| controller-manager | control plane | Boucles de contrôle : ramène l'état réel vers le désiré |
| kubelet            | chaque nœud   | Démarre les pods attribués, remonte leur état           |
| kube-proxy         | chaque nœud   | Programme le réseau pour les Services                   |

> [!TIP]
> Kubernetes est une collection de boucles de contrôle autour d'une base de données. Retenir ça, c'est comprendre tout le reste.
