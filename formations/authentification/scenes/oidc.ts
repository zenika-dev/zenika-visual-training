import type { Sequence } from '~/utils/sequence';
import { flow, hop } from './lib/flux';

const login = [
  { role: 'front', title: 'Navigateur', lines: ['Sur app.example', 'Pas de session locale'] },
  { role: 'back', title: 'Client OIDC', lines: ['redirect_uri enregistrée', 'Émetteur configuré'] },
  {
    role: 'idp',
    title: 'Serveur OIDC',
    lines: ['/authorize et /token', 'Clé privée de signature'],
  },
] as const;

const authorize = [
  hop('front', 'back', 'GET /connexion', {
    back: ['state, nonce, verifier', 'Challenge PKCE calculé'],
  }),
  hop('back', 'front', '302 · /authorize'),
  hop('front', 'idp', 'GET /authorize · openid', {
    front: ['Sur le domaine de l’IdP'],
    idp: ['Challenge PKCE reçu', 'Camille non connectée'],
  }),
  hop('idp', 'front', 'Écran de connexion de l’IdP'),
  hop('front', 'idp', 'Authentification de Camille', {
    idp: ['Camille authentifiée'],
  }),
  hop(
    'idp',
    'front',
    { message: '302 · /callback?code=…', artifact: 'code' },
    {
      idp: ['Code court et à usage unique', 'Lié au challenge PKCE'],
      front: ['Code dans la redirection'],
    },
  ),
] as const;
const redirect = [
  ...authorize,
  hop(
    'front',
    'back',
    { message: 'GET /callback · code + state', artifact: 'code' },
    {
      back: ['state vérifié', 'Code reçu au callback'],
    },
  ),
] as const;
const tokenExchange = [
  hop(
    'back',
    'idp',
    { message: 'POST /token · code + verifier', artifact: 'code' },
    {
      idp: ['PKCE vérifié', 'Code consommé'],
    },
  ),
  hop(
    'idp',
    'back',
    { message: 'ID token + access token', artifact: 'jeton' },
    {
      back: ['Jetons reçus côté serveur', 'Clés publiques de l’IdP'],
    },
  ),
  hop('back', 'back', 'Valider l’ID token et ouvrir la session', {
    back: ['Signature et claims validés', 'Session Camille créée', 'Jetons gardés côté serveur'],
  }),
  hop(
    'back',
    'front',
    { message: 'Set-Cookie: __Host-sid=…', artifact: 'cookie' },
    {
      front: ['Cookie de session local'],
    },
  ),
] as const;

export default {
  redirection: flow(login, [
    {
      label: 'Connexion OIDC complète',
      exchanges: [...redirect, ...tokenExchange],
      outcome: ['Session locale ouverte, jetons au backend', 'good'],
      rejection: {
        exchanges: [
          ...authorize,
          hop('front', 'back', {
            message: 'GET /callback · code + state inattendu',
            artifact: 'code',
          }),
          hop(
            'back',
            'back',
            'Comparer le state reçu à celui de la tentative',
            {
              back: ['Le state reçu ne correspond pas à la tentative ouverte'],
            },
            'bad',
          ),
          hop('back', 'front', '400 Bad Request · retour de connexion refusé', undefined, 'bad'),
        ],
        outcome: ['Le retour est refusé avant l’échange de jetons', 'bad'],
      },
    },
    {
      label: 'Jusqu’au callback',
      exchanges: redirect,
      outcome: ['Le backend reçoit un code', 'good'],
    },
  ]),
  echange: flow(login, [
    {
      label: 'Échanger le code côté serveur',
      authentication: redirect,
      exchanges: tokenExchange,
      outcome: ['Le navigateur reçoit un cookie local', 'good'],
    },
  ]),
  jetons: flow(
    [
      { ...login[0], lines: ['Cookie local du site'] },
      {
        ...login[1],
        lines: ['ID token → identité', 'Access token → API', 'Refresh token → /token'],
      },
      { role: 'api', title: 'API de profil', lines: ['Audience: profil', 'Scope attendu: read'] },
      { ...login[2], lines: ['Renouvelle les jetons'] },
    ],
    [
      {
        label: 'Lire le profil via le backend',
        exchanges: [
          hop('front', 'back', { message: 'GET /profil · Cookie', artifact: 'cookie' }),
          hop('back', 'api', { message: 'GET /me · Bearer access token', artifact: 'jeton' }),
          hop('api', 'back', '200 OK · Profil'),
          hop('back', 'front', '200 OK · Page profil'),
        ],
        outcome: ['Chaque justificatif a son destinataire', 'good'],
      },
      {
        label: 'Renouveler l’access token',
        exchanges: [
          hop('back', 'idp', 'POST /token · refresh token', {
            idp: ['Refresh token vérifié', 'Rotation configurée'],
          }),
          hop(
            'idp',
            'back',
            { message: 'Nouveaux jetons', artifact: 'jeton' },
            {
              back: ['Nouvel access token', 'Nouveau refresh token'],
            },
          ),
        ],
        outcome: ['Renouvellement côté serveur', 'good'],
      },
    ],
  ),
} satisfies Record<string, Sequence>;
