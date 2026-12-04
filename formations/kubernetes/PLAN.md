# Kubernetes en mouvement : plan du cours

Ce plan suit les slides Zenika « Kubernetes user » et y ajoute des chapitres absents du support (marqués ★) ainsi que deux parties « En pratique » sur des opérateurs (CloudNativePG et Strimzi).

Chaque leçon est un fichier `cours/NN-slug.md` associé à une scène animée `scenes/slug.ts`. Les scènes partagent les outils de `scenes/lib/board.ts` (plateau, nœuds, pods, trafic) et `scenes/lib/cluster.ts`.

| État | Signification  |
| ---- | -------------- |
| ✅   | écrite, animée |
| 📝   | à écrire       |

## Cours

| #   | Leçon                           | Contenu                                                                                                           | État |
| --- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---- |
| 01  | L'architecture d'un cluster     | Sans orchestrateur · control plane · nœuds et kubelet · de `kubectl apply` au pod Running · panne de nœud · récap | ✅   |
| 02  | Le pod                          | Manifeste · sidecar · initContainers · labels et sélecteurs · namespaces · SecurityContext                        | ✅   |
| 03  | Cycle de vie et sondes          | Phases · CrashLoopBackOff · liveness · startup · bien choisir ses sondes                                          | ✅   |
| 04  | Ressources et QoS ★             | requests · limite mémoire et OOMKilled · limite CPU et throttling · classes QoS · éviction                        | ✅   |
| 05  | Le scheduler en action ★        | Filtrage et score · affinité · taints et tolérances · répartition (topologySpread) · PriorityClass                | ✅   |
| 06  | Contrôleurs et réconciliation   | Boucle de contrôle · ReplicaSet · sélecteurs · DaemonSet · Job · CronJob                                          | ✅   |
| 07  | Déployer sans coupure           | Deployment · rolling update · Recreate · rollback · canary                                                        | ✅   |
| 08  | Arrêt propre et disponibilité ★ | SIGTERM et preStop · séquence d'arrêt · PodDisruptionBudget · drain d'un nœud                                     | ✅   |
| 09  | Services et réseau              | ClusterIP · DNS · readiness · NodePort et LoadBalancer · Ingress · Gateway API                                    | ✅   |
| 10  | Configuration et secrets        | Variables · fichiers · redéployer après un changement · Secrets · ★ secrets externes                              | ✅   |
| 11  | Volumes et stockage             | Système de fichiers éphémère · emptyDir · hostPath · PV et PVC · StorageClass                                     | ✅   |
| 12  | StatefulSets                    | Identité stable · Service headless · volumeClaimTemplates · mise à jour ordonnée                                  | ✅   |
| 13  | Gouvernance et sécurité         | RBAC · ServiceAccount · NetworkPolicy · quotas · ★ Pod Security et Kyverno                                        | ✅   |
| 14  | Autoscaling                     | HPA · stabilisation · VPA · Cluster Autoscaler                                                                    | ✅   |
| 15  | KEDA ★                          | Limites du HPA CPU · ScaledObject sur le lag Kafka · scale à zéro · ScaledJob                                     | ✅   |
| 16  | CRD et opérateurs               | CRD · pattern opérateur · réconciliation · chemin d'admission                                                     | ✅   |
| 17  | Helm et Kustomize               | Copier-coller · Helm · Kustomize · choisir                                                                        | ✅   |
| 18  | GitOps avec Flux et Argo CD ★   | Push ou pull · Flux · dérive corrigée · promotion entre environnements · Argo CD en comparaison                   | ✅   |

## En pratique

| #   | Leçon                         | Contenu                                                                                                                                    | État |
| --- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| 19  | PostgreSQL avec CloudNativePG | Ressource `Cluster` · réplication et lectures · bascule automatique · sauvegardes et PITR · mise à jour sans coupure                       | ✅   |
| 20  | Kafka avec Strimzi            | Opérateurs, KafkaNodePool et KRaft · KafkaTopic et KafkaUser · rolling update qui respecte les ISR · Cruise Control · clients et listeners | ✅   |

## Pourquoi ces ajouts

- **Placement et disponibilité (05, 08)** : les questions les plus fréquentes en production (« pourquoi mon pod est Pending ? », « pourquoi le drain bloque ? ») et absentes du support.
- **QoS, OOMKilled et arrêt propre (03, 04)** : la cause de la plupart des redémarrages inexpliqués et des coupures pendant les déploiements.
- **GitOps (Flux, Argo CD), KEDA, Kyverno** : l'écosystème qu'un utilisateur rencontre dès le premier vrai cluster.
- **CloudNativePG et Strimzi** : montrent le pattern opérateur sur deux cas concrets, et font le pont avec la formation Kafka.
