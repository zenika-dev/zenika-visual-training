---
numero: 13
titre: Gouvernance et sécurité
chapitre: Gouvernance
resume: RBAC, ServiceAccounts, NetworkPolicies, LimitRange et ResourceQuota, Pod Security et Kyverno.
duree: 50 min
niveau: Intermédiaire
scene: gouvernance
---

## RBAC : qui a le droit de faire quoi

id: rbac · type: notion · court: RBAC · apprendre: Rôles et liaisons de rôles

Chaque requête à l'api-server est **authentifiée** (certificat, jeton OIDC, ServiceAccount), puis **autorisée** par le **RBAC**.

- Un **Role** liste des verbes (`get`, `list`, `watch`, `create`, `update`, `delete`…) sur des ressources, **dans un namespace**.
- Un **RoleBinding** donne ce rôle à un utilisateur, un groupe ou un ServiceAccount.
- **ClusterRole** et **ClusterRoleBinding** font de même à l'échelle du cluster.

```yaml
kind: Role
metadata: { name: lecteur-pods, namespace: dev }
rules:
  - apiGroups: ['']
    resources: [pods, pods/log]
    verbs: [get, list, watch]
```

```bash
kubectl auth can-i delete pods -n dev --as alice
kubectl auth whoami
```

> [!TIP]
> Le RBAC n'a que des autorisations, jamais d'interdictions : tout ce qui n'est pas accordé est refusé.

## Les ServiceAccounts

id: serviceaccount · type: notion · court: ServiceAccount · apprendre: L'identité d'un pod face à l'API
change: + Pod qui appelle l'api-server

Les humains ont des comptes utilisateurs ; les **pods** ont des **ServiceAccounts**. Chaque pod en a un (`default` sinon), et le kubelet monte dans le conteneur un **jeton JWT** à durée limitée, renouvelé automatiquement :

```text
/var/run/secrets/kubernetes.io/serviceaccount/token
```

Un pod qui doit lister des ConfigMaps (un opérateur, un outil de CI) reçoit un ServiceAccount dédié, lié par RoleBinding au strict nécessaire.

```yaml
spec:
  serviceAccountName: lecteur-config
  automountServiceAccountToken: true # false pour les pods qui n'appellent pas l'API
```

> [!WARNING]
> Ne donnez jamais de droits au ServiceAccount `default` : tous les pods du namespace en hériteraient.

## Les NetworkPolicies

id: networkpolicy · type: solution · court: NetworkPolicy · apprendre: Cloisonner le trafic entre pods
change: + Câbles à brancher entre pods | + deny-all en option

Par défaut, **tout pod peut joindre tout pod**, tous namespaces confondus. Une **NetworkPolicy** sélectionne des pods et liste le trafic autorisé en entrée (`Ingress`) et/ou en sortie (`Egress`) ; tout le reste est bloqué pour ces pods.

```yaml
kind: NetworkPolicy
metadata: { name: back-depuis-front }
spec:
  podSelector: { matchLabels: { app: back } }
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector: { matchLabels: { app: front } }
      ports: [{ port: 8080 }]
```

La bonne pratique : une politique **« deny all »** par namespace, puis une politique par flux légitime.

Dans le schéma, au départ **tout passe**, même le pod compromis. Tirez un **câble** d'un pod à un autre (cliquez la source puis la cible, ou utilisez les boutons) : le pod visé n'accepte plus **que** les sources câblées, et la carte **NetworkPolicies** montre la règle. Les pods sans câble restent ouverts, jusqu'à ce que vous activiez `deny-all`.

> [!WARNING]
> Les NetworkPolicies sont appliquées par le plugin réseau (CNI) : Calico, Cilium… Avec un CNI qui ne les gère pas, elles existent mais **ne font rien**.

## LimitRange et ResourceQuota

id: quotas · type: notion · court: Quotas · apprendre: Encadrer la consommation d'un namespace
change: + ResourceQuota 4 CPU | + Bouton « Créer un pod »

Deux garde-fous par namespace :

- la **LimitRange** fixe des **valeurs par défaut** (requests et limits ajoutées aux conteneurs qui n'en ont pas) et des **bornes** par conteneur ;
- la **ResourceQuota** plafonne le **total** du namespace : CPU, mémoire, nombre de pods, de Services, de PVC…

```yaml
kind: ResourceQuota
metadata: { name: equipe-a, namespace: equipe-a }
spec:
  hard:
    requests.cpu: '4'
    requests.memory: 8Gi
    pods: '10'
```

Au-delà du quota, la création est **refusée** par l'api-server (`exceeded quota`). Avec un quota CPU, tout pod doit déclarer ses requests : la LimitRange les fournit par défaut.

> [!TIP]
> Un namespace par équipe, un quota par namespace : personne ne peut affamer le cluster.

## Pod Security et politiques

id: pod-security · type: notion · court: Pod Security · apprendre: Refuser les pods dangereux à l'admission
change: + Deux contrôles d'admission en série | + Pods à soumettre

Les **Pod Security Standards** définissent trois niveaux : `privileged` (tout permis), `baseline` (pas de privilèges évidents : pas de `hostPath`, pas de `privileged: true`), `restricted` (non-root, capabilities retirées…). On les applique par **label de namespace** :

```bash
kubectl label namespace prod pod-security.kubernetes.io/enforce=restricted
```

Pour des règles propres à l'entreprise (« images uniquement depuis notre registre », « label `team` obligatoire », « pas de tag `latest` »), un moteur de politiques comme **Kyverno** (ou OPA Gatekeeper) s'insère dans l'**admission** de l'api-server : il valide, refuse, voire corrige les manifestes.

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata: { name: registre-interne }
spec:
  rules:
    - name: images-internes
      match: { any: [{ resources: { kinds: [Pod] } }] }
      validate:
        failureAction: Enforce
        message: 'Images autorisées : registry.zenika.com uniquement'
        pattern:
          spec:
            containers:
              - image: 'registry.zenika.com/*'
```

Dans le schéma, **chaque** pod passe les deux contrôles, dans l'ordre : Pod Security (intégré à l'api-server), puis Kyverno (appelé en webhook). Le premier refus arrête tout et renvoie un `403` : `debug` et `outil` n'atteignent jamais Kyverno, `nginx` passe Pod Security mais pas Kyverno.

> [!TIP]
> Commencez en mode audit (`warn`, `Audit`) pour mesurer, puis passez en `enforce`.
