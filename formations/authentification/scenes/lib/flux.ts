import { COL } from '@zenika-visual-training/engine/iso';
import type { Tone } from '@zenika-visual-training/engine/types';
import type {
  Sequence,
  SequenceAttempt,
  SequenceMessage,
  SequenceParticipant,
  SequenceScenario,
  SequenceZone,
} from '~/utils/sequence';
import annuaire from '../illustrations/annuaire.svg?url';
import api from '../illustrations/api.svg?url';
import backend from '../illustrations/backend.svg?url';
import code from '../illustrations/code.svg?url';
import cookie from '../illustrations/cookie.svg?url';
import courrier from '../illustrations/courrier.svg?url';
import emetteur from '../illustrations/emetteur.svg?url';
import fournisseur from '../illustrations/fournisseur.svg?url';
import jeton from '../illustrations/jeton.svg?url';
import navigateur from '../illustrations/navigateur.svg?url';
import rh from '../illustrations/rh.svg?url';
import sessions from '../illustrations/sessions.svg?url';
import terminal from '../illustrations/terminal.svg?url';
import telephone from '../illustrations/telephone.svg?url';
import wiki from '../illustrations/wiki.svg?url';

const ROLES = {
  external: { label: 'Site tiers', model: navigateur, color: COL.pink, zone: 'external' },
  front: { label: 'Navigateur · front', model: navigateur, color: COL.blue, zone: 'client' },
  client: { label: 'Client API', model: terminal, color: COL.blue, zone: 'client' },
  back: { label: 'Backend', model: backend, color: COL.green, zone: 'server' },
  rh: { label: 'Backend RH', model: rh, color: COL.green, zone: 'server' },
  wiki: { label: 'Backend Wiki', model: wiki, color: COL.green, zone: 'server' },
  api: { label: 'API', model: api, color: COL.green, zone: 'server' },
  store: { label: 'Magasin de sessions', model: sessions, color: COL.orange, zone: 'server' },
  idp: { label: 'Fournisseur d’identité', model: fournisseur, color: COL.purple, zone: 'identity' },
  issuer: { label: 'Émetteur', model: emetteur, color: COL.purple, zone: 'identity' },
  directory: { label: 'Annuaire', model: annuaire, color: COL.orange, zone: 'server' },
  phone: { label: 'Téléphone', model: telephone, color: COL.blue, zone: 'client' },
  mailbox: { label: 'Boîte e-mail', model: courrier, color: COL.blue, zone: 'client' },
  delivery: { label: 'Service d’envoi', model: emetteur, color: COL.orange, zone: 'delivery' },
} satisfies Record<string, { label: string; model: string; color: string; zone: SequenceZone }>;

type Role = keyof typeof ROLES;

const ARTIFACTS = { cookie, code, jeton };

interface Panel {
  role: Role;
  label?: string;
  zone?: SequenceZone;
  title: string;
  lines: readonly string[];
}

interface Exchange {
  from: Role;
  to: Role;
  message: string;
  section?: string;
  artifact?: keyof typeof ARTIFACTS;
  changes?: Partial<Record<Role, readonly string[]>>;
  tone?: Tone;
}

interface Attempt {
  exchanges: readonly [Exchange, ...Exchange[]];
  outcome: readonly [string, Tone];
}

interface Scenario extends Attempt {
  label: string;
  authentication?: readonly [Exchange, ...Exchange[]];
  rejection?: Attempt;
}

export function hop(
  from: Role,
  to: Role,
  payload: string | { message: string; artifact?: keyof typeof ARTIFACTS; section?: string },
  changes?: Exchange['changes'],
  tone?: Tone,
): Exchange {
  return {
    from,
    to,
    ...(typeof payload === 'string' ? { message: payload } : payload),
    ...(changes && { changes }),
    ...(tone && { tone }),
  };
}

export const passwordAccount = {
  role: 'directory',
  label: 'Base des comptes',
  title: 'Compte de Camille',
  lines: ['E-mail et identifiant utilisateur', 'Empreinte Argon2id et sel enregistrés'],
} satisfies Panel;

export function passwordLogin(
  client: 'front' | 'client',
  server: 'back' | 'issuer',
): readonly [Exchange, ...Exchange[]] {
  return [
    hop(client, server, 'POST /login · e-mail et mot de passe par HTTPS'),
    hop(server, 'directory', 'Chercher le compte par e-mail'),
    hop('directory', server, 'Compte de Camille · identifiant 42, empreinte et sel'),
    hop(
      server,
      server,
      'Vérifier le mot de passe avec Argon2id',
      {
        [server]: [
          'Recalculer l’empreinte avec le mot de passe saisi et le sel enregistré',
          'Empreintes identiques : compte 42 authentifié',
        ],
      },
      'good',
    ),
  ];
}

export function flow(
  panels: readonly Panel[],
  [first, ...others]: readonly [Scenario, ...Scenario[]],
): Sequence {
  const zoneOrder: readonly SequenceZone[] = [
    'external',
    'client',
    'server',
    'identity',
    'delivery',
  ];
  const participants = panels
    .map(({ role, label, zone, title, lines }): SequenceParticipant => ({
      ...ROLES[role],
      key: role,
      label: label ?? ROLES[role].label,
      zone: zone ?? ROLES[role].zone,
      initial: { title, lines },
    }))
    .sort((a, b) => zoneOrder.indexOf(a.zone) - zoneOrder.indexOf(b.zone));

  const participant = (key: Role): SequenceParticipant => {
    const match = participants.find((entry) => entry.key === key);
    if (!match) throw new Error(`Participant absent du diagramme : ${key}`);
    return match;
  };

  const messages = (exchanges: readonly Exchange[]): SequenceMessage[] =>
    exchanges.map(({ from, to, message, section, artifact, changes, tone }): SequenceMessage => ({
      from: participant(from),
      to: participant(to),
      label: message,
      ...(section && { section }),
      ...(artifact && { illustration: ARTIFACTS[artifact] }),
      ...(tone && { tone }),
      notes: panels.flatMap(({ role }) => {
        const lines = changes?.[role];
        return lines ? [{ participant: participant(role), lines }] : [];
      }),
    }));

  const attempt = ({ exchanges, outcome }: Attempt): SequenceAttempt => ({
    outcome,
    messages: messages(exchanges),
  });

  const scenario = (definition: Scenario): SequenceScenario => ({
    label: definition.label,
    participants,
    ...attempt(definition),
    ...(definition.authentication && { authentication: messages(definition.authentication) }),
    ...(definition.rejection && { rejection: attempt(definition.rejection) }),
  });

  return { scenarios: [scenario(first), ...others.map(scenario)] };
}
