/* Fiches ouvertes au clic sur les éléments des scènes Kubernetes. L'ordre compte : la première fiche dont un motif correspond l'emporte. */
import { defineGlossaire } from '~/utils/glossary';

export default defineGlossaire({
  controlPlane: {
    titre: 'Control plane',
    texte:
      'Le « cerveau » du cluster : **kube-apiserver**, **etcd**, **scheduler** et **controller-manager**. Il décide où tournent les pods et surveille que tout correspond à ce qui est demandé. Il ne fait tourner aucune application.',
    motifs: [/^control plane$/i, /^pad-cp$/],
    lecon: 'architecture',
  },
  apiServer: {
    titre: 'kube-apiserver',
    texte:
      'La porte d’entrée unique du cluster. `kubectl`, le scheduler, les contrôleurs et les kubelets ne se parlent jamais directement : tout passe par lui. Il vérifie les droits, valide les objets et les enregistre dans **etcd**.',
    motifs: [/^kube-apiserver$/i],
    lecon: 'architecture',
  },
  etcd: {
    titre: 'etcd',
    texte:
      'La base clé/valeur qui contient **l’état voulu du cluster** : chaque pod, Service, Secret… Seul le kube-apiserver y lit et écrit. Perdre etcd sans sauvegarde, c’est perdre la description du cluster.',
    motifs: [/^etcd$/i],
    lecon: 'architecture',
  },
  scheduler: {
    titre: 'kube-scheduler',
    texte:
      'Choisit **sur quel nœud** placer chaque nouveau pod. Il écarte les nœuds qui ne conviennent pas (CPU, mémoire, taints, affinités), note les autres, puis écrit son choix dans le pod. Il ne démarre rien lui-même.',
    motifs: [/^(kube-)?scheduler$/i],
    lecon: 'scheduler',
  },
  controllerManager: {
    titre: 'kube-controller-manager',
    texte:
      'Fait tourner les **contrôleurs** : des boucles qui comparent l’état voulu (3 réplicas) à l’état réel (2 pods) et corrigent l’écart, par exemple en créant un pod. C’est lui qui « répare » le cluster.',
    motifs: [/^(kube-)?controller-manager$/i, /^contr[ôo]leur$/i],
    lecon: 'controleurs',
  },
  kubelet: {
    titre: 'kubelet',
    texte:
      'L’agent installé sur **chaque nœud**. Il lit les pods qui lui sont attribués, demande au runtime de démarrer les conteneurs, lance les sondes et remonte l’état du nœud au kube-apiserver.',
    motifs: [/^kubelets?$/i],
    lecon: 'architecture',
  },
  kubeProxy: {
    titre: 'kube-proxy',
    texte:
      'Programme le réseau de chaque nœud pour qu’une connexion vers l’IP d’un **Service** arrive sur l’un de ses pods. Il ne transporte pas le trafic : il écrit les règles (iptables, IPVS).',
    motifs: [/^kube-proxy$/i],
    lecon: 'services',
  },
  kubectl: {
    titre: 'kubectl',
    texte:
      'L’outil en ligne de commande pour parler au cluster. Chaque commande devient une requête HTTP vers le **kube-apiserver** : `kubectl apply -f pod.yaml` envoie le manifeste, l’API l’enregistre.',
    motifs: [/^kubectl$/i],
    lecon: 'pods',
  },
  node: {
    titre: 'Nœud',
    texte:
      'Une machine (virtuelle ou physique) qui fait tourner des pods. Chaque nœud a un **kubelet**, un runtime de conteneurs et kube-proxy. Le scheduler répartit les pods entre les nœuds.',
    motifs: [/^node-\d/i, /^machine \d/i, /^n\d$/],
    lecon: 'architecture',
  },
  namespace: {
    titre: 'Namespace',
    texte:
      'Un espace de noms qui découpe le cluster par équipe ou par environnement. Les noms d’objets y sont uniques, et on y attache des droits (RBAC), des quotas et des règles réseau.',
    motifs: [/^namespace /i],
    lecon: 'pods',
  },
  service: {
    titre: 'Service',
    texte:
      'Une **adresse stable** devant un groupe de pods choisis par leurs labels. Les pods meurent et changent d’IP ; le Service garde le même nom DNS et répartit les connexions entre les pods prêts.',
    motifs: [/^Service( |$)/],
    lecon: 'services',
  },
  ingress: {
    titre: 'Ingress / Gateway',
    texte:
      'Fait entrer le trafic HTTP de l’extérieur et le route **par nom d’hôte et par chemin** vers les Services. La Gateway API (`Gateway`, `HTTPRoute`) remplace progressivement l’Ingress.',
    motifs: [/^ingress$/i, /^Gateway /, /^HTTPRoute /],
    lecon: 'services',
  },
  coreDns: {
    titre: 'CoreDNS',
    texte:
      'Le DNS du cluster. Il traduit `web.prod.svc.cluster.local` en adresse du Service `web` : c’est ce qui permet aux pods de se trouver par leur nom.',
    motifs: [/^coredns$/i],
    lecon: 'services',
  },
  loadBalancer: {
    titre: 'Load balancer',
    texte:
      'Un répartiteur fourni par le cloud, avec une IP publique, devant un Service de type `LoadBalancer`. Il envoie le trafic externe vers les nœuds du cluster.',
    motifs: [/^load balancer$/i, /^LB \d/],
    lecon: 'services',
  },
  deployment: {
    titre: 'Deployment',
    texte:
      'Décrit une application sans état : son image et son nombre de réplicas. À chaque nouvelle version, il crée un nouveau **ReplicaSet** et bascule les pods progressivement (rolling update).',
    motifs: [/^Deployment/],
    lecon: 'deploiements',
  },
  replicaSet: {
    titre: 'ReplicaSet',
    texte:
      'Garantit qu’un nombre précis de pods identiques tourne en permanence : un pod meurt, il en recrée un. On ne le manipule presque jamais directement : le Deployment s’en charge.',
    motifs: [/^ReplicaSet/],
    lecon: 'controleurs',
  },
  daemonSet: {
    titre: 'DaemonSet',
    texte:
      'Fait tourner **un pod sur chaque nœud** (ou sur une sélection de nœuds). Idéal pour les agents : collecte de logs, monitoring, réseau.',
    motifs: [/^DaemonSet/],
    lecon: 'controleurs',
  },
  job: {
    titre: 'Job et CronJob',
    texte:
      'Un **Job** lance des pods jusqu’à ce qu’une tâche se termine avec succès (un import, une migration). Un **CronJob** crée un Job selon un planning, comme une sauvegarde chaque nuit.',
    motifs: [/^Job /, /^CronJob /],
    lecon: 'controleurs',
  },
  statefulSet: {
    titre: 'StatefulSet',
    texte:
      'Pour les applications avec état (bases de données, Kafka) : chaque pod garde un **nom stable** (`db-0`, `db-1`) et **son propre volume**, même s’il est recréé sur un autre nœud.',
    motifs: [/^StatefulSet/],
    lecon: 'statefulsets',
  },
  configMap: {
    titre: 'ConfigMap',
    texte:
      'De la configuration non sensible (variables, fichiers) stockée dans le cluster et injectée dans les pods, en variables d’environnement ou en fichiers montés.',
    motifs: [/^ConfigMap/, /-config$/],
    lecon: 'config-secrets',
  },
  secret: {
    titre: 'Secret',
    texte:
      'Comme une ConfigMap, pour les données sensibles (mots de passe, jetons, certificats). Attention : par défaut, les Secrets sont seulement encodés en base64, pas chiffrés.',
    motifs: [/^Secret$/, /-credentials$/],
    lecon: 'config-secrets',
  },
  externalSecrets: {
    titre: 'External Secrets Operator',
    texte:
      'Recopie automatiquement des secrets depuis un coffre externe (Vault, AWS Secrets Manager…) vers des Secrets Kubernetes, et les tient à jour.',
    motifs: [/^ESO$/, /^coffre$/i],
    lecon: 'config-secrets',
  },
  pvc: {
    titre: 'PersistentVolumeClaim (PVC)',
    texte:
      'La **demande de stockage** d’un pod : « 10 Gi en lecture-écriture ». Kubernetes la relie à un PersistentVolume. Le pod ne connaît que sa PVC, pas le disque réel.',
    motifs: [/^PVC$/, /^data-db-\d/],
    lecon: 'stockage',
  },
  pv: {
    titre: 'PersistentVolume (PV)',
    texte:
      'Un **disque réel** (disque cloud, NFS…) mis à disposition du cluster. Il survit aux pods : les données restent quand le pod est supprimé.',
    motifs: [/^PV$/],
    lecon: 'stockage',
  },
  storageClass: {
    titre: 'StorageClass et CSI',
    texte:
      'Une **StorageClass** décrit un type de disque (SSD, réplication…). Quand une PVC la demande, le pilote **CSI** crée le disque automatiquement chez le fournisseur.',
    motifs: [/^StorageClass$/, /^CSI$/],
    lecon: 'stockage',
  },
  emptyDir: {
    titre: 'Volume emptyDir',
    texte:
      'Un dossier vide créé avec le pod et partagé entre ses conteneurs. Il disparaît avec le pod : pratique pour un cache ou des fichiers temporaires.',
    motifs: [/^emptyDir$/i, /^vol$/],
    lecon: 'pods',
  },
  sidecar: {
    titre: 'Conteneur sidecar',
    texte:
      'Un conteneur auxiliaire dans le même pod que l’application : il partage son réseau et ses volumes pour lui ajouter une fonction (envoyer les logs, servir de proxy…).',
    motifs: [/^sidecar$/i, /^log-shipper$/i, /^proxy$/i],
    lecon: 'pods',
  },
  rbac: {
    titre: 'RBAC',
    texte:
      'Les droits dans le cluster. Un **Role** liste des actions permises (lire les pods, créer des Deployments) ; un **RoleBinding** les accorde à un utilisateur ou à un compte de service.',
    motifs: [/^RBAC$/, /^RoleBinding/, /^Role$/],
    lecon: 'gouvernance',
  },
  admission: {
    titre: 'Contrôle d’admission',
    texte:
      'Des règles appliquées par le kube-apiserver avant d’enregistrer un objet : **Pod Security** refuse les pods trop privilégiés, **Kyverno** applique les règles maison (labels obligatoires, images autorisées…).',
    motifs: [/^Pod Security$/, /^Kyverno$/, /^mutation$/, /^validation$/],
    lecon: 'gouvernance',
  },
  hpa: {
    titre: 'HorizontalPodAutoscaler (HPA)',
    texte:
      'Ajuste **le nombre de pods** d’un Deployment selon une métrique, souvent le CPU : au-dessus de la cible, il ajoute des pods ; en dessous, il en retire.',
    motifs: [/^HPA/],
    lecon: 'autoscaling',
  },
  metricsServer: {
    titre: 'metrics-server',
    texte:
      'Collecte régulièrement le CPU et la mémoire de **chaque pod**, mesurés par le kubelet de chaque nœud, et les expose dans l’API `metrics.k8s.io`. Le HPA y lit la consommation de tous les pods et en fait la **moyenne** ; c’est aussi ce qu’affiche `kubectl top`.',
    motifs: [/^metrics-server$/, /^metrics$/],
    lecon: 'autoscaling',
  },
  vpa: {
    titre: 'VerticalPodAutoscaler (VPA)',
    texte:
      'Ajuste **les requests CPU et mémoire** des pods d’après leur consommation réelle. Le *recommender* calcule les valeurs, l’*updater* recrée les pods pour les appliquer.',
    motifs: [/^recommender$/, /^updater$/],
    lecon: 'autoscaling',
  },
  clusterAutoscaler: {
    titre: 'Cluster Autoscaler',
    texte:
      'Ajoute des **nœuds** quand des pods ne trouvent pas de place, et retire les nœuds sous-utilisés. Il commande les machines au fournisseur cloud.',
    motifs: [/^autoscaler$/i, /^cloud$/i],
    lecon: 'autoscaling',
  },
  keda: {
    titre: 'KEDA',
    texte:
      'Fait varier le nombre de pods selon une source d’événements : le lag d’un topic Kafka, la longueur d’une file… et peut descendre à **zéro pod** quand il n’y a rien à traiter.',
    motifs: [/^KEDA$/],
    lecon: 'keda',
  },
  operator: {
    titre: 'Opérateur',
    texte:
      'Un contrôleur spécialisé qui sait exploiter une application précise (PostgreSQL, Kafka) : il crée les pods, gère les sauvegardes, les bascules et les mises à jour à partir d’une ressource personnalisée.',
    motifs: [/^op[ée]rateur$/i],
    lecon: 'operateurs',
  },
  helm: {
    titre: 'Helm',
    texte:
      'Un gestionnaire de paquets : un **chart** est un modèle de manifestes, rempli avec un fichier `values.yaml` par environnement. `helm upgrade` installe ou met à jour l’ensemble.',
    motifs: [/^helm$/i],
    lecon: 'helm-kustomize',
  },
  kustomize: {
    titre: 'Kustomize',
    texte:
      'Personnalise des manifestes **sans modèle** : une base commune, puis des *overlays* par environnement qui modifient seulement ce qui change (réplicas, image…).',
    motifs: [/^kustomize$/i],
    lecon: 'helm-kustomize',
  },
  gitops: {
    titre: 'GitOps (Flux, Argo CD)',
    texte:
      'Le dépôt Git est la source de vérité : un agent dans le cluster (**Flux** ou **Argo CD**) compare en continu le cluster au dépôt et applique les différences.',
    motifs: [/^Flux/, /^Argo CD$/, /^Git$/],
    lecon: 'gitops',
  },
  cnpg: {
    titre: 'CloudNativePG',
    texte:
      'Un opérateur PostgreSQL : il crée un primaire et des réplicas, deux Services (`-rw` vers le primaire, `-ro` vers les réplicas), et gère sauvegardes et bascules automatiques.',
    motifs: [/^pg-(rw|ro)$/, /^pg-\d/],
    lecon: 'cloudnativepg',
  },
  strimzi: {
    titre: 'Strimzi',
    texte:
      'Un opérateur Kafka. Le **Cluster Operator** crée les brokers à partir de ressources `Kafka` et `KafkaNodePool` ; les opérateurs **Topic** et **User** gèrent topics et utilisateurs ; **Cruise Control** rééquilibre les partitions.',
    motifs: [/Operator$/, /^KafkaNodePool/, /^Cruise Control$/, /^KafkaConnect$/, /^broker \d/],
    lecon: 'strimzi',
  },
  pod: {
    titre: 'Pod',
    texte:
      'La plus petite unité déployée : un ou plusieurs conteneurs qui partagent **une IP** et des volumes. Un pod est jetable : s’il meurt, un contrôleur en crée un nouveau, avec une autre IP.',
    motifs: [
      /^pod /i,
      /^pods?$/i,
      /^(p\d+|p\d+-r\d+|pod-\d+|rs\d+-p\d+|[a-z]+(-[a-z]+)*-p\d+)$/,
      /^(web|api|db|shop|front|back|dev|prod|recette)-(v?\d+)$/,
    ],
    types: ['block'],
    lecon: 'pods',
  },
});
