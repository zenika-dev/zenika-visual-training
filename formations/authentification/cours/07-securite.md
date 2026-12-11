---
numero: 7
titre: Sécuriser une application web
chapitre: Sécurité web
resume: Comprendre le CSRF, le XSS et les contrôles qui protègent les sessions, les comptes et les données.
duree: 45 min
niveau: Intermédiaire
scene: securite
---

## CSRF, quand le navigateur joint le cookie

id: csrf · type: notion · court: Requêtes et CSRF · apprendre: Comprendre pourquoi une session valide ne suffit pas à autoriser une modification

Camille est connectée à son espace personnel. Son cookie de session est **stocké dans le navigateur**. Lors d’une requête vers l’application, le navigateur l’ajoute automatiquement si les règles du cookie le permettent. Le backend peut reconnaître la session de Camille grâce au cookie. Pour accepter une modification du profil, il doit aussi contrôler d’où vient la demande.

Le **CSRF** (_Cross-Site Request Forgery_, ou falsification de requête intersite) désigne le cas où une page extérieure fait déclencher une requête vers l’application alors que Camille y est connectée. Le diagramme illustre un cas où les règles du cookie autorisent son envoi. Le serveur reçoit donc un cookie de session valide, même si Camille n’a pas demandé la modification.

1. **Backend.** Le framework fournit une valeur difficile à deviner, appelée **jeton CSRF**, et la lie à la session. Le serveur l’inclut dans le formulaire envoyé au navigateur.
2. **Navigateur.** Lors de l’envoi du formulaire, la requête transporte le jeton avec les données saisies. Le navigateur ajoute le cookie séparément.
3. **Backend.** Avant d’enregistrer la modification, il compare le jeton reçu à celui attendu pour la session. Avec **Refus**, la demande arrive sans jeton et le serveur répond `403 Forbidden`.

Activez la protection CSRF du framework pour les opérations qui modifient des données et réservez `GET` à la lecture. Le réglage `SameSite` limite l’envoi du cookie dans certains contextes intersites. Le backend peut aussi vérifier l’en-tête `Origin`, qui identifie l’origine de la demande, selon les règles de son framework. [OWASP, prévention du CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)

> [!NOTE]
> **CORS** (_Cross-Origin Resource Sharing_) règle ce que le JavaScript d’une autre origine peut lire dans une réponse et impose une vérification préalable pour certaines requêtes. Certaines requêtes, dont des envois de formulaires, peuvent atteindre le serveur sans cette vérification préalable. Le contrôle CSRF reste nécessaire quand une opération est authentifiée par un cookie envoyé automatiquement. [MDN, CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)

## XSS, quand une donnée devient du code

id: xss · type: notion · court: JavaScript et XSS · apprendre: Choisir comment afficher une donnée fournie par un utilisateur

L’application affiche les commentaires de ses utilisateurs. Le **XSS** (_Cross-Site Scripting_) apparaît quand le navigateur interprète une donnée non fiable comme du contenu actif et exécute du JavaScript dans la page de l’application. Ce code peut alors lire les informations accessibles à la page ou déclencher des actions avec la session ouverte.

- **XSS stocké.** La donnée est conservée, par exemple dans un commentaire. Elle devient dangereuse au moment où la page la présente comme du contenu actif à un lecteur.
- **XSS réfléchi.** La donnée vient de la requête, par exemple un terme de recherche que le serveur renvoie aussitôt dans la page.
- **XSS côté navigateur, dit « basé sur le DOM ».** Le JavaScript de l’application transforme lui-même une donnée en contenu actif. Le **DOM** est la représentation de la page que le JavaScript peut lire et modifier. Ce mécanisme peut aussi concerner une donnée stockée.

Dans le diagramme, le serveur charge le commentaire et l’envoie comme donnée JSON. Suivez la dernière ligne, dans la colonne navigateur. Dans un composant Vue, cette écriture affiche le commentaire comme du **texte**, même s’il contient des caractères qui évoquent des balises HTML.

```vue
<p>{{ commentaire }}</p>
```

Évitez `v-html` et `innerHTML` pour les valeurs non fiables. Si le produit autorise du texte enrichi, utilisez une bibliothèque de nettoyage HTML maintenue et limitez les balises, les attributs et les protocoles d’URL permis. Vérifiez aussi les destinations des liens produits à partir de données saisies. [Vue, sécurité des templates](https://vuejs.org/guide/best-practices/security.html) · [OWASP, prévention du XSS](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)

## Limiter ce que le navigateur autorise

id: navigateur · type: compromis · court: CSP et intégration de page · apprendre: Identifier les règles envoyées par le serveur et appliquées dans le navigateur

La **CSP** (_Content Security Policy_, ou politique de sécurité du contenu) est un ensemble de règles que le serveur ajoute à la réponse HTTP. Le navigateur applique ces règles à la page. La directive `script-src` définit les scripts autorisés. Elle peut, par exemple, autoriser un script portant un **nonce**, une valeur aléatoire générée pour cette réponse et associée au script par le serveur.

Dans la branche **Refus**, le navigateur bloque un script que la politique n’autorise pas. La CSP limite les conséquences d’une erreur de rendu. Affichez toujours les données dans le format prévu, comme le texte pour un commentaire. [OWASP, politique de sécurité du contenu](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html)

Le **clickjacking** consiste à tromper une personne sur ce qu’elle est en train de cliquer, en intégrant la vraie page dans un autre site qui contrôle sa présentation. La directive `frame-ancestors` indique quels sites ont le droit d’intégrer cette page dans un cadre. Utilisez `frame-ancestors 'none'` lorsque l’application ne doit être intégrée nulle part. [MDN, directive frame-ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors)

> [!NOTE]
> Le cookie `HttpOnly` ne peut pas être lu par le JavaScript de la page. Le navigateur peut toujours l’ajouter à une requête de l’application déclenchée par ce JavaScript. Le rendu sûr et la CSP protègent donc aussi les actions liées à la session. [OWASP, gestion des sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

## Protéger l’identifiant de session

id: session · type: panne · court: Renouvellement de session · apprendre: Savoir quand remplacer et invalider un identifiant de session

Une application peut créer une session avant la connexion, par exemple pour garder un panier. Si elle conserve le même identifiant après authentification, toute personne qui connaît déjà cet identifiant peut bénéficier de la session connectée. C’est le risque de **fixation de session**. Un identifiant de session active qui fuit peut aussi permettre à quelqu’un d’utiliser la session jusqu’à son expiration ou sa révocation.

Dans le diagramme, le **backend** valide la connexion, crée un nouvel identifiant et invalide l’ancien dans le stockage des sessions. Le **navigateur** reçoit le nouveau cookie dans l’en-tête `Set-Cookie`, le stocke et l’envoie pour la prochaine demande de profil. Avec **Refus**, voyez la réponse du backend lorsqu’il reçoit l’ancien identifiant.

Renouvelez l’identifiant à la connexion et lors d’un changement de privilèges. Fixez une durée de vie et invalidez la session côté serveur lors de la déconnexion. Dans le navigateur, utilisez `Secure` pour limiter l’envoi à HTTPS, `HttpOnly` pour empêcher la lecture par JavaScript et un réglage `SameSite` adapté aux parcours du produit. Pour un jeton vérifié localement sans stockage de session, prévoyez un mécanisme de révocation si vous devez couper l’accès avant son expiration. [OWASP, gestion des sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

## Contrôler l’accès à chaque document

id: droits · type: cas · court: Droits sur les données · apprendre: Vérifier qui peut effectuer quelle action sur quel objet

L’**authentification** identifie Camille. L’**autorisation** établit si Camille peut lire le document demandé. Le backend doit vérifier les deux à chaque demande sur une ressource protégée. Il retrouve le document et ses règles de partage dans la base avant de renvoyer le contenu.

Dans **Réussite**, Camille a le droit de lecture. Dans **Refus**, le document appartient à Nora, qui ne l’a pas partagé. Le diagramme montre une réponse `403 Forbidden` alors que la session de Camille est valide. Un accès accordé sur la seule foi de l’identifiant du document est une faille appelée **IDOR** (_Insecure Direct Object Reference_, ou référence directe à un objet sans contrôle suffisant).

Appliquez le refus par défaut et vérifiez la personne, l’opération et le document concernés côté serveur. Masquer un bouton côté front guide l’utilisateur. Le backend reste chargé de refuser une demande sans droit. Dans vos tests, vérifiez les deux cas avec des comptes et des documents de test. [OWASP, contrôle des autorisations](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)

## Ralentir les tentatives et protéger les comptes

id: tentatives · type: compromis · court: Tentatives de connexion · apprendre: Situer la limitation des tentatives et la seconde preuve dans le flux

Des tentatives de connexion répétées peuvent viser à deviner un mot de passe ou à réutiliser un mot de passe divulgué ailleurs. Le backend peut conserver un **compteur d’échecs** et ralentir les demandes suivantes. Dans le diagramme, il consulte le compteur avant de vérifier le mot de passe. Selon le résultat, il continue jusqu’à la seconde preuve ou répond `429 Too Many Requests` pour demander d’attendre.

Associez la limitation à plusieurs signaux, comme le compte, l’adresse réseau et le rythme des demandes. Préférez un ralentissement ou une suspension temporaire selon le risque. Donnez un message d’échec générique pour éviter de révéler quels comptes existent. Surveillez aussi les tentatives et appliquez des protections au parcours de récupération du compte.

Les **passkeys**, ou clés d’accès, permettent de se connecter avec son appareil sans partager un mot de passe avec le site. L’**authentification multifacteur** ajoute une seconde preuve au mot de passe, par exemple une validation sur un appareil. [Revoir les facteurs de connexion](/authentification/identite/3/) · [OWASP, protection de l’authentification](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)

## Garder les données séparées des requêtes SQL

id: sql · type: cas · court: Injection SQL · apprendre: Comprendre ce que le serveur transmet séparément à la base de données

Le **SQL** est le langage qui permet au backend de demander des informations à une base de données relationnelle. Une **injection SQL** survient lorsqu’une donnée saisie se retrouve interprétée comme une partie de la commande. Lors d’une recherche de compte, le backend doit garder la demande de recherche et l’e-mail saisi séparés.

```sql
SELECT id FROM utilisateurs WHERE email = $1
```

Dans cet exemple PostgreSQL, `$1` réserve l’emplacement d’une **valeur**. Le backend passe l’e-mail séparément au pilote, la bibliothèque qui dialogue avec la base. Dans les deux branches, la commande reste identique. La différence est le résultat de la recherche pour la valeur fournie.

Utilisez les paramètres de votre pilote ou de votre outil d’accès à la base. Limitez les droits de connexion à la base aux opérations utiles au service et gardez les détails des erreurs SQL hors des réponses publiques. Lors d’une connexion, si la recherche de compte échoue, utilisez le même message public que pour un mot de passe incorrect. [OWASP, prévention de l’injection SQL](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html)

> [!TIP]
> Pour relire un flux, suivez une donnée du navigateur jusqu’au serveur. Repérez qui la produit, où elle est stockée et quelle vérification a lieu avant de l’afficher, de l’utiliser pour une recherche ou d’autoriser une modification.
