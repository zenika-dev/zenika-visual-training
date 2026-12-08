/*
 * Scène « CloudNativePG » : Cluster, réplication, bascule, sauvegardes, mise à jour.
 * Une fonction par étape de cours/19-cloudnativepg.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { createActor, setup } from 'xstate';
import { board, card, comp, cyl, K, MUTED, pad, pod, script, wire, type Board } from './lib/board';

const PG = '#336791';
const WAL = '#8fb3d9';

interface Pg {
  b: Board;
  /** Instances présentes (0, 1, 2 pour pg-1, pg-2, pg-3). */
  n: number;
  primary: number;
  down: Set<number>;
  version: string[];
  note: (string | null)[];
  svc: boolean;
  draw(): void;
  replicas(): number[];
}

const NODE_Y = [-13, -7, -1] as const;

function pg(w: World, o: { n?: number; svc?: boolean } = {}): Pg {
  const b = board(w);
  const s: Pg = {
    b,
    n: o.n ?? 3,
    primary: 0,
    down: new Set(),
    version: ['17.5', '17.5', '17.5'],
    note: [null, null, null],
    svc: o.svc ?? true,
    replicas: () => [0, 1, 2].filter((i) => i < s.n && i !== s.primary && !s.down.has(i)),
    draw() {
      b.put(comp('app', -17, -7, K.client, 'application'));
      NODE_Y.forEach((y, i) => {
        const off = s.down.has(i);
        b.put(
          pad('node-' + i, 1, y, 7, 4, 'node-' + (i + 1), {
            color: off ? '#e9e6e0' : K.node,
          }),
        );
        if (i < s.n) {
          const prim = i === s.primary;
          b.put(
            pod('pg-' + i, 2, y + 1.4, prim ? PG : WAL, {
              label: 'pg-' + (i + 1),
              badge: s.note[i] ?? (prim ? 'primaire' : 'réplica') + ' · ' + (s.version[i] ?? ''),
              badgeFill: prim ? COL.yellow : '#fff',
              down: off,
            }),
            cyl('pvc-' + i, 5.5, y + 2, {
              r: 0.55,
              h: 0.7,
              bands: 1,
              color: K.store,
              name: 'PVC',
              fs: 8,
            }),
          );
        } else b.del('pg-' + i, 'pvc-' + i);
      });
      if (s.svc) {
        b.put(
          comp('rw', -9, -10, K.svc, 'pg-rw', { fs: 9.5, label: 'écritures' }),
          comp('ro', -9, -3, K.svc, 'pg-ro', { fs: 9.5, label: 'lectures' }),
        );
        b.unwire('rw>pg-0', 'rw>pg-1', 'rw>pg-2', 'ro>pg-0', 'ro>pg-1', 'ro>pg-2');
        b.wire(
          wire('app', 'rw'),
          wire('app', 'ro'),
          s.down.has(s.primary) ? null : wire('rw', 'pg-' + s.primary, { color: PG }),
          ...s.replicas().map((r) => wire('ro', 'pg-' + r)),
        );
      } else b.del('rw', 'ro');
      b.draw();
    },
  };
  return s;
}

export default defineScene({
  legend: [
    [PG, 'primaire'],
    [WAL, 'réplica'],
    [K.svc, 'Service'],
  ],
  steps: {
    cluster(w) {
      const s = pg(w, { n: 0, svc: false });
      s.b.put(
        comp('op', -9, -16, COL.purple, 'opérateur', { fs: 9, label: 'CloudNativePG' }),
        card(
          'cr',
          -19,
          -1,
          'Cluster pg',
          [
            [['instances: ', MUTED], '3'],
            [['storage: ', MUTED], '20Gi'],
            [['status: ', MUTED], 'en création'],
          ],
          { w: 180 },
        ),
      );
      s.draw();
      s.b.draw(true);
      const grow = (i: number, text: string): [number, () => void] => [
        1400,
        () => {
          w.fly('op', 'node-' + i, { kind: 'req', color: COL.purple, text, dur: 0.8 });
          w.after(800, () => {
            s.n = i + 1;
            s.draw();
          });
        },
      ];
      script(w, [
        [600, () => w.flash('op', 'nouveau Cluster pg', COL.purple, { ms: 1200 })],
        grow(0, 'initdb'),
        grow(1, 'clone du primaire'),
        grow(2, 'clone du primaire'),
        [
          1600,
          () => {
            s.svc = true;
            s.b.put(
              comp('sec', -17, -14, K.secret, 'Secret', { fs: 9, label: 'pg-app' }),
              card(
                'cr',
                -19,
                -1,
                'Cluster pg',
                [
                  [['instances: ', MUTED], '3'],
                  [['storage: ', MUTED], '20Gi'],
                  [
                    ['status: ', MUTED],
                    ['Cluster in healthy state', COL.greenD, true],
                  ],
                ],
                { w: 220 },
              ),
            );
            s.draw();
            s.b.draw(true);
            w.flash('op', 'Services pg-rw, pg-ro, pg-r', K.svc, { ms: 1600 });
          },
        ],
      ]);
    },

    replication(w) {
      const s = pg(w);
      s.draw();
      s.b.draw(true);
      let k = 0;
      w.every(
        1400,
        () => {
          w.fly('app', 'rw', {
            kind: 'req',
            color: K.req,
            text: 'INSERT',
            dur: 0.5,
            onArrive: () => {
              w.fly('rw', 'pg-0', {
                kind: 'req',
                color: K.req,
                dur: 0.4,
                onArrive: () => {
                  for (const r of s.replicas())
                    w.fly('pg-0', 'pg-' + r, { kind: 'msg', color: WAL, text: 'WAL', dur: 0.6 });
                },
              });
            },
          });
        },
        500,
      );
      w.every(
        1100,
        () => {
          const r = s.replicas()[k++ % 2];
          if (r === undefined) return;
          w.fly('app', 'ro', {
            kind: 'req',
            color: COL.green,
            text: 'SELECT',
            dur: 0.5,
            onArrive: () => {
              w.fly('ro', 'pg-' + r, { kind: 'req', color: COL.green, dur: 0.4 });
            },
          });
        },
        900,
      );
    },

    failover(w) {
      const s = pg(w);
      s.draw();
      s.b.put(comp('op', -9, -16, COL.purple, 'opérateur', { fs: 9 })).draw(true);
      let ko = 0;
      w.every(
        900,
        () => {
          const p = s.primary;
          const alive = !s.down.has(p);
          w.fly('app', 'rw', {
            kind: 'req',
            color: alive ? K.req : COL.red,
            dur: 0.45,
            ...(alive ? {} : { failAt: 0.9 }),
            onArrive: () => {
              w.fly('rw', 'pg-' + p, { kind: 'req', color: K.req, dur: 0.35 });
            },
            onFail: () => {
              ko++;
            },
          });
        },
        400,
      );
      type FailoverEvent =
        | { type: 'CRASH' | 'RESTORE' | 'REWIND_FINISHED' }
        | { type: 'PRIMARY_PROMOTED'; node: number };
      const machine = setup<Record<string, never>, FailoverEvent>({}).createMachine({
        context: {},
        initial: 'healthy',
        states: {
          healthy: { on: { CRASH: 'promoting' } },
          promoting: {
            entry: ({ self }) => {
              const old = s.primary;
              const next = s.replicas()[0];
              if (next === undefined) return;
              s.down.add(old);
              w.burst('pg-' + old, 'fail');
              s.draw();
              w.after(1500, () => w.flash('op', 'primaire injoignable', COL.pink, { ms: 1200 }));
              w.after(2800, () => {
                w.fly('op', 'pg-' + next, {
                  kind: 'req',
                  color: COL.purple,
                  text: 'promote',
                  dur: 0.8,
                });
                w.after(900, () => self.send({ type: 'PRIMARY_PROMOTED', node: next }));
              });
            },
            on: {
              RESTORE: {
                actions: () => w.flash('op', 'bascule en cours…', COL.yellow, { ms: 1200 }),
              },
              PRIMARY_PROMOTED: {
                target: 'degraded',
                actions: ({ event }) => {
                  s.primary = event.node;
                  s.draw();
                  w.flash('rw', 'pg-rw → pg-' + (event.node + 1), K.svc, { ms: 1600 });
                },
              },
            },
          },
          degraded: { on: { RESTORE: 'rewinding' } },
          rewinding: {
            entry: ({ self }) => {
              const old = [...s.down][0];
              if (old === undefined) return;
              s.down.clear();
              s.note[old] = 'pg_rewind…';
              s.draw();
              w.after(1800, () => {
                s.note[old] = null;
                s.draw();
                w.fly('pg-' + s.primary, 'pg-' + old, {
                  kind: 'msg',
                  color: WAL,
                  text: 'WAL',
                  dur: 0.6,
                });
                self.send({ type: 'REWIND_FINISHED' });
              });
            },
            on: { REWIND_FINISHED: 'healthy' },
          },
        },
      });
      const actor = createActor(machine).start();
      w.onReset(() => actor.stop());
      const crash = (): void => actor.send({ type: 'CRASH' });
      w.after(3500, crash);
      w.controls([
        { label: 'Arrêter le nœud du primaire', danger: true, fn: crash },
        { label: 'Rétablir le nœud', fn: () => actor.send({ type: 'RESTORE' }) },
      ]);
      w.watch([
        ['p', 'Primaire', () => 'pg-' + (s.primary + 1)],
        ['ko', 'Écritures en échec', () => [ko, ko ? 'warn' : 'good']],
      ]);
    },

    sauvegardes(w) {
      const s = pg(w);
      let lost = false;
      let restored = false;
      let restoring = false;
      s.draw();
      const extra = (): void => {
        // une nouvelle perte efface la restauration précédente
        if (!restored) s.b.del('restore').unwire('s3>restore');
        s.b
          .put(
            cyl('s3', -9, -18, { r: 1.2, h: 1.4, bands: 3, color: COL.yellow, name: 'S3', fs: 9 }),
            card(
              'timeline',
              -20,
              2,
              'ce que contient le bucket',
              [
                [['base   ', MUTED], 'dimanche 02:00'],
                [['WAL    ', MUTED], 'dimanche 02:00 → maintenant'],
                lost
                  ? [['14:32  DROP TABLE commandes', COL.red, true]]
                  : [['restaurable à la seconde près', COL.greenD]],
                restored ? [['pg-restore : état de 14:31', COL.greenD, true]] : [''],
              ],
              { w: 250 },
            ),
            restored
              ? pod('restore', -2, -18, PG, {
                  label: 'pg-restore-1',
                  badge: 'targetTime 14:31',
                  badgeFill: COL.green,
                })
              : null,
          )
          .wire(wire('pg-0', 's3', { color: COL.yellow }), restored ? wire('s3', 'restore') : null)
          .draw();
      };
      extra();
      s.b.draw(true);
      w.every(
        1300,
        () => {
          w.fly('pg-0', 's3', { kind: 'msg', color: WAL, text: 'WAL', dur: 0.8, pop: false });
        },
        600,
      );
      w.every(
        9000,
        () => {
          w.fly('pg-1', 's3', {
            kind: 'msg',
            color: COL.yellow,
            text: 'sauvegarde de base',
            dur: 1.2,
          });
        },
        2500,
      );
      w.controls([
        {
          label: 'DROP TABLE accidentel',
          danger: true,
          fn: () => {
            if (lost && !restored) return;
            lost = true;
            restored = false;
            w.flash('pg-0', 'DROP TABLE commandes', COL.pink, { ms: 1400 });
            for (const r of s.replicas())
              w.fly('pg-0', 'pg-' + r, { kind: 'msg', color: COL.red, text: 'répliqué', dur: 0.6 });
            extra();
          },
        },
        {
          label: 'Restaurer à 14:31',
          fn: () => {
            if (restoring) return;
            if (!lost || restored) {
              w.flash('s3', 'rien à restaurer', COL.yellow, { ms: 1200 });
              return;
            }
            restoring = true;
            w.fly('s3', 'node-0', {
              kind: 'msg',
              color: COL.yellow,
              text: 'base + WAL jusqu’à 14:31',
              dur: 1.2,
              onArrive: () => {
                restoring = false;
                restored = true;
                extra();
              },
            });
          },
        },
      ]);
    },

    'mise-a-jour'(w) {
      const s = pg(w);
      s.draw();
      s.b.put(comp('op', -9, -16, COL.purple, 'opérateur', { fs: 9 })).draw(true);
      w.every(
        1000,
        () => {
          if (s.down.has(s.primary)) return;
          w.fly('app', 'rw', {
            kind: 'req',
            color: K.req,
            dur: 0.45,
            onArrive: () => {
              w.fly('rw', 'pg-' + s.primary, { kind: 'req', color: K.req, dur: 0.35 });
            },
          });
        },
        400,
      );
      /** Version mineure en cours (17.5) ; chaque mise à jour vise la suivante. */
      let minor = 5;
      const target = (): string => '17.' + String(minor + 1);
      const restart = (i: number, then: () => void): void => {
        const v = target();
        w.fly('op', 'pg-' + i, { kind: 'req', color: COL.purple, text: 'image ' + v, dur: 0.7 });
        w.after(800, () => {
          s.down.add(i);
          s.draw();
        });
        w.after(2200, () => {
          s.down.delete(i);
          s.version[i] = v;
          s.draw();
          then();
        });
      };
      type UpgradeEvent = {
        type: 'UPGRADE' | 'REPLICA_UPDATED' | 'PRIMARY_SWITCHED' | 'OLD_PRIMARY_UPDATED';
      };
      const upgrade = setup<
        { oldPrimary: number; newPrimary: number; otherReplica: number },
        UpgradeEvent
      >({});
      const machine = upgrade.createMachine({
        context: { oldPrimary: 0, newPrimary: 1, otherReplica: 2 },
        initial: 'idle',
        states: {
          idle: {
            on: {
              UPGRADE: {
                target: 'updatingFirstReplica',
                actions: [
                  upgrade.assign(() => ({
                    oldPrimary: s.primary,
                    newPrimary: s.primary === 0 ? 1 : 0,
                    otherReplica: s.primary === 2 ? 1 : 2,
                  })),
                  () => {
                    w.flash('op', 'réplicas d’abord', COL.yellow, { ms: 1200 });
                  },
                ],
              },
            },
          },
          updatingFirstReplica: {
            entry: ({ context, self }) =>
              restart(context.newPrimary, () => self.send({ type: 'REPLICA_UPDATED' })),
            on: { REPLICA_UPDATED: 'updatingSecondReplica' },
          },
          updatingSecondReplica: {
            entry: ({ context, self }) =>
              restart(context.otherReplica, () => self.send({ type: 'REPLICA_UPDATED' })),
            on: { REPLICA_UPDATED: 'switchingPrimary' },
          },
          switchingPrimary: {
            entry: ({ context, self }) => {
              w.flash('op', 'switchover', COL.yellow, { ms: 1200 });
              w.after(900, () => {
                s.primary = context.newPrimary;
                s.draw();
                w.flash('rw', 'pg-rw → pg-' + (context.newPrimary + 1), K.svc, { ms: 1400 });
                w.after(900, () => self.send({ type: 'PRIMARY_SWITCHED' }));
              });
            },
            on: { PRIMARY_SWITCHED: 'updatingOldPrimary' },
          },
          updatingOldPrimary: {
            entry: ({ context, self }) =>
              restart(context.oldPrimary, () => self.send({ type: 'OLD_PRIMARY_UPDATED' })),
            on: {
              OLD_PRIMARY_UPDATED: {
                target: 'idle',
                actions: () => {
                  w.flash('op', 'Cluster en ' + target(), COL.green, { ms: 1600 });
                  minor++;
                  buttons();
                },
              },
            },
          },
        },
      });
      const actor = createActor(machine).start();
      w.onReset(() => actor.stop());
      const start = (): void => {
        if (!actor.getSnapshot().matches('idle')) {
          w.flash('op', 'mise à jour en cours', '#fff', { ms: 900 });
          return;
        }
        actor.send({ type: 'UPGRADE' });
      };
      /** Le bouton propose toujours la version suivante. */
      const buttons = (): void => {
        w.controls([{ label: 'imageName ' + target(), fn: start }]);
      };
      w.after(2000, start);
      buttons();
    },
  },
});
