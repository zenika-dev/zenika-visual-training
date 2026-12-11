---
numero: 5
titre: SSO, fédération et déconnexion
chapitre: Identité fédérée
resume: Suivre une connexion réutilisée par deux applications et distinguer leurs sessions.
duree: 25 min
niveau: Intermédiaire
scene: sso
---

## Une connexion pour deux applications

id: reutilisation · type: notion · court: Session SSO · apprendre: Voir comment un IdP réutilise sa propre session

Le **Single Sign-On** (SSO) permet d’accéder à plusieurs applications après une authentification commune. Dans l’exemple, RH et Wiki délèguent la connexion au même IdP et ont chacun leur propre backend.

Dans **Ouvrir RH, puis Wiki**, lisez les échanges de haut en bas. Lors de la première visite, Camille s’authentifie auprès de l’IdP. RH reçoit son propre code et crée une session après l’échange serveur et la validation vus dans la leçon OIDC. Lors de l’ouverture du Wiki, le navigateur repasse par l’IdP, qui reconnaît son propre cookie et réutilise la connexion. Le Wiki reçoit un nouveau code et ouvre sa propre session. La scène résume les échanges serveur déjà vus dans la leçon précédente.

Les notes du navigateur montrent l’arrivée des trois cookies. Celui de l’IdP revient à son hôte. RH et Wiki ont leurs cookies locaux. L’IdP peut demander une nouvelle preuve si sa session a expiré ou si le Wiki exige un niveau d’authentification supérieur.

## Faire confiance à un autre domaine d’identité

id: federation · type: notion · court: OIDC et SAML · apprendre: Distinguer l’expérience SSO du protocole de fédération

La **fédération** établit une relation de confiance entre l’application et un fournisseur d’identité. Par exemple, un outil de gestion de projet hébergé par un prestataire (_SaaS_) accepte l’identité professionnelle de Camille. Le service vérifie quel fournisseur a attesté son identité et à quelle application cette preuve était destinée. Il applique ensuite ses propres permissions.

- **OIDC** utilise la couche d’identité d’OAuth 2.0. Dans le flux montré, un code revient par le navigateur et le serveur récupère un ID token JWT.
- **SAML 2.0** utilise une **assertion**, un document XML dans lequel le fournisseur atteste l’identité de Camille. Le navigateur remet ce document à l’application, qui vérifie sa signature, sa provenance, son destinataire et sa période de validité.

Essayez les deux parcours. Le choix dépend du protocole que l’application et le fournisseur savent intégrer, des règles de sécurité et de l’existant. [Microsoft Entra, OIDC et SAML](https://learn.microsoft.com/entra/identity/enterprise-apps/saml-vs-oidc-decision-guide)

## Déconnexion locale ou coordonnée

id: deconnexion · type: compromis · court: Déconnexion SSO · apprendre: Repérer les sessions qui survivent à une déconnexion

Cliquez sur **Se déconnecter de RH**. Le Wiki reste accessible grâce à sa propre session. Si Camille retourne sur RH, l’IdP peut même la reconnaitre de nouveau tant que sa session centrale est ouverte.

Comparez avec **Demander une déconnexion SSO**. Dans cette variante, RH demande la fin de la session centrale, puis l’IdP notifie le Wiki enregistré pour la déconnexion. Le Wiki invalide alors sa session côté serveur. Un cookie du Wiki encore présent dans le navigateur ne permet plus d’ouvrir cette session. [OpenID Connect, RP-Initiated Logout](https://openid.net/specs/openid-connect-rpinitiated-1_0.html)

> [!WARNING]
> Fermer la session centrale et fermer toutes les sessions locales sont des actions distinctes. La propagation dépend des protocoles et des intégrations. Testez le comportement réel de chaque application.
