import { COL } from '@zenika-visual-training/engine/iso';
import type {
  BlockSpec,
  CardSpec,
  CylSpec,
  IconName,
  Legend,
  LinkSpec,
  RichLine,
  Spec,
} from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { assertEvent, createActor, setup } from 'xstate';

/*
 * Vocabulaire visuel des scènes Kafka Streams : une forme par rôle, pour qu'on reconnaisse
 * d'un coup d'œil ce que fait chaque nœud de la topologie.
 *
 *   topic      dalle plate (une file d'enregistrements) : bleu en entrée, vert en sortie
 *   opération  cube jaune avec le pictogramme de l'opération (filtre, jointure, somme…)
 *   état       cylindre violet : store local, KTable
 *   fenêtre    bac violet avec une horloge
 *   instance   bloc gris haut : l'application qui exécute les tâches
 *
 * Le nom (API) est sur la plaque ; la pastille `note` dit en mots simples ce que fait le nœud.
 */
export const STREAM_LEGEND: Legend = [
  [COL.blue, 'topic d’entrée'],
  [COL.yellow, 'opération'],
  [COL.purple, 'état (store, table, fenêtre)'],
  [COL.green, 'topic de sortie'],
];

/** Position sur la grille de la topologie (colonne = ordre du flux, rangée = branche). */
const at = (column: number, row: number, w: number, d: number): { x: number; y: number } => ({
  x: column * 4 + row * 3 - w / 2,
  y: -column * 4 + row * 3 - d / 2,
});
const withNote = (note: string | undefined): { note?: string } =>
  note === undefined ? {} : { note };

export type TopicRole = 'source' | 'sink' | 'internal' | 'error';
const TOPIC: Record<TopicRole, { color: string; icon: IconName }> = {
  source: { color: COL.blue, icon: 'queue' },
  sink: { color: COL.green, icon: 'queue' },
  internal: { color: '#b9c6ee', icon: 'route' },
  error: { color: COL.pink, icon: 'alert' },
};

/** Un topic Kafka : une dalle plate, comme une file d'enregistrements. */
export function topic(
  id: string,
  label: string,
  column: number,
  row: number,
  role: TopicRole = 'source',
  note?: string,
): BlockSpec {
  const { color, icon } = TOPIC[role];
  return {
    id,
    label,
    type: 'block',
    ...at(column, row, 2.6, 2.6),
    w: 2.6,
    d: 2.6,
    h: 0.45,
    color,
    icon,
    ...withNote(note),
  };
}

export type OpKind =
  | 'filter'
  | 'map'
  | 'key'
  | 'join'
  | 'aggregate'
  | 'branch'
  | 'route'
  | 'process'
  | 'convert'
  | 'clock'
  | 'send'
  | 'test'
  | 'check'
  | 'task';
const OP_ICON: Record<OpKind, IconName> = {
  filter: 'filter',
  map: 'swap',
  key: 'key',
  join: 'merge',
  aggregate: 'sum',
  branch: 'split',
  route: 'route',
  process: 'gear',
  convert: 'code',
  clock: 'clock',
  send: 'send',
  test: 'terminal',
  check: 'check',
  task: 'cpu',
};

/** Une opération de la topologie : un cube jaune avec le pictogramme de ce qu'elle fait. */
export function op(
  id: string,
  label: string,
  column: number,
  row: number,
  kind: OpKind,
  note?: string,
): BlockSpec {
  return {
    id,
    label,
    type: 'block',
    ...at(column, row, 2, 2),
    w: 2,
    d: 2,
    h: 1.4,
    color: COL.yellow,
    icon: OP_ICON[kind],
    ...withNote(note),
  };
}

/** Un état local (store RocksDB) ou une table : un cylindre violet. */
export function store(
  id: string,
  label: string,
  column: number,
  row: number,
  note?: string,
  kind: 'store' | 'table' = 'store',
): CylSpec {
  return {
    id,
    label,
    type: 'cyl',
    ...at(column, row, 2.2, 2.2),
    r: 1.1,
    h: 1.5,
    bands: kind === 'table' ? 2 : 0,
    color: COL.purple,
    icon: kind === 'table' ? 'grid' : 'database',
    ...withNote(note),
  };
}

/** Une KTable ou GlobalKTable : un état qu'on consulte par clé. */
export const table = (
  id: string,
  label: string,
  column: number,
  row: number,
  note?: string,
): CylSpec => store(id, label, column, row, note, 'table');

/** Une fenêtre de temps : un bac violet qui accumule, avec une horloge. */
export function window(
  id: string,
  label: string,
  column: number,
  row: number,
  note?: string,
): BlockSpec {
  return {
    id,
    label,
    type: 'block',
    ...at(column, row, 2.6, 2),
    w: 2.6,
    d: 2,
    h: 0.9,
    color: COL.purple,
    icon: 'clock',
    ...withNote(note),
  };
}

/** Une instance de l'application Kafka Streams : un bloc gris, plus haut que les opérations. */
export function instance(
  id: string,
  label: string,
  column: number,
  row: number,
  note?: string,
): BlockSpec {
  return {
    id,
    label,
    type: 'block',
    ...at(column, row, 2.2, 2.2),
    w: 2.2,
    d: 2.2,
    h: 2.2,
    color: '#d9d6cf',
    icon: 'server',
    ...withNote(note),
  };
}

export function panel(
  id: string,
  title: string,
  dx: number,
  dy: number,
  lines: readonly RichLine[],
  w = 250,
): CardSpec {
  return { id, title, type: 'card', x: 0, y: 0, dx, dy, w, h: 66, lines, fs: 12, lh: 16 };
}

export function diagram(
  w: World,
  nodes: readonly Spec[],
  edges: readonly (readonly [string, string])[],
): void {
  const links: LinkSpec[] = edges.map(([from, to]) => ({
    id: `${from}>${to}`,
    from,
    to,
    via: 'direct',
  }));
  w.scene(nodes, links, { fit: true });
}

type Hop = readonly [from: string, to: string, text: string, color?: string];
export type Play = (hops: readonly Hop[], done?: () => void) => void;

type JourneyEvent =
  | { type: 'SEND'; hops: readonly Hop[]; done?: () => void }
  | { type: 'FINISHED' };

const journey = setup<Record<string, never>, JourneyEvent>({});

/** Un enregistrement voyage à la fois pour garder les manipulations reproductibles. */
export function journeyPlayer(w: World): Play {
  const actor = createActor(
    journey.createMachine({
      context: {},
      initial: 'ready',
      states: {
        ready: {
          on: {
            SEND: {
              target: 'moving',
              actions: ({ event, self }) => {
                assertEvent(event, 'SEND');
                const finish = (): void => self.send({ type: 'FINISHED' });
                const move = (index: number): void => {
                  const hop = event.hops[index];
                  if (!hop) {
                    event.done?.();
                    finish();
                    return;
                  }
                  const [from, to, text, color = COL.blue] = hop;
                  w.fly(from, to, {
                    text,
                    color,
                    dur: 0.52,
                    onArrive: () => move(index + 1),
                    onDrop: finish,
                  });
                };
                move(0);
              },
            },
          },
        },
        moving: { on: { FINISHED: 'ready' } },
      },
    }),
  ).start();
  w.onReset(() => actor.stop());
  return (hops, done) => {
    actor.send({ type: 'SEND', hops, ...(done === undefined ? {} : { done }) });
  };
}
