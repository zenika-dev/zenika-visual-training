import type { Sequence } from '~/utils/sequence';
import { flow, hop, passwordAccount, passwordLogin } from './lib/flux';

const tokens = [
  { role: 'client', title: 'Mémoire du client', lines: ['Aucun jeton'] },
  { role: 'issuer', title: 'Signature du jeton', lines: ['Clé privée', 'Clés publiques publiées'] },
  passwordAccount,
  {
    role: 'api',
    title: 'Validation locale',
    lines: ['Clé publique en cache', 'Audience attendue: api'],
  },
] as const;

const signedCookie = [
  hop('back', 'back', 'Signer l’identifiant et l’expiration', {
    back: [
      'userId=42 · expiration=18 h 00',
      'Signature calculée avec la clé serveur',
      'Aucune fiche de session créée',
    ],
  }),
  hop(
    'back',
    'front',
    { message: 'Set-Cookie: __Host-auth=…', artifact: 'cookie' },
    {
      front: ['Cookie signé stocké dans le navigateur', 'Identifiant et expiration lisibles'],
    },
  ),
] as const;

const encryptedCookie = [
  hop('back', 'back', 'Chiffrer l’identifiant et l’expiration', {
    back: ['userId=42 · expiration=18 h 00', 'Aucune fiche de session créée'],
  }),
  hop(
    'back',
    'front',
    { message: 'Set-Cookie: __Host-auth=…', artifact: 'cookie' },
    {
      front: ['Cookie chiffré stocké dans le navigateur', 'Secure · HttpOnly'],
    },
  ),
] as const;

export default {
  jwt: flow(tokens, [
    {
      label: 'Émettre et présenter un JWT',
      authentication: passwordLogin('client', 'issuer'),
      exchanges: [
        hop('issuer', 'issuer', 'Créer et signer le JWT de Camille'),
        hop(
          'issuer',
          'client',
          { message: 'Access token signé', artifact: 'jeton' },
          {
            client: ['JWT en mémoire', 'sub: Camille · aud: api', 'exp: 18 h 00'],
          },
        ),
        hop('client', 'api', { message: 'Authorization: Bearer …', artifact: 'jeton' }),
        hop('api', 'api', 'Vérifier la signature et les données du jeton', {
          api: ['Émetteur, destinataire et expiration vérifiés', 'Accès en lecture autorisé'],
        }),
        hop('api', 'client', '200 OK', undefined, 'good'),
      ],
      outcome: ['Validé sans lecture de session', 'good'],
    },
    {
      label: 'Présenter un JWT expiré',
      exchanges: [
        hop(
          'client',
          'api',
          { message: 'Authorization: Bearer …', artifact: 'jeton' },
          {
            client: ['JWT en mémoire', 'exp: 18 h 00'],
          },
        ),
        hop(
          'api',
          'api',
          'Il est 18 h 01',
          { api: ['Signature valide', 'Échéance dépassée'] },
          'bad',
        ),
        hop('api', 'client', '401 · invalid_token', undefined, 'bad'),
      ],
      outcome: ['Jeton expiré refusé', 'bad'],
    },
  ]),
  opaque: flow(
    [
      { role: 'client', title: 'Mémoire du client', lines: ['Aucun jeton'] },
      { role: 'api', title: 'API de profil', lines: ['Introspection requise'] },
      { role: 'issuer', title: 'Index de l’émetteur', lines: ['Aucun jeton pour cette connexion'] },
      passwordAccount,
    ],
    [
      {
        label: 'Émettre et vérifier un jeton opaque',
        authentication: passwordLogin('client', 'issuer'),
        exchanges: [
          hop('issuer', 'issuer', 'Créer et enregistrer le jeton x73', {
            issuer: ['x73 → Camille', 'Statut actif'],
          }),
          hop(
            'issuer',
            'client',
            { message: 'Access token opaque x73', artifact: 'jeton' },
            {
              client: ['Jeton conservé en mémoire'],
            },
          ),
          hop('client', 'api', { message: 'Authorization: Bearer x73', artifact: 'jeton' }),
          hop('api', 'issuer', 'POST /introspect · x73'),
          hop('issuer', 'api', 'active: true · scope: read', {
            api: ['Accès en lecture accordé'],
          }),
          hop('api', 'client', '200 OK', undefined, 'good'),
        ],
        outcome: ['L’émetteur connaît l’état du jeton', 'good'],
      },
    ],
  ),
  stateless: flow(
    [
      { role: 'front', title: 'Cookies du navigateur', lines: ['Aucun cookie de session'] },
      {
        role: 'back',
        title: 'Clés de l’application',
        lines: ['Clé gardée côté serveur', 'Aucun magasin de session'],
      },
      {
        role: 'directory',
        label: 'Base de données des utilisateurs',
        title: 'Compte de Camille',
        lines: [
          'Identifiant utilisateur : 42',
          'Empreinte du mot de passe et sel',
          'Rôle actuel : membre',
        ],
      },
    ],
    [
      {
        label: 'Cookie signé',
        authentication: passwordLogin('front', 'back'),
        exchanges: [
          ...signedCookie,
          hop('front', 'back', {
            message: 'GET /identite · Cookie: __Host-auth=…',
            artifact: 'cookie',
          }),
          hop('back', 'back', 'Vérifier la signature et l’expiration', {
            back: ['Identifiant 42 reconnu sans lire la base'],
          }),
          hop('back', 'front', '200 OK · userId=42', undefined, 'good'),
          hop('front', 'back', {
            message: 'GET /administration · Cookie: __Host-auth=…',
            artifact: 'cookie',
          }),
          hop('back', 'back', 'Vérifier à nouveau le cookie', {
            back: ['Identité confirmée', 'Le rôle actuel est nécessaire'],
          }),
          hop('back', 'directory', 'Lire uniquement le rôle de l’utilisateur 42'),
          hop('directory', 'back', 'Rôle actuel : membre'),
          hop('back', 'front', '403 Forbidden · rôle administrateur requis', undefined, 'bad'),
        ],
        outcome: ['Identité vérifiée sans session serveur, droits lus selon la requête', 'good'],
        rejection: {
          exchanges: [
            ...signedCookie,
            hop('front', 'back', { message: 'GET /identite · cookie modifié', artifact: 'cookie' }),
            hop(
              'back',
              'back',
              'Vérifier le cookie reçu',
              {
                back: ['La signature ne correspond plus au contenu'],
              },
              'bad',
            ),
            hop('back', 'front', '401 Unauthorized · cookie refusé', undefined, 'bad'),
          ],
          outcome: ['Le serveur refuse de reconnaître l’identité avec ce cookie', 'bad'],
        },
      },
      {
        label: 'Cookie chiffré',
        authentication: passwordLogin('front', 'back'),
        exchanges: [
          ...encryptedCookie,
          hop('front', 'back', {
            message: 'GET /identite · Cookie: __Host-auth=…',
            artifact: 'cookie',
          }),
          hop('back', 'back', 'Vérifier et déchiffrer', {
            back: ['Identifiant 42 lu dans le cookie', 'Expiration contrôlée'],
          }),
          hop('back', 'front', '200 OK · userId=42', undefined, 'good'),
        ],
        outcome: ['Le cookie contient la session', 'good'],
        rejection: {
          exchanges: [
            ...encryptedCookie,
            hop('front', 'back', { message: 'GET /identite · cookie modifié', artifact: 'cookie' }),
            hop(
              'back',
              'back',
              'Vérifier le cookie reçu',
              {
                back: ['La vérification du cookie chiffré échoue'],
              },
              'bad',
            ),
            hop('back', 'front', '401 Unauthorized · cookie refusé', undefined, 'bad'),
          ],
          outcome: ['Le serveur refuse de reconnaître l’identité avec ce cookie', 'bad'],
        },
      },
    ],
  ),
} satisfies Record<string, Sequence>;
