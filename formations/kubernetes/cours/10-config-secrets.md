---
numero: 10
titre: Configuration et secrets
chapitre: Configuration et secrets
resume: Variables d'environnement, ConfigMaps en variables et en fichiers, Secrets, redémarrage et secrets externes.
duree: 40 min
niveau: Débutant
scene: config-secrets
---

## Variables et ConfigMap

id: env · type: notion · court: ConfigMap · apprendre: Sortir la configuration de l'image

Une même image doit tourner en dev, en recette et en production : la configuration ne doit pas y être figée.

Première approche : des **variables d'environnement** dans le manifeste. Mieux : les regrouper dans une **ConfigMap**, objet clé-valeur partagé par plusieurs pods.

```bash
kubectl create configmap web-config --from-literal=LOG_LEVEL=info --from-literal=FEATURE_X=true
```

```yaml
containers:
  - name: web
    envFrom:
      - configMapRef: { name: web-config } # toutes les clés
    env:
      - name: LOG_LEVEL
        valueFrom:
          configMapKeyRef: { name: web-config, key: LOG_LEVEL }
```

> [!NOTE]
> Une ConfigMap est limitée à 1 Mio et doit exister avant le pod qui la référence (sinon `CreateContainerConfigError`).

## La ConfigMap en fichiers

id: fichiers · type: solution · court: En fichiers · apprendre: Monter une configuration comme un volume
change: + Volume configMap | + Bouton « Modifier la ConfigMap »

Pour un vrai fichier de configuration (`nginx.conf`, `application.yaml`), on monte la ConfigMap comme un **volume** : chaque clé devient un fichier.

```bash
kubectl create configmap nginx-conf --from-file=nginx.conf
```

```yaml
volumes:
  - name: conf
    configMap: { name: nginx-conf }
containers:
  - name: web
    volumeMounts:
      - { name: conf, mountPath: /etc/nginx/conf.d }
```

Modifiez la ConfigMap : après quelques dizaines de secondes, le kubelet **met à jour le fichier** dans le pod. Les **variables d'environnement**, elles, ne changent **jamais** dans un conteneur qui tourne.

> [!WARNING]
> Monté avec `subPath`, un fichier n'est plus mis à jour. Et l'application doit relire son fichier pour voir le changement.

## Appliquer un changement de configuration

id: rollout-config · type: compromis · court: Redémarrer · apprendre: Faire prendre en compte une nouvelle configuration
change: + Bouton « rollout restart »

Changer une ConfigMap ne redémarre **aucun** pod. Les variables d'environnement gardent l'ancienne valeur jusqu'au prochain démarrage. Deux façons d'appliquer proprement :

- `kubectl rollout restart deployment/web` : un rolling update qui recrée tous les pods ;
- mettre une **empreinte** de la configuration en annotation du modèle de pod : toute modification de la ConfigMap change le modèle, donc déclenche un rolling update. Helm (`checksum/config`) et Kustomize (`configMapGenerator`, qui suffixe le nom par un hash) le font pour vous.

> [!TIP]
> Une configuration versionnée avec son déploiement (nom suffixé par un hash) permet aussi le rollback de la configuration.

## Les Secrets

id: secrets · type: notion · court: Secrets · apprendre: Ce qu'un Secret protège, et ce qu'il ne protège pas
change: + Secret db-credentials

Le **Secret** s'utilise comme une ConfigMap (variables ou fichiers), pour les données sensibles : mots de passe, jetons, certificats TLS (`kubernetes.io/tls`), identifiants de registre (`kubernetes.io/dockerconfigjson`, via `imagePullSecrets`).

```bash
kubectl create secret generic db-credentials --from-literal=password='S3cr3t!'
kubectl get secret db-credentials -o jsonpath='{.data.password}' | base64 -d
```

Les valeurs sont encodées en **base64** : ce n'est **pas** du chiffrement. La protection vient d'ailleurs :

- le **RBAC**, qui limite qui peut lire les Secrets ;
- le **chiffrement au repos** d'etcd (`EncryptionConfiguration`, ou KMS) ;
- les montages en `tmpfs` : jamais écrits sur le disque du nœud.

> [!WARNING]
> Un Secret en YAML dans Git, c'est un mot de passe en clair dans Git. Jamais.

## Les secrets externes

id: secrets-externes · type: solution · court: Secrets externes · apprendre: Synchroniser des secrets depuis un coffre
change: + Coffre (Vault, cloud) | + External Secrets Operator

Les secrets vivent mieux dans un **coffre** dédié : HashiCorp Vault / OpenBao, AWS Secrets Manager, GCP Secret Manager, Azure Key Vault… Deux approches courantes :

- **External Secrets Operator** : un objet `ExternalSecret` décrit quoi lire dans le coffre ; l'opérateur crée et **rafraîchit** le Secret Kubernetes. Une rotation dans le coffre se propage seule.
- **Sealed Secrets** / **SOPS** : le secret est **chiffré** et peut alors être versionné dans Git ; il n'est déchiffré que dans le cluster.

```yaml
apiVersion: external-secrets.io/v1
kind: ExternalSecret
spec:
  refreshInterval: 1h
  secretStoreRef: { name: vault, kind: ClusterSecretStore }
  target: { name: db-credentials }
  data:
    - secretKey: password
      remoteRef: { key: prod/db, property: password }
```

> [!TIP]
> Avec GitOps, ces outils sont indispensables : Git décrit tout le cluster, sauf les valeurs des secrets.
