/*
 * Scène « Le protocole de groupe » : eager, cooperative, KIP-848, liveness, static membership, threads.
 * Une fonction par étape de src/cours/07-groupes.md.
 */
import {
  defineScene,
  type Control,
  type Legend,
  type Seg,
  type RichLine,
  type Spec,
} from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { COL, INK } from '@zenika-visual-training/engine/iso';
import { groupSim, KEYC, type GroupConfig, type GroupSim } from './lib/kit';

const LEG: Legend = [
  [COL.yellow, 'join / plan / sync', 'signal'],
  [COL.greenD, '▲ position du groupe'],
];
const fac = (o: Partial<GroupConfig> = {}): GroupConfig => ({
  id: 'fac',
  name: 'facturation',
  consumers: 2,
  ...o,
});
const addRemove = (st: GroupSim): Control[] => [
  {
    label: '+ consumer',
    fn: () => {
      st.add();
    },
  },
  {
    label: '− consumer',
    fn: () => {
      st.remove();
    },
  },
];
const stats = (w: World, st: GroupSim): void => {
  const g = st.group();
  w.watch([
    [
      'lag',
      'Lag total',
      () => {
        const l = st.lag(g);
        return [l, l > 14 ? 'warn' : l < 5 ? 'good' : ''] as const;
      },
    ],
    [
      'act',
      'Consumers actifs',
      () => `${st.members(g).filter((c) => c.parts.length).length} / ${g.cons.length}`,
    ],
    ['rb', 'Rebalances', () => g.rbCount],
    [
      'etat',
      'Groupe',
      () =>
        g.rb
          ? st.proto === 'eager'
            ? (["à l'arrêt", 'bad'] as const)
            : (['rebalance', 'warn'] as const)
          : (['consomme', 'good'] as const),
    ],
  ]);
};

export default defineScene({
  legend: LEG,
  steps: {
    eager(w) {
      const st = groupSim(w, {
        protocol: 'eager',
        rate: 380,
        proc: 650,
        maxPoll: 2,
        max: 5,
        groups: [fac()],
      });
      stats(w, st);
      w.controls(addRemove(st));
    },

    cooperative(w) {
      const st = groupSim(w, {
        protocol: 'coop',
        rate: 380,
        proc: 650,
        maxPoll: 2,
        max: 5,
        groups: [fac()],
      });
      stats(w, st);
      w.controls(addRemove(st));
    },

    kip848(w) {
      const st = groupSim(w, {
        protocol: 'consumer',
        heartbeats: true,
        rate: 380,
        proc: 650,
        maxPoll: 2,
        max: 5,
        groups: [fac()],
      });
      w.legend([
        ['#d9d2c3', 'heartbeat', 'signal'],
        [COL.green, '+P partition gagnée'],
        [COL.pink, '−P partition perdue'],
      ]);
      stats(w, st);
      w.controls(addRemove(st));
    },

    liveness(w) {
      const st = groupSim(w, {
        protocol: 'consumer',
        heartbeats: true,
        rate: 400,
        proc: 650,
        maxPoll: 2,
        sessionTimeout: 3000,
        maxPollInterval: 3200,
        max: 4,
        groups: [fac({ consumers: 3 })],
      });
      w.legend([
        ['#d9d2c3', 'heartbeat', 'signal'],
        [COL.pink, 'exclusion'],
      ]);
      stats(w, st);
      w.controls([
        {
          label: 'Crash',
          danger: true,
          fn: () => {
            st.crash();
          },
        },
        {
          label: 'Traitement trop long',
          fn: () => {
            st.slow();
          },
        },
        {
          label: '+ consumer',
          fn: () => {
            st.add();
          },
        },
      ]);
    },

    static(w) {
      const opt = { isStatic: true };
      const st = groupSim(w, {
        protocol: 'eager',
        isStatic: () => opt.isStatic,
        rate: 400,
        proc: 600,
        maxPoll: 2,
        groups: [fac({ consumers: 3, cname: 'instance' })],
      });
      stats(w, st);
      w.controls([
        {
          label: 'static membership : OFF',
          on: () => !opt.isStatic,
          fn: () => {
            opt.isStatic = false;
          },
        },
        {
          label: 'static membership : ON',
          on: () => opt.isStatic,
          fn: () => {
            opt.isStatic = true;
          },
        },
        {
          label: 'Redémarrer un consumer',
          fn: () => {
            st.restart();
          },
        },
      ]);
    },

    threads(w) {
      interface Msg {
        n: number;
        label: string;
      }
      const st = {
        pool: false,
        n: 0,
        pos: 0,
        out: [] as Seg[],
        bad: 0,
        lastDone: 0,
        busy: false,
        wi: 0,
      };
      const col = KEYC.alice;
      const outLines = (): RichLine[] => [
        st.out.slice(0, 10),
        st.out.slice(10),
        '',
        [
          [
            st.bad ? `${st.bad} message(s) traité(s) dans le désordre` : 'ordre respecté ✓',
            st.bad ? COL.red : COL.greenD,
            true,
          ],
        ],
      ];
      const draw = (fit = false): void => {
        const workers: Spec[] = st.pool
          ? [0, 1, 2].map((i): Spec => ({
              id: 'w' + i,
              type: 'block',
              icon: 'cpu',
              x: 7.5,
              y: -4.5 + i * 3.2,
              w: 2,
              d: 1.6,
              color: COL.blue,
              label: 'worker ' + (i + 1),
              labelAt: 'right',
            }))
          : [];
        w.scene(
          [
            { id: 'p0', type: 'log', x: -12, y: 0, cells: 12, label: 'P0' },
            {
              id: 'cons',
              type: 'block',
              icon: 'inbox',
              x: 2,
              y: -0.6,
              w: 2.6,
              color: COL.green,
              label: 'KafkaConsumer · 1 thread',
              dot: COL.green,
            },
            ...workers,
            {
              id: 'out',
              type: 'card',
              x: 14,
              y: 4,
              dx: 10,
              dy: -60,
              w: 300,
              h: 110,
              title: 'Ordre de traitement',
              sub: st.pool ? 'pool de threads' : 'boucle unique',
              lines: outLines(),
            },
          ],
          [],
          { fit },
        );
      };
      draw(true);
      w.every(
        600,
        () => {
          const n = ++st.n;
          w.append('p0', { color: col, label: 'a' + n, n });
        },
        0,
      );
      const done = (m: Msg): void => {
        const late = m.n < st.lastDone;
        if (late) st.bad++;
        st.out.push([m.label + ' ', late ? COL.red : INK, late]);
        if (st.out.length > 20) st.out.shift();
        st.lastDone = Math.max(st.lastDone, m.n);
        w.set('out', { lines: outLines() });
        w.pulse('out');
      };
      w.every(250, () => {
        if (st.busy || st.pos >= w.end('p0')) return;
        const off = st.pos,
          r = w.rec('p0', off);
        if (r?.n === undefined) return;
        const m: Msg = { n: r.n, label: r.label ?? 'a' + r.n };
        st.busy = true;
        w.fly({ log: 'p0', off }, 'cons', {
          color: col,
          text: m.label,
          dur: 0.6,
          onArrive: () => {
            st.pos = off + 1;
            w.cursor('p0', 'c', { off: st.pos, color: COL.greenD });
            if (!st.pool) {
              w.after(380, () => {
                w.fly('cons', 'out', {
                  toAt: 'l',
                  color: col,
                  text: m.label,
                  dur: 0.6,
                  onArrive: () => {
                    done(m);
                    st.busy = false;
                  },
                });
              });
              return;
            }
            const wk = 'w' + (st.wi++ % 3);
            st.busy = false;
            w.fly('cons', wk, {
              color: col,
              text: m.label,
              dur: 0.5,
              onArrive: () => {
                w.pulse(wk);
                w.after(300 + Math.random() * 1600, () => {
                  w.fly(wk, 'out', {
                    toAt: 'l',
                    color: col,
                    text: m.label,
                    dur: 0.6,
                    onArrive: () => {
                      done(m);
                    },
                  });
                });
              },
            });
          },
        });
      });
      const setPool = (v: boolean): void => {
        st.pool = v;
        st.out = [];
        st.bad = 0;
        st.lastDone = 0;
        draw(true);
      };
      w.legend([[col, "messages d'alice, numérotés"]]);
      w.watch([
        ['mode', 'Mode', () => (st.pool ? 'pool de threads' : 'boucle unique')],
        ['hors', 'Traités dans le désordre', () => [st.bad, st.bad ? 'bad' : 'good'] as const],
      ]);
      w.controls([
        {
          label: 'Une seule boucle',
          on: () => !st.pool,
          fn: () => {
            setPool(false);
          },
        },
        {
          label: 'Pool de threads',
          on: () => st.pool,
          fn: () => {
            setPool(true);
          },
        },
      ]);
    },
  },
});
