import type { Sequence } from '~/utils/sequence';
import { flow, hop } from './lib/flux';

export default {
  entreprise: flow(
    [
      {
        role: 'directory',
        label: 'Annuaire (ex. Active Directory)',
        zone: 'identity',
        title: 'Annuaire du groupe',
        lines: ['Camille · équipe RH'],
      },
      {
        role: 'idp',
        title: 'IdP géré du groupe',
        lines: ['Tenant de l’entreprise', 'Politique MFA'],
      },
      {
        role: 'back',
        title: 'Application SaaS',
        lines: ['Aucun compte local', 'Aucune session'],
      },
    ],
    [
      {
        label: 'Suivre une arrivée',
        exchanges: [
          hop('directory', 'idp', 'Affecter Camille à l’application', {
            idp: ['Camille affectée au SaaS'],
          }),
          hop('idp', 'back', 'SCIM · créer le compte', {
            back: ['Compte provisionné', 'Aucune session ouverte'],
          }),
          hop('idp', 'back', 'Assertion lors du premier login', {
            back: ['Compte provisionné', 'Session locale ouverte'],
          }),
        ],
        outcome: ['Provisionnement puis connexion', 'good'],
      },
      {
        label: 'Suivre un départ',
        exchanges: [
          hop('directory', 'idp', 'Désactiver Camille', { idp: ['Nouvelle connexion bloquée'] }),
          hop('idp', 'back', 'SCIM · désactiver le compte', {
            back: ['Compte désactivé', 'Sessions locales révoquées'],
          }),
        ],
        outcome: ['Le SaaS applique sa politique de révocation', 'good'],
      },
    ],
  ),
  autoheberge: flow(
    [
      { role: 'front', title: 'Navigateur', lines: ['Nouvelle connexion'] },
      { role: 'back', title: 'Backend', lines: ['Application disponible'] },
      {
        role: 'idp',
        title: 'Keycloak auto-hébergé',
        lines: ['IdP disponible', 'Clés de signature'],
      },
      {
        role: 'directory',
        label: 'Annuaire (ex. OpenLDAP)',
        zone: 'identity',
        title: 'Annuaire interne',
        lines: ['Utilisateurs et groupes'],
      },
    ],
    [
      {
        label: 'Connecter un compte interne',
        exchanges: [
          hop('front', 'back', 'Ouvrir l’application'),
          hop('back', 'front', '302 · vers Keycloak'),
          hop('front', 'idp', 'Connexion sur Keycloak'),
          hop('idp', 'directory', 'Contrôle LDAP sécurisé'),
          hop('directory', 'idp', 'Compte validé', { idp: ['Session centrale créée'] }),
          hop('idp', 'front', '302 · callback', { front: ['Cookie propre à Keycloak'] }),
          hop('front', 'back', 'Callback · code'),
          hop('back', 'idp', 'POST /token'),
          hop('idp', 'back', 'ID token signé', {
            back: ['Identité validée', 'Session locale créée'],
          }),
        ],
        outcome: ['Keycloak fédère l’annuaire', 'good'],
      },
      {
        label: 'Comparer pendant une panne IdP',
        exchanges: [
          hop('idp', 'idp', 'IdP indisponible', { idp: ['Service hors ligne'] }, 'bad'),
          hop(
            'front',
            'idp',
            'Nouvelle connexion impossible',
            { front: ['Nouvelle connexion bloquée'] },
            'bad',
          ),
          hop('front', 'back', 'Autre onglet · session active'),
          hop(
            'back',
            'front',
            '200 OK · Session locale',
            { back: ['Session existante acceptée'] },
            'good',
          ),
        ],
        outcome: ['Les nouvelles connexions dépendent de l’IdP', 'warn'],
      },
    ],
  ),
  choix: flow(
    [
      { role: 'front', title: 'Navigateur', lines: ['Point d’entrée utilisateur'] },
      { role: 'back', title: 'Backend / BFF', lines: ['Interface web et session'] },
      { role: 'idp', title: 'Service d’identité', lines: ['Peut établir la connexion'] },
      { role: 'api', title: 'API métier', lines: ['Contrôle des accès'] },
    ],
    [
      {
        label: 'Intranet avec révocation immédiate',
        exchanges: [
          hop('front', 'back', 'Cookie opaque', {
            front: ['Identifiant de session'],
            back: ['Session dans un magasin'],
          }),
          hop('back', 'back', 'Lire et contrôler la session', {
            back: ['Révocation vérifiée', 'Droits actuels vérifiés'],
          }),
        ],
        outcome: ['Session serveur pour la révocation', 'good'],
      },
      {
        label: 'Suite d’apps et API distincte',
        authentication: [
          hop('front', 'idp', 'Connexion SSO'),
          hop('idp', 'front', 'Redirection · code OIDC'),
          hop('front', 'back', 'Callback · code'),
        ],
        exchanges: [
          hop('back', 'idp', 'POST /token'),
          hop('idp', 'back', 'Jetons côté backend', { back: ['Session web + access token'] }),
          hop(
            'back',
            'front',
            { message: 'Set-Cookie · session locale', artifact: 'cookie' },
            {
              front: ['Cookie local HttpOnly'],
            },
          ),
          hop(
            'back',
            'api',
            { message: 'Bearer · audience API', artifact: 'jeton' },
            { api: ['Valide ce jeton pour elle'] },
          ),
        ],
        outcome: ['OIDC, cookie et access token se combinent', 'good'],
      },
    ],
  ),
} satisfies Record<string, Sequence>;
