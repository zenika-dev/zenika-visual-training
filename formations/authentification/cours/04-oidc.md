---
numero: 4
titre: OpenID Connect, de la redirection à la session
chapitre: Identité fédérée
resume: Décomposer Authorization Code avec PKCE et attribuer chaque jeton au bon destinataire.
duree: 30 min
niveau: Intermédiaire
scene: oidc
---

## Rediriger le navigateur vers le fournisseur d’identité

id: redirection · type: notion · court: Canal navigateur · apprendre: Suivre les redirections et le retour du code

**OAuth 2.0** permet à un service d’accorder un accès limité à un autre, par exemple autoriser un calendrier à lire des événements. **OpenID Connect** (OIDC) reprend ce mécanisme pour connecter un utilisateur. Le service auprès duquel Camille prouve son identité s’appelle le **fournisseur d’identité** ou **IdP**. L’application indique qu’elle veut l’utiliser pour une connexion avec le scope `openid`.

Le diagramme **Connexion OIDC complète** va de la première requête au cookie de session. La réponse `302` indique où le navigateur doit ensuite se rendre. Camille se connecte chez l’IdP. Le navigateur revient alors vers une adresse de retour de l’application, le **callback**, avec un code temporaire et la valeur `state`.

- L’application crée **`state`** au départ et vérifie que la même valeur revient avec le code. Elle sait ainsi à quelle tentative de connexion correspond le retour.
- Elle crée aussi **`nonce`** et vérifie sa présence dans l’ID token, le jeton qui lui indique qui vient de se connecter.
- **PKCE** lie le code temporaire à un secret créé par l’application, le `code_verifier`. Au départ, l’application envoie une valeur calculée à partir du secret, le _challenge PKCE_. Elle ne présente le secret lui-même qu’au moment d’échanger le code contre des jetons.

Utilisez une URI de retour enregistrée exactement chez l’IdP et une bibliothèque OIDC qui gère ces vérifications. [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html) · [RFC 9700, recommandations OAuth 2.0](https://www.rfc-editor.org/rfc/rfc9700.html)

## Échanger le code entre serveurs

id: echange · type: notion · court: Canal serveur · apprendre: Comprendre PKCE, la validation de l’identité et le cookie local
change: + Échange direct entre le backend et l’IdP

Le diagramme **Échanger le code côté serveur** reprend la séquence à partir du callback. Le backend appelle `/token` avec le code et le `code_verifier`. Il prouve au passage son identité d’application auprès de l’IdP, par exemple avec un secret réservé au serveur. L’IdP vérifie le secret PKCE et marque le code comme utilisé, puis renvoie les jetons directement au backend.

Le backend valide l’ID token avec les clés publiques et les métadonnées de l’émetteur attendu. Il vérifie notamment la signature, `iss`, `aud`, `exp` et le `nonce` de la transaction. Il associe ensuite l’identité externe au compte local à partir du couple **`iss` et `sub`**, puis crée une session pour le navigateur.

Dans cette architecture, les jetons restent côté serveur. Le front reçoit un cookie de session applicative. Les notes du diagramme indiquent où chaque justificatif est conservé.

## Trois jetons, trois rôles

id: jetons · type: notion · court: Destinataires · apprendre: Utiliser le bon jeton sur chaque trajet

| Justificatif      | Destinataire                    | Usage                                                            |
| ----------------- | ------------------------------- | ---------------------------------------------------------------- |
| **ID token**      | Client OIDC                     | Vérifier le résultat de l’authentification                       |
| **Access token**  | API prévue par l’émetteur       | Accéder aux ressources selon les droits accordés                 |
| **Refresh token** | Endpoint `/token` de l’émetteur | Demander un nouvel access token si ce renouvellement est accordé |

Cliquez sur **Lire le profil via le backend**. Le cookie sert entre le navigateur et son backend. Le backend envoie l’access token à l’API. Comparez avec **Renouveler l’access token**, où l’échange reste entre le backend et l’IdP. Le scénario suppose que l’IdP a émis un refresh token et que la rotation est activée.

> [!TIP]
> La session web, l’ID token et l’access token ont chacun un cycle de vie. L’expiration de l’un ne termine pas automatiquement les deux autres.
