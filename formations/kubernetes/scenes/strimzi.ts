/*
 * Scène « Strimzi » : opérateurs, topics et utilisateurs, rolling update, Cruise Control, clients.
 * Une fonction par étape de cours/20-strimzi.md.
 */
import { COL } from '@en-mouvement/engine/iso';
import { defineScene } from '@en-mouvement/engine/types';
import type { World } from '@en-mouvement/engine/world';
import {
  block,
  board,
  card,
  comp,
  K,
  manifest,
  MUTED,
  pad,
  pod,
  script,
  tint,
  wire,
  type Board,
} from './lib/board';

const BROKER = '#2f3b52';
const CTRL = COL.purple;
const OP = COL.yellow;

/** Position d'un broker. */
const brokerAt = (i: number): { x: number; y: number } => ({ x: 2, y: -15 + i * 5.5 });

interface Kafka {
  b: Board;
  /** Partitions (topic, numéro, broker) ; la couleur suit la partition. */
  parts: { id: string; p: number; broker: number }[];
  brokers: number;
  down: Set<number>;
  note: (string | null)[];
  draw(): void;
}

function kafka(w: World, brokers = 3, parts = 6): Kafka {
  const b = board(w);
  const k: Kafka = {
    b,
    parts: [],
    brokers,
    down: new Set(),
    note: [],
    draw() {
      for (let i = 0; i < 4; i++) {
        const { x, y } = brokerAt(i);
        if (i >= k.brokers) {
          b.del('br-' + i, 'bp-' + i);
          continue;
        }
        const off = k.down.has(i);
        b.put(
          pad('bp-' + i, x, y, 8, 4, null, { color: off ? '#e9e6e0' : '#f3f4f8' }),
          pod('br-' + i, x + 0.6, y + 1.4, BROKER, {
            label: 'broker ' + i,
            down: off,
            badge: k.note[i] ?? null,
            badgeFill: COL.yellow,
          }),
        );
      }
      const seen = new Map<number, number>();
      for (const p of k.parts) {
        const n = seen.get(p.broker) ?? 0;
        seen.set(p.broker, n + 1);
        const { x, y } = brokerAt(p.broker);
        b.put(
          block(p.id, x + 2.4 + (n % 5) * 1.05, y + 0.7 + Math.floor(n / 5) * 1.3, {
            w: 0.8,
            d: 0.8,
            h: 0.45,
            color: tint(p.p),
            dim: k.down.has(p.broker),
          }),
        );
      }
      b.draw();
    },
  };
  // chaque partition a trois réplicas, répartis en tourniquet
  for (let p = 0; p < parts; p++)
    for (let r = 0; r < 3; r++) k.parts.push({ id: `p${p}-r${r}`, p, broker: (p + r) % brokers });
  return k;
}

export default defineScene({
  legend: [
    [OP, 'opérateurs Strimzi'],
    [CTRL, 'contrôleurs KRaft'],
    [BROKER, 'brokers'],
  ],
  steps: {
    operateurs(w) {
      const b = board(w);
      b.put(
        comp('op', -10, -12, OP, 'Cluster Operator', { fs: 8.5 }),
        manifest(
          'cr',
          -20,
          -4,
          'Kafka events',
          'kafka:\n  version: 4.1.0\nnodePools:\n  controllers: 3\n  brokers: 3',
          { w: 180 },
        ),
        pad('pool-c', 1, -16, 8, 4, 'KafkaNodePool controllers', { color: '#f4f0fb' }),
        pad('pool-b', 1, -8, 8, 4, 'KafkaNodePool brokers', { color: '#f3f4f8' }),
      ).wire(wire('op', 'pool-c'), wire('op', 'pool-b'));
      b.draw(true);
      const steps: [number, () => void][] = [];
      for (let i = 0; i < 3; i++)
        steps.push([
          700,
          () => {
            b.put(pod('c-' + i, 2 + i * 2.4, -14.6, CTRL, { label: 'controller-' + i })).draw();
            w.burst('c-' + i, 'ok');
          },
        ]);
      steps.push([
        900,
        () => {
          b.wire(wire('c-0', 'c-1', { color: CTRL }), wire('c-1', 'c-2', { color: CTRL })).draw();
          w.flash('pool-c', 'quorum KRaft élu', CTRL, { ms: 1400 });
        },
      ]);
      for (let i = 0; i < 3; i++)
        steps.push([
          700,
          () => {
            b.put(pod('b-' + i, 2 + i * 2.4, -6.6, BROKER, { label: 'broker-' + i })).draw();
            w.burst('b-' + i, 'ok');
          },
        ]);
      steps.push([
        900,
        () => {
          b.put(
            comp('eo', -10, -4, OP, 'Entity Operator', { fs: 8.5 }),
            card(
              'made',
              -10,
              3,
              'créés par l’opérateur',
              ['pods + PVC', 'Services (bootstrap, par broker)', 'certificats TLS', 'ConfigMaps'],
              { w: 230 },
            ),
          )
            .wire(wire('op', 'eo'))
            .draw();
          b.draw(true);
          w.flash('op', 'Kafka events : Ready', COL.green, { ms: 1600 });
        },
      ]);
      script(w, [[400, () => w.pulse('op')], ...steps]);
    },

    entites(w) {
      const k = kafka(w, 3, 6);
      let parts = 6;
      const draw = (): void => {
        k.b
          .put(
            comp('to', -9, -13, OP, 'Topic Operator', { fs: 8.5 }),
            comp('uo', -9, -2, OP, 'User Operator', { fs: 8.5 }),
            manifest(
              'topic',
              -21,
              -15,
              'KafkaTopic commandes',
              `partitions: ${parts}\nreplicas: 3`,
              { w: 170 },
            ),
            manifest(
              'user',
              -21,
              -4,
              'KafkaUser facturation',
              'authentication: scram\nacls: Read commandes',
              { w: 190 },
            ),
            comp('sec', -9, 5, K.secret, 'Secret', { fs: 9, label: 'facturation' }),
          )
          .wire(wire('to', 'br-0'), wire('uo', 'br-1'), wire('uo', 'sec'));
        k.draw();
      };
      draw();
      k.b.draw(true);
      script(w, [
        [
          900,
          () => w.fly('topic', 'to', { kind: 'msg', color: OP, text: 'nouveau topic', dur: 0.7 }),
        ],
        [
          900,
          () => w.fly('to', 'br-0', { kind: 'req', color: OP, text: 'CreateTopics', dur: 0.7 }),
        ],
        [
          1200,
          () =>
            w.fly('user', 'uo', { kind: 'msg', color: OP, text: 'nouvel utilisateur', dur: 0.7 }),
        ],
        [
          900,
          () => {
            w.fly('uo', 'br-1', { kind: 'req', color: OP, text: 'SCRAM + ACL', dur: 0.7 });
            w.fly('uo', 'sec', { kind: 'msg', color: K.secret, text: 'mot de passe', dur: 0.7 });
          },
        ],
      ]);
      const resize = (n: number): void => {
        if (n < parts) {
          w.fly('to', 'br-0', {
            kind: 'req',
            color: COL.red,
            text: 'réduire',
            dur: 0.7,
            failAt: 0.85,
          });
          w.after(800, () => {
            w.flash('to', 'refusé : on ne retire pas de partitions', COL.pink, { ms: 1800 });
          });
          return;
        }
        parts = n;
        draw();
        w.fly('to', 'br-0', {
          kind: 'req',
          color: OP,
          text: 'CreatePartitions',
          dur: 0.7,
          onArrive: () => {
            for (let p = k.parts.length / 3; p < n; p++)
              for (let r = 0; r < 3; r++)
                k.parts.push({ id: `p${p}-r${r}`, p, broker: (p + r) % 3 });
            k.draw();
          },
        });
      };
      w.controls([
        { label: 'partitions: 9', fn: () => resize(9) },
        { label: 'partitions: 3', danger: true, fn: () => resize(3) },
      ]);
    },

    rolling(w) {
      const k = kafka(w, 3, 6);
      let ko = 0;
      k.b.put(
        comp('prod', -12, -9, K.client, 'producteur', { label: 'acks=all' }),
        comp('op', -12, -16, OP, 'Cluster Operator', { fs: 8.5 }),
        card('isr', -21, -2, 'min.insync.replicas', [['2 sur 3 réplicas']], { w: 170 }),
      );
      k.b.wire(wire('prod', 'br-0'), wire('prod', 'br-1'), wire('prod', 'br-2'));
      k.draw();
      k.b.draw(true);
      let n = 0;
      w.every(
        700,
        () => {
          const p = n++ % 6;
          const leader = [0, 1, 2].map((r) => (p + r) % 3).find((br) => !k.down.has(br));
          const isr = [0, 1, 2].filter((r) => !k.down.has((p + r) % 3)).length;
          const ok = leader !== undefined && isr >= 2;
          w.fly('prod', 'br-' + String(leader ?? p % 3), {
            kind: 'req',
            color: ok ? tint(p) : COL.red,
            dur: 0.5,
            ...(ok ? {} : { failAt: 0.85 }),
            onFail: () => {
              ko++;
              w.flash('prod', 'NotEnoughReplicas', COL.pink, { ms: 700 });
            },
          });
        },
        400,
      );
      let busy = false;
      const roll = (): void => {
        if (busy) return;
        busy = true;
        const order = [1, 2, 0]; // le contrôleur actif en dernier
        const next = (j: number): void => {
          const br = order[j];
          if (br === undefined) {
            busy = false;
            w.flash('op', 'rolling terminé', COL.green, { ms: 1400 });
            return;
          }
          script(w, [
            [
              0,
              () => {
                k.note[br] = 'vérifie les ISR';
                k.draw();
                w.fly('op', 'br-' + br, { kind: 'req', color: OP, dur: 0.6 });
              },
            ],
            [
              1100,
              () => {
                k.note[br] = 'redémarre';
                k.down.add(br);
                k.draw();
              },
            ],
            [
              2000,
              () => {
                k.down.delete(br);
                k.note[br] = 'rattrape';
                k.draw();
              },
            ],
            [
              1200,
              () => {
                k.note[br] = null;
                k.draw();
                next(j + 1);
              },
            ],
          ]);
        };
        next(0);
      };
      const brutal = (): void => {
        if (busy) return;
        busy = true;
        k.down.add(0);
        k.down.add(1);
        w.burst('br-0', 'fail');
        w.burst('br-1', 'fail');
        k.draw();
        w.after(4000, () => {
          k.down.clear();
          k.draw();
          busy = false;
        });
      };
      w.after(2500, roll);
      w.controls([
        { label: 'Changer la configuration', fn: roll },
        { label: 'kubectl delete de 2 brokers', danger: true, fn: brutal },
      ]);
      w.watch([['ko', 'Écritures refusées', () => [ko, ko ? 'bad' : 'good']]]);
    },

    'cruise-control'(w) {
      const k = kafka(w, 3, 4);
      let proposal = false;
      const draw = (): void => {
        k.b.put(
          comp('cc', -12, -10, OP, 'Cruise Control', { fs: 8.5 }),
          card(
            'reb',
            -22,
            -2,
            'KafkaRebalance ajout-broker-4',
            k.brokers < 4
              ? [[['en attente d’un broker 4', MUTED]]]
              : proposal
                ? [
                    [
                      ['état : ', MUTED],
                      ['ProposalReady', COL.greenD, true],
                    ],
                    '4 réplicas à déplacer',
                    [['annotate rebalance=approve', MUTED]],
                  ]
                : [[['état : ', MUTED], 'calcul…']],
            { w: 230 },
          ),
        );
        k.draw();
      };
      draw();
      k.b.draw(true);
      const counts = (): number[] =>
        [0, 1, 2, 3].map((br) => k.parts.filter((p) => p.broker === br).length);
      const add = (): void => {
        if (k.brokers === 4) return;
        k.brokers = 4;
        k.note[3] = 'vide';
        draw();
        w.burst('br-3', 'ok');
        w.after(1500, () => {
          w.fly('cc', 'br-0', { kind: 'req', color: OP, text: 'métriques', dur: 0.6 });
          w.after(900, () => {
            proposal = true;
            draw();
          });
        });
      };
      const approve = (): void => {
        if (!proposal) return;
        proposal = false;
        k.note[3] = null;
        const moves = [0, 1, 2]
          .map((br) =>
            k.parts.find(
              (p) => p.broker === br && !k.parts.some((q) => q.p === p.p && q.broker === 3),
            ),
          )
          .filter((p) => p !== undefined);
        moves.push(...k.parts.filter((p) => p.broker === 0 && !moves.includes(p)).slice(0, 1));
        moves.forEach((p, i) => {
          w.after(i * 700, () => {
            w.fly(p.id, 'br-3', {
              kind: 'msg',
              color: tint(p.p),
              dur: 0.9,
              onArrive: () => {
                p.broker = 3;
                draw();
              },
            });
          });
        });
      };
      w.after(1500, add);
      w.controls([
        { label: 'Ajouter un broker', fn: add },
        { label: 'Approuver le plan', fn: approve },
        {
          label: 'Rejouer',
          fn: () => {
            const fresh = kafka(w, 3, 4);
            k.parts = fresh.parts;
            k.brokers = 3;
            k.note = [];
            proposal = false;
            draw();
          },
        },
      ]);
      w.watch([['r', 'Réplicas par broker', () => counts().slice(0, k.brokers).join(' · ')]]);
    },

    clients(w) {
      const k = kafka(w, 3, 3);
      k.b.put(
        comp('app', -12, -13, K.client, 'app interne', { label: 'events-kafka-bootstrap:9093' }),
        comp('ext', -20, -3, K.client, 'client externe', { fs: 9 }),
        ...[0, 1, 2].map((i) =>
          comp('lb-' + i, -11, -6 + i * 3, K.svc, 'LB ' + i, { fs: 9, w: 1.8, d: 1.2, h: 0.6 }),
        ),
        comp('connect', -12, 8, COL.green, 'KafkaConnect', { fs: 8.5, label: 'vers PostgreSQL' }),
      );
      k.b.wire(
        wire('app', 'br-0'),
        ...[0, 1, 2].flatMap((i) => [wire('ext', 'lb-' + i), wire('lb-' + i, 'br-' + i)]),
        wire('connect', 'br-2'),
      );
      k.draw();
      k.b.draw(true);
      let n = 0;
      w.every(
        900,
        () => {
          const i = n++ % 3;
          w.fly('app', 'br-' + i, { kind: 'req', color: tint(i), dur: 0.7, pop: false });
          w.fly('ext', 'lb-' + i, {
            kind: 'req',
            color: K.req,
            dur: 0.5,
            onArrive: () => {
              w.fly('lb-' + i, 'br-' + i, { kind: 'req', color: K.req, dur: 0.4 });
            },
          });
        },
        500,
      );
      w.every(
        2400,
        () => {
          w.fly('br-2', 'connect', { kind: 'msg', color: COL.green, text: 'commandes', dur: 0.8 });
        },
        1200,
      );
    },
  },
});
