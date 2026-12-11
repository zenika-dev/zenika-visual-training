---
numero: 1
titre: Prouver une identité
chapitre: Authentification et sessions web
resume: Distinguer identité, permissions et méthodes de connexion avant de suivre les requêtes.
duree: 20 min
niveau: Débutant
scene: identite
---

## Une identité, plusieurs décisions d’accès

id: autorisation · type: notion · court: Identité et accès · apprendre: Distinguer authentification et autorisation

Camille est connectée à l’intranet. Le **front** est l’interface qu’elle utilise dans son navigateur. Le **backend** est la partie de l’application qui tourne sur un serveur, reçoit les requêtes du front et applique les règles d’accès. L’**authentification** établit que la requête vient du compte de Camille. L’**autorisation** décide si elle peut lire ou modifier sa fiche.

Comparez **Lire la fiche** et **Modifier la fiche**. Le front demande la lecture avec `GET` et la modification avec `PATCH`. L’application reconnaît Camille dans les deux cas. Elle répond `200 OK` pour la lecture et `403 Forbidden` pour la modification, réservée aux RH.

> [!TIP]
> Le serveur applique les droits à chaque action protégée. Masquer un bouton dans le front améliore l’interface et ne remplace jamais ce contrôle.

## Mot de passe et passkey

id: preuves · type: notion · court: Méthodes de connexion · apprendre: Repérer ce qui circule et ce que le serveur conserve
change: + Justificatifs enregistrés dans l’annuaire

L’**annuaire** est l’endroit où l’application retrouve les comptes. Dans ce diagramme, c’est une base de données des utilisateurs, avec une fiche pour Camille. En entreprise, ce rôle peut être assuré par un service spécialisé comme Active Directory.

### Comment le serveur vérifie un mot de passe

Quand Camille choisit un mot de passe, le serveur calcule une **empreinte** (_hash_) avec une fonction de hachage faite pour les mots de passe, par exemple Argon2id. Il enregistre cette empreinte à la place du mot de passe lisible.

Le calcul utilise aussi un **sel** (_salt_), une valeur aléatoire propre à cet enregistrement. Deux personnes qui choisissent le même mot de passe obtiennent des empreintes différentes grâce à leurs sels différents. Le serveur peut stocker le sel avec l’empreinte.

À la connexion, le navigateur envoie le mot de passe saisi par HTTPS, qui chiffre le trajet jusqu’au serveur. Le serveur relit le sel, recalcule l’empreinte du mot de passe saisi et la compare à celle enregistrée. Si les empreintes correspondent, le mot de passe est accepté. [OWASP, stockage des mots de passe](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

Dans **Mot de passe**, choisissez **Refus** puis **Animer le flux** pour suivre une tentative avec un mauvais mot de passe. Le sel vient toujours de la fiche du compte. Le mot de passe différent produit une empreinte différente et le serveur refuse la connexion.

### Comment le site retrouve Camille avec une passkey

Une **passkey**, ou clé d’accès, permet de se connecter avec une paire de clés. **Au moment où Camille ajoute sa passkey**, le site enregistre son identifiant et sa **clé publique** dans le compte de Camille. La **clé privée**, qui sert à produire la preuve signée, reste protégée dans l’appareil ou l’application qui conserve sa clé d’accès. **WebAuthn** est l’interface que le navigateur utilise pour demander cette preuve.

Camille clique sur « Se connecter avec une passkey ». Une fenêtre du navigateur ou du téléphone lui montre les comptes déjà associés à une clé d’accès sur ce site. Camille choisit le sien. Pour autoriser la connexion, son appareil peut lui demander le code de déverrouillage ou son empreinte digitale.

1. **Le serveur envoie un défi**, une valeur aléatoire propre à cette tentative. L’appareil prépare une réponse signée qui inclut le défi.
2. **Le navigateur renvoie les identifiants avec la preuve.** Dans l’exemple, `u42` est la référence interne du compte (`userHandle`) et `p7` celle de la passkey choisie (`credential.id`). Une personne peut avoir plusieurs passkeys pour le même compte.
3. **Le serveur retrouve le compte et vérifie la preuve.** Il contrôle que `p7` est bien enregistrée sur le compte `u42`, puis utilise la clé publique de `p7` pour vérifier la signature. Il vérifie aussi le site et le défi de cette tentative. Les identifiants lui indiquent quelle fiche ouvrir. La signature prouve que l’appareil a bien pu utiliser la clé privée associée. [W3C, vérification d’une réponse WebAuthn](https://www.w3.org/TR/webauthn-3/#sctn-verifying-assertion)

Le serveur génère un nouveau défi à chaque connexion. Une ancienne réponse signée échoue parce qu’elle contient un autre défi. [W3C, défis WebAuthn](https://www.w3.org/TR/webauthn-3/#sctn-cryptographic-challenges)

Certains sites demandent d’abord l’e-mail ou le nom d’utilisateur. Dans cette variante, **l’e-mail part dans la première requête**, pour que le serveur retrouve le compte avant d’envoyer le défi. Au retour, le serveur vérifie que la passkey renvoyée appartient bien à ce compte et contrôle la preuve signée. [W3C, identification préalable du compte](https://www.w3.org/TR/webauthn-3/#sctn-verifying-assertion)

## Combiner des facteurs

id: facteurs · type: notion · court: MFA et récupération · apprendre: Choisir une preuve adaptée au risque

Un **facteur** établit ce que l’on sait (mot de passe), ce que l’on possède (téléphone ou clé de sécurité) ou ce que l’on est (empreinte digitale). L’**authentification multifacteur** (MFA) combine des facteurs de catégories différentes. Deux mots de passe appartiennent à la même catégorie.

Après le mot de passe, Camille utilise **une seule des deux options** du diagramme.

- **Code calculé sur le téléphone.** L’application combine l’heure et une clé secrète qu’elle partage avec le serveur depuis sa configuration, souvent par QR code. C’est le principe de **TOTP**, un code à usage unique basé sur le temps. Le serveur refait le calcul pour vérifier le code saisi. [RFC 6238, codes TOTP](https://www.rfc-editor.org/rfc/rfc6238.html)
- **Code envoyé par SMS ou e-mail.** Le serveur crée le code et le confie au service d’envoi, qui le livre au numéro ou à l’adresse enregistrée. Le serveur compare ensuite le code saisi à celui qu’il a créé et vérifie sa date d’expiration.

Dans les deux cas, Camille lit le code et le recopie dans le même formulaire. Choisissez **Refus** pour voir ce qui se passe si elle se trompe en le recopiant.

Le code par e-mail vérifie l’accès à la boîte de réception. Le NIST écarte l’e-mail comme canal de seconde authentification dans son référentiel. [NIST SP 800-63B, authentification par un autre canal](https://pages.nist.gov/800-63-4/sp800-63b.html#out-of-band)

Une passkey peut aussi associer la possession de la clé à un déverrouillage local, par exemple avec un code PIN ou une empreinte digitale. WebAuthn lie la preuve au site, ce qui aide à résister à l’hameçonnage. Un code TOTP peut être saisi sur un faux site.

D’autres parcours dépendent de la boîte mail, par exemple les **liens de connexion à usage unique**. Évaluez aussi la récupération du compte. Perdre son téléphone ne devrait ni bloquer définitivement Camille ni rendre la MFA triviale à contourner. [NIST SP 800-63B, authentificateurs et récupération](https://pages.nist.gov/800-63-4/sp800-63b.html)

> [!TIP]
> Une méthode de connexion établit l’identité. Une session ou un jeton permet ensuite de reconnaître les requêtes suivantes.
