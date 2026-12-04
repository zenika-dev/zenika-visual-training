---
numero: 9
titre: Services et réseau
chapitre: Services et exposition
resume: ClusterIP et endpoints, DNS, readiness, NodePort et LoadBalancer, Ingress et Gateway API.
duree: 50 min
niveau: Intermédiaire
scene: services
---

## Le Service ClusterIP

id: clusterip · type: notion · court: ClusterIP · apprendre: Une adresse stable devant des pods éphémères

Les pods naissent et meurent, leurs IP changent. Un client ne peut pas les viser directement.

Le **Service** donne une **adresse stable** (une ClusterIP virtuelle et un nom) devant un groupe de pods choisis par **sélecteur**. Il répartit les connexions entre eux.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector: { app: web }
  ports:
    - port: 80 # port du Service
      targetPort: 8080 # port du conteneur
```

La liste des pods derrière le Service, ce sont ses **endpoints** (objets `EndpointSlice`), tenus à jour en continu : un pod remplacé, et la liste suit.

```bash
kubectl get endpointslices -l kubernetes.io/service-name=web
kubectl port-forward svc/web 8080:80   # accès local pour déboguer
```

> [!TIP]
> Le Service est l'abstraction réseau de base : on parle toujours à un Service, jamais à un pod.

## DNS et kube-proxy

id: dns · type: notion · court: DNS · apprendre: Trouver un Service par son nom
change: + CoreDNS | + kube-proxy sur chaque nœud

Chaque Service a un nom DNS, résolu par **CoreDNS** : `web` dans le même namespace, `web.prod` depuis un autre, `web.prod.svc.cluster.local` en entier.

L'adresse du Service n'existe sur aucune machine. Sur chaque nœud, **kube-proxy** programme des règles (iptables, IPVS, ou eBPF avec certains CNI comme Cilium) qui interceptent le trafic vers la ClusterIP et le redirigent vers un pod des endpoints.

```bash
kubectl run -it --rm test --image=busybox -- nslookup web.prod
```

> [!NOTE]
> Les variables d'environnement `WEB_SERVICE_HOST` existent aussi, mais seulement pour les Services créés avant le pod. Préférez le DNS.

## La readinessProbe

id: readiness · type: solution · court: Readiness · apprendre: Retirer un pod du trafic sans le redémarrer
change: + readinessProbe | + Bouton « Surcharger web-2 »

Un pod peut être vivant mais **pas prêt** : il démarre, il recharge un cache, il a perdu sa base. La **readinessProbe** le dit à Kubernetes : tant qu'elle échoue, le pod est **retiré des endpoints**. Il ne reçoit plus de trafic, mais il n'est **pas redémarré**.

```yaml
readinessProbe:
  httpGet: { path: /ready, port: 8080 }
  periodSeconds: 5
  failureThreshold: 2
```

| Sonde     | En cas d'échec                        |
| --------- | ------------------------------------- |
| liveness  | le conteneur est **redémarré**        |
| readiness | le pod est **retiré** des endpoints   |
| startup   | les deux autres attendent sa réussite |

> [!TIP]
> La readiness peut vérifier les dépendances indispensables ; la liveness, jamais.

## NodePort et LoadBalancer

id: exposition · type: notion · court: NodePort et LB · apprendre: Exposer un Service hors du cluster
change: + Client externe | + Load balancer du cloud

Un Service ClusterIP n'est joignable que **depuis le cluster**. Pour l'extérieur :

- **NodePort** : chaque nœud ouvre le même port (30000 à 32767) et le redirige vers le Service. Simple, mais il faut connaître les IP des nœuds.
- **LoadBalancer** : en plus, le cloud (ou MetalLB sur site) crée un **load balancer** avec une IP publique, qui répartit vers les NodePorts.

```yaml
spec:
  type: LoadBalancer
  selector: { app: web }
  ports: [{ port: 80, targetPort: 8080 }]
```

> [!WARNING]
> Un LoadBalancer par Service, c'est une IP publique et une facture par application. D'où l'Ingress.

## L'Ingress

id: ingress · type: notion · court: Ingress · apprendre: Router le HTTP par nom d'hôte et chemin
change: + Ingress controller | + Services shop et api

Un **Ingress controller** (NGINX, Traefik, HAProxy…) tourne dans le cluster derrière **un seul** LoadBalancer. Les objets **Ingress** lui décrivent le routage HTTP : par **hôte** et par **chemin**, avec la terminaison **TLS**.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: boutique
spec:
  ingressClassName: nginx
  tls:
    - hosts: [shop.example.com]
      secretName: shop-tls
  rules:
    - host: shop.example.com
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend: { service: { name: api, port: { number: 80 } } }
          - path: /
            pathType: Prefix
            backend: { service: { name: shop, port: { number: 80 } } }
```

> [!TIP]
> Avec **cert-manager**, les certificats Let's Encrypt du `secretName` sont demandés et renouvelés automatiquement.

## La Gateway API

id: gateway · type: notion · court: Gateway API · apprendre: Le successeur de l'Ingress
change: + Gateway | + HTTPRoute avec poids

L'Ingress a vite montré ses limites : beaucoup de fonctions passent par des **annotations** propres à chaque contrôleur, et un seul objet mélange le travail de l'équipe plateforme et celui des développeurs.

La **Gateway API** sépare les rôles :

- `GatewayClass` : l'implémentation (fournisseur) ;
- `Gateway` : le point d'entrée, ses ports et certificats (équipe plateforme) ;
- `HTTPRoute` : le routage d'une application (équipe produit).

Elle sait nativement répartir par **poids**, router sur les en-têtes, réécrire les URL :

```yaml
kind: HTTPRoute
spec:
  parentRefs: [{ name: public }]
  hostnames: [shop.example.com]
  rules:
    - backendRefs:
        - { name: shop-v1, port: 80, weight: 90 }
        - { name: shop-v2, port: 80, weight: 10 }
```

> [!NOTE]
> Le projet ingress-nginx a été arrêté en 2026. Pour un nouveau cluster, partez sur la Gateway API.
