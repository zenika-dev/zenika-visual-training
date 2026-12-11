import type { Sequence } from '~/utils/sequence';
import { flow, hop } from './lib/flux';

const browser = {
  role: 'front',
  title: 'Site de Camille',
  lines: ['Application ouverte dans le navigateur'],
} as const;

const thirdParty = {
  role: 'external',
  title: 'Page d’un autre site',
  lines: ['Origine différente de celle de l’application'],
} as const;

const comments = [
  hop('front', 'back', 'GET /commentaires'),
  hop('back', 'directory', 'Lire les commentaires'),
  hop('directory', 'back', 'Texte enregistré'),
  hop('back', 'front', '200 OK · commentaires en JSON'),
] as const;

const policy = [
  hop('front', 'back', 'GET /profil'),
  hop('back', 'front', '200 OK · page et en-tête CSP', {
    front: ['Le navigateur applique les règles reçues'],
  }),
] as const;

const login = [
  hop('front', 'back', 'POST /login · Cookie de session anonyme'),
  hop('back', 'back', 'Valider la connexion de Camille'),
] as const;

const rotation = [
  hop('back', 'store', 'Remplacer la session anonyme', {
    store: ['Ancien identifiant invalidé', 'Nouvel identifiant associé à Camille'],
  }),
  hop('back', 'front', { message: 'Set-Cookie · nouvel identifiant', artifact: 'cookie' }),
] as const;

const documentRequest = [
  hop('front', 'back', 'Demander un document · session de Camille'),
  hop('back', 'directory', 'Lire propriétaire et droits de partage'),
] as const;

export default {
  csrf: flow(
    [
      thirdParty,
      { ...browser, lines: ['Camille est déjà connectée'] },
      {
        role: 'back',
        title: 'Modification du profil',
        lines: ['Formulaire protégé par un jeton CSRF'],
      },
    ],
    [
      {
        label: 'Vérifier la demande avant de modifier le profil',
        exchanges: [
          hop('front', 'back', 'GET /profil · Cookie'),
          hop(
            'back',
            'front',
            { message: 'Formulaire et jeton lié à la session', artifact: 'code' },
            {
              front: ['Le formulaire contient le jeton CSRF'],
            },
          ),
          hop('front', 'back', {
            message: 'POST /profil · Cookie et jeton CSRF',
            artifact: 'cookie',
          }),
          hop('back', 'back', 'Vérifier le jeton de la session', {
            back: ['Le contrôle passe : enregistrer la modification'],
          }),
          hop('back', 'front', '204 No Content · enregistré', undefined, 'good'),
        ],
        outcome: ['Modification effectuée', 'good'],
        rejection: {
          exchanges: [
            hop('external', 'front', 'La requête est déclenchée depuis un autre site'),
            hop(
              'front',
              'back',
              { message: 'POST /profil · Cookie présent, jeton absent', artifact: 'cookie' },
              {
                front: ['Dans cet exemple, les règles du cookie permettent son envoi'],
              },
            ),
            hop(
              'back',
              'back',
              'Vérifier le jeton de la session',
              {
                back: ['Jeton attendu absent : aucune modification'],
              },
              'bad',
            ),
            hop('back', 'front', '403 Forbidden · demande refusée', undefined, 'bad'),
          ],
          outcome: ['La session était valide. Le contrôle CSRF a bloqué la modification.', 'bad'],
        },
      },
    ],
  ),
  xss: flow(
    [
      browser,
      {
        role: 'back',
        title: 'API des commentaires',
        lines: ['Le serveur renvoie des données JSON'],
      },
      {
        role: 'directory',
        label: 'Base des commentaires',
        title: 'Messages des utilisateurs',
        lines: ['Contenu à considérer comme une donnée non fiable'],
      },
    ],
    [
      {
        label: 'Afficher une donnée dans le navigateur',
        exchanges: [
          ...comments,
          hop(
            'front',
            'front',
            'Insérer le commentaire comme texte',
            {
              front: ['Le navigateur affiche les caractères. Le texte ne devient pas du code.'],
            },
            'good',
          ),
        ],
        outcome: ['Le commentaire est affiché comme texte', 'good'],
        rejection: {
          exchanges: [
            ...comments,
            hop(
              'front',
              'front',
              'Écarter le rendu HTML brut',
              {
                front: ['Les commentaires sont affichés comme texte, balises comprises'],
              },
              'good',
            ),
          ],
          outcome: ['Le rendu empêche le commentaire d’ajouter des éléments à la page', 'good'],
        },
      },
    ],
  ),
  navigateur: flow(
    [
      thirdParty,
      browser,
      { role: 'back', title: 'En-têtes de sécurité', lines: ['CSP configurée côté serveur'] },
    ],
    [
      {
        label: 'Le navigateur applique la politique du site',
        exchanges: [
          ...policy,
          hop(
            'front',
            'front',
            'Exécuter le script prévu par l’application',
            {
              front: ['Le script correspond à la politique de sécurité'],
            },
            'good',
          ),
        ],
        outcome: ['L’interface fonctionne avec le JavaScript prévu', 'good'],
        rejection: {
          exchanges: [
            ...policy,
            hop(
              'front',
              'front',
              'Bloquer un script que la politique refuse',
              {
                front: ['La directive script-src limite le JavaScript autorisé'],
              },
              'bad',
            ),
            hop('external', 'front', 'Affichage de l’application demandé dans un cadre'),
            hop(
              'front',
              'front',
              'Refuser l’intégration de la page',
              {
                front: ['La directive frame-ancestors interdit l’intégration'],
              },
              'bad',
            ),
          ],
          outcome: ['Script bloqué et intégration dans le site tiers refusée', 'good'],
        },
      },
    ],
  ),
  session: flow(
    [
      { ...browser, lines: ['Un cookie identifie la session avant connexion'] },
      {
        role: 'back',
        title: 'Vérification de la session',
        lines: ['Chaque requête protégée vérifie la session'],
      },
      {
        role: 'store',
        title: 'Sessions côté serveur',
        lines: ['Une session avant connexion est ouverte'],
      },
    ],
    [
      {
        label: 'Renouveler l’identifiant à la connexion',
        authentication: login,
        exchanges: [
          ...rotation,
          hop('front', 'back', { message: 'GET /profil · nouveau cookie', artifact: 'cookie' }),
          hop('back', 'store', 'Chercher la nouvelle session'),
          hop('store', 'back', 'Session active de Camille'),
          hop('back', 'front', '200 OK · profil', undefined, 'good'),
        ],
        outcome: ['Le nouvel identifiant ouvre la session de Camille', 'good'],
        rejection: {
          exchanges: [
            ...rotation,
            hop('front', 'back', {
              message: 'GET /profil · ancien cookie présenté',
              artifact: 'cookie',
            }),
            hop('back', 'store', 'Vérifier l’ancien identifiant'),
            hop('store', 'back', 'Session introuvable', undefined, 'bad'),
            hop('back', 'front', '401 Unauthorized · reconnexion requise', undefined, 'bad'),
          ],
          outcome: ['L’ancien identifiant ne donne plus accès à la session', 'bad'],
        },
      },
    ],
  ),
  droits: flow(
    [
      { ...browser, lines: ['Camille est connectée'] },
      {
        role: 'back',
        title: 'Accès aux documents',
        lines: ['Contrôle pour chaque document demandé'],
      },
      {
        role: 'directory',
        label: 'Base des documents',
        title: 'Règles de partage',
        lines: ['Propriétaire et lecteurs autorisés'],
      },
    ],
    [
      {
        label: 'Vérifier les droits sur le document demandé',
        exchanges: [
          ...documentRequest,
          hop('directory', 'back', 'Document partagé avec Camille'),
          hop('back', 'back', 'Vérifier le droit de lecture'),
          hop('back', 'front', '200 OK · document', undefined, 'good'),
        ],
        outcome: ['Camille est autorisée à lire ce document', 'good'],
        rejection: {
          exchanges: [
            ...documentRequest,
            hop('directory', 'back', 'Document privé de Nora'),
            hop(
              'back',
              'back',
              'Vérifier le droit de lecture',
              { back: ['Camille a une session valide, sans droit sur ce document'] },
              'bad',
            ),
            hop('back', 'front', '403 Forbidden · accès refusé', undefined, 'bad'),
          ],
          outcome: ['Le backend refuse la lecture', 'bad'],
        },
      },
    ],
  ),
  tentatives: flow(
    [
      { ...browser, lines: ['Formulaire de connexion ouvert'] },
      {
        role: 'back',
        title: 'Protection des connexions',
        lines: ['Budget de tentatives et seconde preuve configurés'],
      },
      {
        role: 'store',
        label: 'Compteur de tentatives',
        title: 'Échecs récents',
        lines: ['Le compteur est gardé côté serveur'],
      },
    ],
    [
      {
        label: 'Limiter les tentatives de connexion',
        exchanges: [
          hop('front', 'back', 'POST /login · demande de connexion'),
          hop('back', 'store', 'Lire les échecs récents'),
          hop('store', 'back', 'Tentative autorisée'),
          hop('back', 'back', 'Valider le mot de passe'),
          hop('back', 'front', 'Demander une seconde preuve', undefined, 'good'),
        ],
        outcome: ['La connexion continue avec la vérification suivante', 'good'],
        rejection: {
          exchanges: [
            hop('front', 'back', 'POST /login · nouvelle tentative'),
            hop('back', 'store', 'Lire les échecs récents'),
            hop('store', 'back', 'Seuil de tentatives atteint', undefined, 'bad'),
            hop('back', 'front', '429 Too Many Requests · réessayer plus tard', undefined, 'bad'),
          ],
          outcome: ['La vérification du mot de passe est suspendue temporairement', 'bad'],
        },
      },
    ],
  ),
  sql: flow(
    [
      browser,
      {
        role: 'back',
        title: 'Recherche de compte',
        lines: ['Requête SQL préparée avec un paramètre'],
      },
      {
        role: 'directory',
        label: 'Base SQL',
        title: 'Comptes',
        lines: ['L’e-mail est traité comme une valeur'],
      },
    ],
    [
      {
        label: 'Séparer la recherche et la valeur saisie',
        exchanges: [
          hop('front', 'back', 'Recherche de compte · e-mail saisi'),
          hop('back', 'directory', 'Requête préparée + e-mail comme paramètre'),
          hop('directory', 'back', 'Compte trouvé pour cette valeur'),
          hop('back', 'front', 'Poursuivre la vérification du compte', undefined, 'good'),
        ],
        outcome: ['La base exécute la recherche prévue', 'good'],
        rejection: {
          exchanges: [
            hop('front', 'back', 'Recherche de compte · valeur de test'),
            hop('back', 'directory', 'Même requête préparée + valeur de test'),
            hop('directory', 'back', 'Aucun compte pour cette valeur'),
            hop('back', 'front', 'Vérification refusée', undefined, 'bad'),
          ],
          outcome: ['La valeur reste un paramètre dans les deux cas', 'good'],
        },
      },
    ],
  ),
} satisfies Record<string, Sequence>;
