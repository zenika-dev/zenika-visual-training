---
numero: 6
titre: SSO d’entreprise, auto-hébergement et choix d’architecture
chapitre: Identité fédérée
resume: Comparer Entra ID, Okta, Google et Keycloak, puis choisir une architecture selon le besoin.
duree: 30 min
niveau: Intermédiaire
scene: deploiement
---

## Un SSO de groupe gère aussi le cycle de vie des comptes

id: entreprise · type: cas · court: SSO d’entreprise · apprendre: Séparer connexion, attribution des accès et provisionnement

Une entreprise peut centraliser les connexions et l’authentification multifacteur avec un **IdP géré**, un fournisseur d’identité exploité par un prestataire. L’**annuaire d’entreprise** rassemble les comptes et les groupes, comme le compte de Camille et son appartenance à l’équipe RH. Les équipes s’appuient sur ces groupes pour attribuer l’accès aux applications.

- **Microsoft Entra ID** est un exemple de fournisseur d’identité qui permet d’intégrer des applications d’entreprise en OIDC ou en SAML. [Guide Microsoft Entra](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/what-is-single-sign-on)
- **Okta** propose des intégrations d’applications pour le SSO et des capacités de provisionnement pour les intégrations compatibles. [Guide Okta](https://developer.okta.com/docs/guides/create-an-app-integration/openidconnect/main/)
- **Google Workspace et Cloud Identity** peuvent participer à une fédération avec des applications ou un IdP tiers. Vérifiez le sens de la relation de confiance et le protocole proposé par l’intégration. Un bouton « Se connecter avec Google » associe une identité Google. Restreindre l’accès à une organisation exige aussi de vérifier la politique de domaine et d’affectation côté serveur. [Guide Google Workspace](https://knowledge.workspace.google.com/admin/apps/setting-up-sso) · [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)

Suivez **une arrivée** puis **un départ**. Le **provisionnement** consiste à créer, mettre à jour ou désactiver les comptes et les groupes dans les applications. **SCIM** est un moyen standard d’automatiser ces opérations, par exemple pour désactiver le compte de Camille dans un logiciel externe dès son départ. Le scénario suppose que le logiciel termine aussi ses sessions lorsqu’un compte est désactivé. [RFC 7644, SCIM](https://www.rfc-editor.org/rfc/rfc7644.html)

Un SaaS **multi-tenant** sert plusieurs organisations, chacune dans son espace séparé, ou _tenant_. Rattachez chaque connexion à la bonne organisation et aux fournisseurs d’identité qu’elle utilise. L’application applique ensuite ses propres droits.

## Opérer son propre fournisseur d’identité

id: autoheberge · type: compromis · court: Keycloak auto-hébergé · apprendre: Comparer contrôle de l’infrastructure et responsabilités d’exploitation

Une équipe peut héberger **Keycloak** sur son infrastructure pour centraliser les connexions. Keycloak peut consulter un annuaire existant, comme OpenLDAP ou Active Directory, au lieu de créer une seconde liste d’utilisateurs. **LDAP** est le protocole qui permet à Keycloak d’interroger cet annuaire.

Dans **Connecter un compte interne**, Keycloak utilise l’annuaire pour vérifier le compte et fournit à l’application une identité OIDC. L’application voit les endpoints OIDC de Keycloak. Elle continue à gérer sa session locale et ses droits métier.

Comparez **pendant une panne IdP**. Une nouvelle connexion échoue alors qu’une session applicative déjà ouverte peut fonctionner jusqu’à sa prochaine expiration ou sa prochaine vérification distante. Prévoyez TLS, une base durable, la rotation des clés, les sauvegardes testées, les mises à jour et la disponibilité du service. L’exploitation inclut aussi la surveillance et un accès d’administration de secours. [Administration de Keycloak](https://www.keycloak.org/docs/latest/server_admin/index.html) · [Keycloak en production](https://www.keycloak.org/server/configuration-production)

> [!TIP]
> Le choix géré ou auto-hébergé porte sur qui opère l’identité, les clés, la disponibilité et la reprise. Une application OIDC peut garder le même découpage dans les deux cas.

## Choisir pour un produit concret

id: choix · type: avous · court: Choix d’architecture · apprendre: Combiner identité, session et accès API selon les contraintes

Avant de lire chaque scénario, décidez qui doit révoquer l’accès, où se trouve l’état et quel service peut valider une requête pendant une panne de l’IdP.

1. **Intranet avec révocation immédiate.** Une session serveur, un identifiant opaque dans un cookie protégé et un contrôle de session sur chaque requête rendent la révocation individuelle observable dès que la suppression a été propagée. Le magasin partagé devient une dépendance.
2. **Suite d’apps et API distincte.** OIDC sert à établir l’identité et le SSO. Le backend pour le front (**BFF**) conserve les jetons et ouvre une session locale pour le navigateur. Il utilise un access token destiné à l’API métier. Chaque couche vérifie le justificatif qui lui est destiné.
3. **API consommée directement par des clients autonomes.** Un access token JWT de courte durée facilite la vérification locale par l’API. Si une révocation doit prendre effet avant l’expiration, prévoyez un mécanisme de consultation d’état, par exemple l’introspection avec une politique de cache adaptée.

> [!TIP]
> Posez trois questions pour chaque flux. Qui vérifie l’identité ? Qu’est-ce qui circule à la requête suivante ? À quel endroit coupe-t-on l’accès ?
