import type { Sequence } from '~/utils/sequence';
import { flow, hop } from './lib/flux';

const workplace = [
  { role: 'rh', title: 'Session RH', lines: ['Aucune session'] },
  { role: 'front', title: 'Cookies par hôte', lines: ['Aucun cookie d’accès'] },
  { role: 'idp', title: 'Session centrale', lines: ['Camille non connectée'] },
  { role: 'wiki', title: 'Session Wiki', lines: ['Aucune session'] },
] as const;

export default {
  reutilisation: flow(workplace, [
    {
      label: 'Ouvrir RH, puis Wiki',
      exchanges: [
        hop('front', 'rh', 'Ouvrir rh.example'),
        hop('rh', 'front', '302 · vers l’IdP'),
        hop('front', 'idp', 'Connexion interactive', {
          idp: ['Camille authentifiée'],
          front: ['Cookie idp.example'],
        }),
        hop('idp', 'front', '302 · callback RH'),
        hop('front', 'rh', { message: 'Code pour RH', artifact: 'code' }),
        hop('rh', 'front', 'Session locale RH', {
          rh: ['Session RH active'],
          front: ['Cookie idp.example', 'Cookie rh.example'],
        }),
        hop('front', 'wiki', 'Ouvrir wiki.example'),
        hop('wiki', 'front', '302 · vers l’IdP'),
        hop(
          'front',
          'idp',
          { message: 'Cookie envoyé à l’IdP', artifact: 'cookie' },
          { idp: ['Session centrale réutilisée'] },
        ),
        hop('idp', 'front', '302 · callback Wiki'),
        hop('front', 'wiki', { message: 'Code pour Wiki', artifact: 'code' }),
        hop('wiki', 'front', 'Session locale Wiki', {
          wiki: ['Session Wiki active'],
          front: ['Cookie idp.example', 'Cookie rh.example', 'Cookie wiki.example'],
        }),
      ],
      outcome: ['Une authentification, trois sessions', 'good'],
    },
  ]),
  federation: flow(
    [
      { role: 'front', title: 'Navigateur', lines: ['Camille ouvre un SaaS'] },
      {
        role: 'back',
        title: 'Application SaaS',
        lines: ['IdP du client configuré', 'Règles d’accès locales'],
      },
      { role: 'idp', title: 'IdP de l’entreprise', lines: ['Compte et politique MFA'] },
    ],
    [
      {
        label: 'Suivre une fédération OIDC',
        exchanges: [
          hop('back', 'front', '302 · /authorize'),
          hop('front', 'idp', 'Demande de connexion'),
          hop('idp', 'front', { message: '302 · code OIDC', artifact: 'code' }),
          hop('front', 'back', 'Callback · code'),
          hop('back', 'idp', 'POST /token'),
          hop('idp', 'back', 'ID token signé', {
            back: ['Identité et organisation vérifiées', 'Session locale créée'],
          }),
        ],
        outcome: ['L’application fait confiance à l’IdP', 'good'],
      },
      {
        label: 'Suivre une fédération SAML',
        exchanges: [
          hop('back', 'front', 'Redirection · AuthnRequest'),
          hop('front', 'idp', 'SAMLRequest'),
          hop('idp', 'front', 'Réponse SAML'),
          hop('front', 'back', 'POST · SAMLResponse', {
            back: ['Assertion XML validée', 'Session locale créée'],
          }),
        ],
        outcome: ['Même usage, autre protocole', 'good'],
      },
    ],
  ),
  deconnexion: flow(
    [
      { ...workplace[0], lines: ['Session RH active'] },
      {
        ...workplace[1],
        lines: ['Cookie idp.example', 'Cookie rh.example', 'Cookie wiki.example'],
      },
      { ...workplace[2], lines: ['Session centrale active'] },
      { ...workplace[3], lines: ['Session Wiki active'] },
    ],
    [
      {
        label: 'Se déconnecter de RH',
        exchanges: [
          hop('front', 'rh', 'POST /logout'),
          hop('rh', 'front', 'Effacer le cookie RH', {
            rh: ['Session RH terminée'],
            front: ['Cookie idp.example', 'Cookie wiki.example'],
          }),
          hop('front', 'wiki', 'Cookie Wiki toujours valable'),
          hop('wiki', 'front', '200 OK · Wiki', undefined, 'good'),
        ],
        outcome: ['Seule la session RH est fermée', 'good'],
      },
      {
        label: 'Demander une déconnexion SSO',
        exchanges: [
          hop('front', 'rh', 'Quitter RH et demander une déconnexion coordonnée', {
            rh: ['Session RH terminée'],
            front: ['Cookie idp.example', 'Cookie wiki.example'],
          }),
          hop('rh', 'front', '302 · end_session_endpoint'),
          hop('front', 'idp', 'Demande de fin de session', {
            idp: ['Session centrale terminée'],
            front: ['Cookie wiki.example'],
          }),
          hop('idp', 'wiki', 'Notification de déconnexion', {
            wiki: ['Session Wiki invalidée'],
            front: ['Cookie Wiki inutilisable'],
          }),
        ],
        outcome: ['Le Wiki participe au logout coordonné', 'good'],
      },
    ],
  ),
} satisfies Record<string, Sequence>;
