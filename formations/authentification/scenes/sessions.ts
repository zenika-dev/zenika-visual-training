import type { Sequence } from '~/utils/sequence';
import { flow, hop, passwordAccount, passwordLogin } from './lib/flux';

const session = [
  {
    role: 'front',
    title: 'Stockage des cookies du navigateur',
    lines: ['Aucun cookie de session'],
  },
  { role: 'back', title: 'Serveur web', lines: ['Prêt à vérifier Camille'] },
  { role: 'store', title: 'Index des sessions', lines: ['Aucune entrée'] },
] as const;

const active = [
  { ...session[0], lines: ['__Host-sid = s42', 'Secure · HttpOnly', 'SameSite=Lax'] },
  { ...session[1], lines: ['Recherche par identifiant'] },
  { ...session[2], lines: ['s42 → Camille', 'Expire à 18 h 00'] },
] as const;

const lookup = [
  hop('back', 'store', 'Chercher la session s42'),
  hop('store', 'back', 'Camille · session active'),
] as const;

export default {
  session: flow(
    [session[0], session[1], passwordAccount, session[2]],
    [
      {
        label: 'Se connecter puis consulter deux pages',
        authentication: passwordLogin('front', 'back'),
        exchanges: [
          hop(
            'back',
            'store',
            {
              section: 'Créer la session après vérification',
              message: 'Enregistrer la session s42',
            },
            {
              store: ['Session stockée côté serveur', 's42 → Camille', 'Expire à 18 h 00'],
            },
          ),
          hop('back', 'front', { message: 'Set-Cookie: __Host-sid=s42', artifact: 'cookie' }),
          hop('front', 'front', 'Stocker le cookie dans le navigateur', {
            front: active[0].lines,
          }),
          hop(
            'front',
            'back',
            {
              message: 'GET /profil · Cookie: __Host-sid=s42',
              artifact: 'cookie',
            },
            { front: ['Le navigateur ajoute automatiquement l’en-tête Cookie'] },
          ),
          ...lookup,
          hop('back', 'front', '200 OK · Profil de Camille', undefined, 'good'),
          hop(
            'front',
            'back',
            {
              message: 'GET /preferences · Cookie: __Host-sid=s42',
              artifact: 'cookie',
            },
            { front: ['Le même cookie repart automatiquement sur cette requête'] },
          ),
          ...lookup,
          hop('back', 'front', '200 OK · Préférences de Camille', undefined, 'good'),
        ],
        outcome: ['Identité lue dans le magasin', 'good'],
      },
    ],
  ),
  cookie: flow(
    [{ ...active[0] }, { ...active[1], lines: ['Origine app.example', 'Jeton CSRF requis'] }],
    [
      {
        label: 'Enregistrer depuis l’application',
        exchanges: [
          hop('front', 'back', 'POST /profil · cookie + CSRF'),
          hop(
            'back',
            'front',
            '204 No Content',
            { back: ['Origine et CSRF validés', 'Profil enregistré'] },
            'good',
          ),
        ],
        outcome: ['Requête acceptée', 'good'],
      },
      {
        label: 'Comparer avec un POST intersite',
        exchanges: [
          hop('front', 'back', 'POST intersite · sans cookie', {
            front: ['Cookie Lax conservé', 'Cookie non envoyé'],
          }),
          hop('back', 'front', '401 Unauthorized', undefined, 'bad'),
        ],
        outcome: ['Session absente sur ce POST', 'bad'],
      },
    ],
  ),
  revocation: flow(active, [
    {
      label: 'Se déconnecter',
      exchanges: [
        hop('front', 'back', 'POST /logout · Cookie: __Host-sid=s42'),
        hop('back', 'store', 'Supprimer s42', { store: ['Aucune entrée'] }),
        hop('back', 'front', 'Set-Cookie · Max-Age=0', { front: ['Cookie supprimé'] }),
        hop('front', 'back', 'GET /profil · sans cookie'),
        hop('back', 'front', '401 Unauthorized', undefined, 'bad'),
      ],
      outcome: ['Session invalidée sur le serveur', 'good'],
    },
  ]),
} satisfies Record<string, Sequence>;
