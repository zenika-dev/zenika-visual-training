---
numero: 2
titre: Sessions serveur et cookies sécurisés
chapitre: Authentification et sessions web
resume: Suivre la création d’une session, les règles du navigateur et l’effet d’une révocation.
duree: 25 min
niveau: Débutant
scene: sessions
---

## Du formulaire de connexion à la session

id: session · type: notion · court: Session stateful · apprendre: Localiser l’identité et le cookie de session

Une **session** permet à l’application de reconnaître Camille entre deux requêtes. Dans ce modèle, le backend conserve une fiche de session dans un **magasin de sessions**, par exemple une base de données ou Redis. Cette fiche relie un identifiant à Camille et à une date d’expiration. Dans le schéma, `s42` abrège l’identifiant imprévisible utilisé en production. La bibliothèque de session renouvelle cet identifiant à la connexion et quand les droits de Camille augmentent.

Dans **Se connecter puis consulter deux pages**, suivez le même identifiant de part et d’autre de la séparation entre navigateur et serveur.
Ouvrez **Authentification initiale** pour voir les échanges qui précèdent la création de la session.

1. **Vérifier le mot de passe.** Le navigateur envoie l’e-mail et le mot de passe saisi par HTTPS. Le backend cherche Camille par e-mail dans la **base des comptes** et récupère l’empreinte du mot de passe et son sel, la valeur aléatoire utilisée pour la calculer. Avec Argon2id, il calcule l’empreinte du mot de passe saisi en réutilisant le sel et les paramètres enregistrés, puis compare les deux valeurs. HTTPS chiffre le trajet et Argon2id produit l’empreinte à comparer côté serveur. [OWASP, stockage des mots de passe](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#argon2id)
2. **Ouvrir la session.** Une fois le mot de passe validé, le backend enregistre `s42 → Camille` dans le **magasin de sessions** et répond avec `Set-Cookie: __Host-sid=s42`. Le navigateur stocke le cookie, qui contient l’identifiant `s42`.
3. **Reconnaître les requêtes suivantes.** Quand Camille ouvre son profil puis ses préférences, le navigateur ajoute automatiquement `Cookie: __Host-sid=s42` aux deux requêtes. Le backend lit cet identifiant et retrouve la session dans le magasin de sessions. [MDN, fonctionnement des cookies HTTP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies)

> [!TIP]
> **Cookie dans le navigateur, session dans le backend.** Le navigateur renvoie automatiquement le cookie sur chaque requête qui respecte ses règles d’envoi, par exemple vers le bon site et le bon chemin, tant que le cookie est valide.

Ce modèle est dit **stateful**, ou **avec état**, parce que le serveur conserve une fiche par session entre les requêtes. Si plusieurs serveurs font tourner la même application, ils peuvent partager le magasin de sessions. [OWASP, gestion des sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

## Ce que protège chaque attribut

id: cookie · type: notion · court: Cookie et CSRF · apprendre: Comprendre quand le navigateur joint un cookie

L’application de l’exemple envoie un cookie à portée limitée à l’hôte, utilisable sur tous les chemins de cet hôte.

```http
Set-Cookie: __Host-sid=s42; Path=/; Secure; HttpOnly; SameSite=Lax
```

- **`Secure`** limite l’envoi à HTTPS en production.
- **`HttpOnly`** empêche JavaScript de lire le cookie. Du JavaScript exécuté dans le site peut encore déclencher des requêtes auxquelles le navigateur le joint.
- **`SameSite=Lax`** exclut le cookie du POST intersite simulé. Il reste envoyé sur certaines navigations intersites de premier niveau, comme un retour OIDC en GET.
- **`__Host-`** impose `Secure`, `Path=/` et l’absence de `Domain` dans les navigateurs qui appliquent ce préfixe.

Comparez les deux POST. Une attaque **CSRF** (_Cross-Site Request Forgery_) consiste à faire déclencher une action sur le site A depuis le site B en profitant de la connexion de l’utilisateur au site A. L’envoi automatique des cookies peut alors donner à la requête l’apparence d’une action volontaire. Pour les opérations qui modifient des données, utilisez la protection de votre framework, par exemple une valeur supplémentaire que le backend vérifie avant d’accepter la requête. Gardez les GET réservés à la lecture. [MDN, Set-Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) · [OWASP, prévention du CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)

[Suivre le contrôle du jeton CSRF étape par étape](/authentification/securite/1/)

## Fermer la session au bon endroit

id: revocation · type: compromis · court: Révocation · apprendre: Invalider l’état serveur et vider le cookie
change: - Entrée s42 dans le magasin | - Cookie dans le navigateur

Dans **Se déconnecter**, repérez la suppression de l’entrée serveur, puis l’effacement du cookie. Le serveur supprime d’abord la session puis demande au navigateur d’effacer le cookie. Une requête sans session valide reçoit `401`. Même si un autre client présente ensuite l’ancien identifiant, la recherche échoue dès que la suppression est visible par les instances.

Ce modèle convient à un site web qui doit fermer une session rapidement ou lister les sessions d’un compte. Son coût principal est l’accès au magasin et sa disponibilité. Fixez une expiration côté serveur, avec une durée maximale et une limite d’inactivité adaptées au contexte.

> [!TIP]
> Le cookie transporte l’identifiant. Le magasin détermine si la session existe encore.
