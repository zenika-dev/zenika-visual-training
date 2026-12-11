import type { Sequence } from '~/utils/sequence';
import { flow, hop } from './lib/flux';

const identity = [
  { role: 'front', title: 'Saisie locale', lines: ['Compte de Camille'] },
  { role: 'back', title: 'Vérification', lines: ['Identité à établir'] },
  {
    role: 'directory',
    label: 'Annuaire (base de données des utilisateurs)',
    title: 'Compte de Camille',
    lines: ['Justificatif enregistré'],
  },
] as const;

const passwordRequest = [
  hop('front', 'back', 'POST /login · e-mail et mot de passe par HTTPS'),
  hop('back', 'directory', 'Chercher le compte de Camille'),
  hop('directory', 'back', 'Empreinte (hash) et sel (salt)', {
    directory: [
      'Empreinte calculée à partir du mot de passe',
      'Sel aléatoire enregistré avec l’empreinte',
    ],
  }),
] as const;

const passwordAccepted = [
  ...passwordRequest,
  hop(
    'back',
    'back',
    'Recalculer l’empreinte avec le sel enregistré',
    {
      back: ['Les empreintes correspondent'],
    },
    'good',
  ),
] as const;

const codeOptions = [
  hop('front', 'back', 'POST /login · e-mail et mot de passe'),
  hop('back', 'front', 'Mot de passe accepté · demander un code'),
  hop(
    'phone',
    'phone',
    {
      section: 'Option A · code calculé sur le téléphone',
      message: 'Afficher le code calculé',
    },
    {
      phone: ['Heure + clé secrète (TOTP)'],
    },
  ),
  hop('back', 'back', {
    section: 'Option B · code envoyé par SMS ou e-mail',
    message: 'Créer un code temporaire',
  }),
  hop('back', 'delivery', { message: 'Code + numéro ou adresse e-mail', artifact: 'code' }),
  hop('delivery', 'phone', { message: 'Si SMS · livrer le code au téléphone', artifact: 'code' }),
  hop('delivery', 'mailbox', {
    message: 'Si e-mail · livrer le code dans la boîte e-mail',
    artifact: 'code',
  }),
  hop(
    'front',
    'back',
    {
      section: 'Dans les deux cas · saisir et vérifier le code',
      message: 'POST /login/code · code saisi',
      artifact: 'code',
    },
    {
      front: ['Camille lit puis recopie le code'],
    },
  ),
] as const;

const passkeyStart = [
  hop('front', 'back', 'Demander un défi pour se connecter par passkey', {
    back: ['Le serveur identifiera le compte au retour de la preuve'],
  }),
  hop('back', 'front', 'Envoyer une valeur aléatoire (défi WebAuthn)', {
    back: ['Un nouveau défi pour chaque tentative'],
  }),
] as const;

const passkeyLookup = [
  hop('back', 'directory', 'Chercher la passkey p7 du compte u42'),
  hop('directory', 'back', 'Compte de Camille et clé publique de p7', {
    directory: ['Association enregistrée à la création de la passkey'],
  }),
] as const;

export default {
  autorisation: flow(
    [
      { role: 'front', title: 'Navigateur de Camille', lines: ['Session déjà ouverte'] },
      {
        role: 'back',
        title: 'Politique de la fiche',
        lines: ['Camille peut lire', 'Seul le groupe RH édite'],
      },
    ],
    [
      {
        label: 'Lire la fiche',
        exchanges: [
          hop('front', 'back', 'GET /fiche'),
          hop('back', 'front', '200 OK', { front: ['Fiche affichée'] }, 'good'),
        ],
        outcome: ['Lecture autorisée', 'good'],
      },
      {
        label: 'Modifier la fiche',
        exchanges: [
          hop('front', 'back', 'PATCH /fiche'),
          hop(
            'back',
            'front',
            '403 Forbidden',
            { front: ['Identité reconnue', 'Modification refusée'] },
            'bad',
          ),
        ],
        outcome: ['Le rôle RH est requis', 'bad'],
      },
    ],
  ),
  preuves: flow(identity, [
    {
      label: 'Mot de passe',
      exchanges: [
        ...passwordAccepted,
        hop('back', 'front', 'Connexion acceptée', undefined, 'good'),
      ],
      outcome: ['Camille authentifiée', 'good'],
      rejection: {
        exchanges: [
          ...passwordRequest,
          hop(
            'back',
            'back',
            'Recalculer l’empreinte avec le sel enregistré',
            {
              back: ['Mot de passe saisi différent → empreinte différente'],
            },
            'bad',
          ),
          hop('back', 'front', 'Identifiants incorrects · connexion refusée', undefined, 'bad'),
        ],
        outcome: ['Le serveur refuse la connexion quand les empreintes diffèrent', 'bad'],
      },
    },
    {
      label: 'Passkey',
      exchanges: [
        ...passkeyStart,
        hop('front', 'front', 'Camille choisit son compte dans la fenêtre qui s’affiche', {
          front: [
            'Le navigateur ou le téléphone propose les comptes qui ont déjà une clé d’accès pour ce site',
          ],
        }),
        hop('front', 'front', 'Signer la réponse avec la clé privée', {
          front: [
            'La clé privée reste dans l’appareil ou l’application qui conserve la clé d’accès',
          ],
        }),
        hop('front', 'back', 'Envoyer les identifiants et la preuve signée', {
          front: [
            'Compte u42 (userHandle)',
            'Passkey p7 (credential.id)',
            'Défi inclus dans la réponse',
          ],
        }),
        ...passkeyLookup,
        hop(
          'back',
          'back',
          'Vérifier l’association avec le compte et la preuve',
          {
            back: [
              'Passkey p7 rattachée au compte u42',
              'Signature vérifiée avec la clé publique de p7',
              'Défi de cette tentative et site vérifiés',
            ],
          },
          'good',
        ),
      ],
      outcome: ['Camille authentifiée', 'good'],
      rejection: {
        exchanges: [
          ...passkeyStart,
          hop('front', 'back', 'Renvoyer une réponse signée d’une ancienne connexion'),
          ...passkeyLookup,
          hop(
            'back',
            'back',
            'Comparer le défi reçu au nouveau défi',
            {
              back: ['Le défi de l’ancienne réponse est différent'],
            },
            'bad',
          ),
          hop('back', 'front', 'Réponse refusée · recommencer la connexion', undefined, 'bad'),
        ],
        outcome: ['Une ancienne réponse ne valide pas une nouvelle connexion', 'bad'],
      },
    },
  ]),
  facteurs: flow(
    [
      identity[0],
      {
        role: 'phone',
        title: 'Téléphone de Camille',
        lines: ['Application de codes configurée', 'Réception des SMS'],
      },
      {
        role: 'mailbox',
        title: 'Boîte e-mail de Camille',
        lines: ['Adresse enregistrée dans le compte'],
      },
      identity[1],
      {
        role: 'delivery',
        label: 'Service SMS / e-mail',
        title: 'Livraison du message',
        lines: ['Achemine le code vers le téléphone ou la boîte e-mail'],
      },
    ],
    [
      {
        label: 'Du mot de passe à la vérification du code',
        exchanges: [
          ...codeOptions,
          hop('back', 'back', 'Vérifier le code'),
          hop('back', 'front', 'Connexion acceptée', undefined, 'good'),
        ],
        outcome: ['Mot de passe et code validés', 'good'],
        rejection: {
          exchanges: [
            ...codeOptions,
            hop('back', 'back', 'Comparer au code attendu', undefined, 'bad'),
            hop('back', 'front', 'Code incorrect · connexion refusée', undefined, 'bad'),
          ],
          outcome: ['Le mot de passe est valide, mais le code est incorrect', 'bad'],
        },
      },
    ],
  ),
} satisfies Record<string, Sequence>;
