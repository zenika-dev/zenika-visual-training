---
numero: 3
titre: Jetons opaques, JWT et validation stateless
chapitre: Authentification et sessions web
resume: Comparer ce que vérifie l’API et mesurer l’effet d’une révocation et d’une expiration.
duree: 30 min
niveau: Intermédiaire
scene: jetons
---

## Un JWT signé vérifié par l’API

id: jwt · type: notion · court: JWT signé · apprendre: Comprendre les claims, l’audience et l’expiration

Un **jeton** est une donnée que le client présente pour obtenir un accès. Par exemple, une application mobile peut envoyer un jeton à l’**API**, le point d’entrée qui permet à un programme de demander des données au serveur.

Un **JWT** (_JSON Web Token_) est un format de jeton qui embarque des informations lisibles, appelées **claims**. Dans l’exemple signé ci-dessous, les trois parties contiennent des informations sur le format et la clé, les données utiles à l’API, puis une signature qui permet de vérifier leur provenance et de repérer une modification. `base64url` indique comment chaque partie est représentée avec des caractères utilisables dans une URL. Les données restent lisibles, donc gardez les secrets hors du jeton.

```text
base64url(en-tête).base64url(claims).base64url(signature)

En-tête décodé   {"alg":"RS256","kid":"cle-1","typ":"at+jwt"}
Claims décodés   {"iss":"https://idp.example","sub":"camille",
                  "aud":"api-profil","exp":1893456000,"scope":"read", …}
```

Dans cet exemple, l’émetteur, le service qui crée le jeton, vérifie d’abord l’identité de Camille. Ouvrez **Authentification initiale** pour suivre la recherche du compte et la vérification du mot de passe. L’émetteur crée ensuite le JWT et le signe avec sa clé privée. Le client le garde en mémoire et l’envoie avec `Authorization: Bearer …`. L’API a déjà une copie de la clé publique et vérifie la signature avec l’algorithme de signature qu’elle accepte. Elle vérifie aussi qui a émis le jeton (`iss`), pour quel destinataire (`aud`) et jusqu’à quand (`exp`). Le **scope** indique la permission accordée, par exemple `read` pour la lecture. [RFC 8725, bonnes pratiques JWT](https://www.rfc-editor.org/rfc/rfc8725.html)

Comparez avec **Présenter un JWT expiré**. Le jeton garde une signature valide mais l’API le refuse après son échéance. Avec une validation purement locale, elle peut accepter un access token encore valide après la déconnexion de l’utilisateur. Une courte durée de vie limite cette fenêtre. Un contrôle de révocation ou de droits en temps réel réintroduit une consultation d’état.

## Un jeton opaque vérifié auprès de l’émetteur

id: opaque · type: compromis · court: Introspection · apprendre: Choisir entre vérification locale et état à distance

Un **jeton opaque** est une référence comme `x73`. L’API ne peut pas lire les droits directement dans cette valeur. Elle interroge le service qui a émis le jeton via une adresse réservée à cette vérification, généralement appelée **introspection**. La réponse indique si le jeton est encore actif et ce qu’il permet. [RFC 7662, introspection](https://www.rfc-editor.org/rfc/rfc7662.html)

Cette approche permet de prendre en compte un retrait rapide si l’émetteur expose l’état actualisé du jeton. Mettre la réponse en cache réduit la latence et augmente le délai de prise en compte d’une révocation. L’API doit aussi décider du comportement en cas d’indisponibilité de l’émetteur.

> [!TIP]
> Avec un bearer token, la possession du jeton suffit à le présenter. Le client et les serveurs doivent le garder hors des URL, des journaux et des canaux non chiffrés.

## Un cookie signé peut suffire à reconnaître l’utilisateur

id: stateless · type: compromis · court: Cookie stateless · apprendre: Séparer le transport de l’emplacement de l’état

### D’abord, vérifier qui se connecte

Dans les deux scénarios, ouvrez **Authentification initiale** pour voir comment Camille envoie son e-mail et son mot de passe au backend. Le backend cherche son compte en base avec l’e-mail, récupère son identifiant `42`, puis utilise l’empreinte et le sel enregistrés pour vérifier le mot de passe. C’est seulement après cette vérification qu’il prépare le cookie et l’envoie au navigateur avec `Set-Cookie`.

### Un identifiant signé, sans fiche de session côté serveur

Après avoir vérifié le mot de passe, le backend prépare un cookie qui contient l’identifiant de Camille (`userId=42`) et une date d’expiration. Il ajoute une **signature** calculée avec une clé que seul le serveur possède. Le navigateur stocke le cookie signé et le joint automatiquement aux requêtes qui respectent sa portée. Le backend vérifie à chaque fois la signature et l’expiration avant de faire confiance à l’identifiant. Une signature permet de détecter une modification du contenu. Ce contenu reste lisible, donc gardez les données sensibles hors du cookie. [Rails, cookies signés et chiffrés](https://api.rubyonrails.org/classes/ActionDispatch/Cookies.html)

Cette vérification est dite **stateless**, ou **sans état de session**, parce que le backend n’a pas de fiche de connexion à retrouver par utilisateur. Il garde sa clé de vérification et l’application garde sa base de données des utilisateurs.

### Quand faut-il lire la base de données ?

Dans **Cookie signé**, `GET /identite` ne demande que l’identifiant déjà vérifié. Le serveur peut répondre directement. Pour `GET /administration`, le serveur doit connaître le rôle **actuel** de Camille. Il lit le rôle en base, refuse l’accès et laisse l’identité de Camille authentifiée. Si toutes les routes protégées exigent des droits à jour, cette lecture peut avoir lieu à chaque requête. Chargez seulement les données dont la route a besoin.

On peut aussi signer le rôle dans le cookie en plus de l’identifiant. Le serveur peut alors lire le rôle sans interroger la base. Il s’agit du rôle enregistré au moment où le cookie a été émis. Un changement de rôle en base ne modifie pas les cookies déjà distribués. Pour tenir compte d’un retrait immédiat, vérifiez l’état actuel du compte ou le retrait du cookie côté serveur. Une faible durée de vie limite le délai pendant lequel un ancien rôle peut encore être accepté. [Django, sessions en cookies signés](https://docs.djangoproject.com/en/5.2/topics/http/sessions/#using-cookie-based-sessions)

### Quand préférer le chiffrement ?

Dans **Cookie chiffré**, le backend place l’identifiant `42` et son expiration dans le cookie après la même vérification en base. Le navigateur stocke le cookie et le renvoie à la requête suivante. Sur `GET /identite`, le backend vérifie et déchiffre le cookie, puis répond directement avec l’identifiant qu’il contient. Une page qui demande les préférences ou les droits actuels de Camille peut faire une nouvelle lecture en base. Les attributs du cookie et les contrôles CSRF continuent à s’appliquer.

| Modèle                                 | État lu à chaque requête                                                | Cas où il est intéressant                                           |
| -------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Cookie avec identifiant opaque         | Magasin de sessions                                                     | Site web et révocation individuelle rapide                          |
| Cookie signé                           | Signature et expiration du cookie, puis données du compte si nécessaire | Identifiant ou droits peu changeants, sans fiche de session serveur |
| Cookie chiffré                         | Contenu déchiffré et vérifié avec la clé serveur                        | Données de session à garder illisibles côté client                  |
| Access token JWT validé localement     | Claims du jeton, clés de l’émetteur                                     | API distinctes qui doivent vérifier sans appel à l’émetteur         |
| Access token opaque avec introspection | État de l’émetteur                                                      | API qui doit tenir compte d’une révocation rapide                   |

> [!NOTE]
> Effacer un cookie signé lors de la déconnexion le retire du navigateur. Pour rendre inutilisable une copie déjà en circulation avant son expiration, il faut un contrôle supplémentaire côté serveur.
