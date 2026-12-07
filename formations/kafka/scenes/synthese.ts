/*
 * Scène « Synthèse » : le voyage complet d'une commande, en 10 stations.
 * Une fonction par étape de src/cours/08-synthese.md.
 */
import {
  defineScene,
  type BlockSpec,
  type IconName,
  type LinkSpec,
  type RichLine,
} from '@zenika-visual-training/engine/types';
import type { Timer } from '@zenika-visual-training/engine/world';
import { createActor, setup } from 'xstate';
import { COL, INK } from '@zenika-visual-training/engine/iso';
import { cycle, enc, hex, murmur2, avroOrder, MUTED, PURPLE_D, type Order } from './lib/kit';

const order: Order = { id: 42, client: 'alice', total: 19.9 };
const avro = avroOrder(order);
const hsh = murmur2(enc('alice'));
const pos = hsh & 0x7fffffff,
  part = pos % 3;

interface Station {
  /** Titre de la station. */
  t: string;
  /** Couleur du bloc et du paquet. */
  f: string;
  /** Forme de la donnée qui voyage vers la station suivante. */
  pill: string;
  /** Lignes de l'inspecteur. */
  d: readonly RichLine[];
}
const ST: readonly Station[] = [
  {
    t: 'Objet',
    f: COL.orange,
    pill: 'Order',
    d: [
      [['Order order = new Order(42, "alice", 19.9);', INK, true]],
      [['producer.send(new ProducerRecord<>(', INK]],
      [['    "commandes", order.client(), order));', INK]],
      [['Un objet Java en mémoire. send() rend la main tout de suite.', MUTED]],
    ],
  },
  {
    t: 'Sérialisation',
    f: COL.yellow,
    pill: `${avro.length} octets`,
    d: [
      [
        ['clé     ', MUTED],
        [hex(enc('alice')).join(' '), INK, true],
        ['   "alice"', MUTED],
      ],
      [
        ['valeur  ', MUTED],
        ['00 ', COL.red, true],
        ['00 00 00 07 ', PURPLE_D, true],
        [hex(avro.slice(5, 12)).join(' '), INK, true],
      ],
      [
        ['        ', MUTED],
        [hex(avro.slice(12)).join(' '), INK, true],
      ],
      [['magic, id du schéma (7), puis 42, "alice", 19.9', MUTED]],
    ],
  },
  {
    t: 'Partitioner',
    f: COL.blue,
    pill: 'P' + part,
    d: [
      [
        ['murmur2("alice") = ', INK],
        [String(hsh | 0), INK, true],
      ],
      [
        [`${pos} % 3 = `, INK],
        [String(part), COL.red, true],
        [`  → partition ${part}`, INK, true],
      ],
      [['Même clé ⇒ même partition ⇒ ordre garanti pour alice.', MUTED]],
    ],
  },
  {
    t: 'Accumulator',
    f: COL.purple,
    pill: 'batch ×5',
    d: [
      [[`Le record attend dans le batch de P${part}.`, INK]],
      [['batch.size = 16 Ko · linger.ms = 5', INK, true]],
      [['RecordBatch { producerId=4001, baseSequence=17 }', INK, true]],
      [['En-tête commun, deltas en varints par record.', MUTED]],
    ],
  },
  {
    t: 'Compression',
    f: COL.pink,
    pill: 'lz4 · 0,8 Ko',
    d: [
      [['Le batch entier est compressé en lz4.', INK]],
      [['1,9 Ko → 0,8 Ko', INK, true]],
      [['Moins de réseau, de réplication et de disque.', INK]],
      [["Compressé de bout en bout, jusqu'au consumer.", MUTED]],
    ],
  },
  {
    t: 'Broker leader',
    f: COL.blue,
    pill: 'offset 1287',
    d: [
      [[`Le leader de P${part} (broker 1) attribue les offsets.`, INK]],
      [
        ["Notre commande devient l'offset ", INK],
        ['1287', COL.red, true],
      ],
      [['Ajout en fin du segment actif, écriture séquentielle.', INK]],
      [['Le batch reste compressé dans la partition.', MUTED]],
    ],
  },
  {
    t: 'Réplication',
    f: COL.blue,
    pill: 'ISR 3/3',
    d: [
      [['Les followers (brokers 2 et 3) le recopient par fetch.', INK]],
      [
        ["Tout l'ISR l'a : high watermark → ", INK],
        ['1288', COL.red, true],
      ],
      [['Le message devient lisible par les consumers.', INK]],
      [[`acks=all : callback → RecordMetadata(P${part}, 1287)`, COL.greenD, true]],
    ],
  },
  {
    t: 'Fetch',
    f: COL.green,
    pill: 'fetch 1287',
    d: [
      [['Le groupe facturation appelle poll() :', INK]],
      [[`« P${part} à partir de l'offset 1287 »`, INK, true]],
      [['Le broker renvoie les octets, toujours compressés.', INK]],
      [['Le consumer choisit son rythme (modèle pull).', MUTED]],
    ],
  },
  {
    t: 'Désérialisation',
    f: COL.purple,
    pill: 'Order',
    d: [
      [['Le client décompresse le batch, lit chaque record.', INK]],
      [['Schéma 7 : demandé une fois au Schema Registry,', INK]],
      [['puis gardé en cache.', INK]],
      [['Order{id=42, client="alice", total=19.9}', COL.greenD, true]],
    ],
  },
  {
    t: 'Traitement',
    f: COL.green,
    pill: 'commit 1288',
    d: [
      [["L'application traite la commande.", INK]],
      [['Commit dans __consumer_offsets :', INK]],
      [
        [`(facturation, commandes-${part}) = `, INK, true],
        ['1288', COL.red, true],
      ],
      [["Le message reste dans le log jusqu'à la rétention.", MUTED]],
    ],
  },
];
const N = ST.length;
const stationAt = (i: number): Station => cycle(ST, i);
const ZONE = (i: number): string =>
  i < 5 ? 'dans le KafkaProducer' : i < 7 ? 'dans le cluster' : 'dans le KafkaConsumer';

/* deux rangées : le producer à l'arrière (vers +x), le retour côté consumer à l'avant (vers −x) */
const SX = 4;
const at = (i: number): { x: number; y: number } =>
  i < 5 ? { x: -12 + i * SX, y: -5.5 } : { x: -12 + (9 - i) * SX, y: 2 };
/** Pictogramme de chaque station, dans l'ordre du voyage. */
const STATION_ICONS: readonly IconName[] = [
  'box',
  'code',
  'route',
  'layers',
  'compress',
  'server',
  'copy',
  'inbox',
  'code',
  'cpu',
];
const station = (s: Station, i: number): BlockSpec => ({
  id: 'st' + i,
  type: 'block',
  icon: cycle(STATION_ICONS, i),
  ...at(i),
  w: 2.4,
  d: 2,
  color: s.f,
  dot: s.f,
  label: `${i + 1}. ${s.t}`,
  labelFill: i === 0 ? COL.yellow : '#fff',
});
const linkOf = (i: number): LinkSpec => {
  const base = {
    id: 'l' + i,
    from: 'st' + i,
    to: 'st' + (i + 1),
    via: 'direct',
    flow: true,
  } as const;
  if (i === 4) return { ...base, fromAt: 'f', toAt: 'n' };
  return i < 4 ? { ...base, fromAt: 'e', toAt: 's' } : { ...base, fromAt: 's', toAt: 'e' };
};

export default defineScene({
  legend: [
    [COL.orange, 'producer'],
    [COL.blue, 'cluster'],
    [COL.green, 'consumer · groupe facturation'],
  ],
  steps: {
    voyage(w) {
      const x0 = -12.6,
        xEnd = -12 + 4 * SX + 3;
      w.scene(
        [
          {
            id: 'pad-p',
            type: 'pad',
            x: x0,
            y: -6.1,
            w: xEnd - x0,
            d: 3.2,
            color: '#f6ecd0',
            label: 'KafkaProducer',
            labelAt: 'back',
          },
          {
            id: 'pad-b',
            type: 'pad',
            x: -12 + 3 * SX - 0.6,
            y: 1.4,
            w: SX + 3.6,
            d: 3.2,
            color: '#e3ecf6',
            label: 'cluster · broker leader + 2 followers',
            labelAt: 'front',
          },
          { id: 'pad-c', type: 'pad', x: x0, y: 1.4, w: 2 * SX + 3.6, d: 3.2, color: '#e6f1dd' },
          ...ST.map(station),
          {
            id: 'insp',
            type: 'card',
            x: 0,
            y: 0,
            dx: 90,
            dy: -330,
            w: 420,
            h: 150,
            fs: 13,
            lh: 20,
            title: '',
            sub: '',
            lines: [],
          },
        ],
        ST.slice(0, N - 1).map((_, i) => linkOf(i)),
        { fit: true },
      );

      const show = (i: number): void => {
        const s = stationAt(i);
        ST.forEach((_, j) => {
          w.set('st' + j, { labelFill: j === i ? COL.yellow : '#fff' });
        });
        w.set('insp', {
          title: `Station ${i + 1} / ${N} : ${s.t}`,
          sub: ZONE(i),
          lines: s.d,
          fill: i === N - 1 ? '#eef7e8' : COL.white,
        });
        w.pulse('st' + i);
        w.pulse('insp');
      };
      type VoyageEvent = { type: 'ADVANCE' | 'PACKET_ARRIVED' | 'PACKET_DROPPED' };
      const voyage = setup<{ station: number; loops: number }, VoyageEvent>({});
      let timer: Timer | null = null;
      const machine = voyage.createMachine({
        context: { station: 0, loops: 0 },
        initial: 'atStation',
        states: {
          atStation: {
            exit: () => {
              timer?.kill();
              timer = null;
            },
            on: {
              ADVANCE: [
                {
                  guard: ({ context }) => context.station === N - 1,
                  target: 'atStation',
                  reenter: true,
                  actions: [
                    voyage.assign({ station: 0, loops: ({ context }) => context.loops + 1 }),
                    ({ self }) => {
                      show(0);
                      timer = w.after(3200, () => self.send({ type: 'ADVANCE' }));
                    },
                  ],
                },
                { target: 'inTransit' },
              ],
            },
          },
          inTransit: {
            entry: ({ context, self }) => {
              const i = context.station;
              const s = stationAt(i);
              w.send('l' + i, {
                text: s.pill,
                color: s.f,
                fs: 9.5,
                dur: 0.9,
                onArrive: () => self.send({ type: 'PACKET_ARRIVED' }),
                onDrop: () => self.send({ type: 'PACKET_DROPPED' }),
              });
            },
            on: {
              PACKET_ARRIVED: {
                target: 'atStation',
                actions: [
                  voyage.assign({ station: ({ context }) => context.station + 1 }),
                  ({ context, self }) => {
                    show(context.station);
                    timer = w.after(3600, () => self.send({ type: 'ADVANCE' }));
                  },
                ],
              },
              PACKET_DROPPED: { target: 'atStation' },
            },
          },
        },
      });
      const actor = createActor(machine).start();
      w.onReset(() => actor.stop());
      const advance = (): void => actor.send({ type: 'ADVANCE' });
      const read = () => actor.getSnapshot().context;
      show(0);
      timer = w.after(3000, advance);

      w.watch([
        ['station', 'Station', () => `${read().station + 1} / ${N}`],
        ['forme', 'Forme de la donnée', () => stationAt(read().station).pill],
        ['zone', 'Où', () => ZONE(read().station).replace('dans le ', '')],
        ['tours', 'Tours', () => read().loops],
      ]);
      w.controls([{ label: 'Station suivante', fn: advance }]);
    },
  },
});
