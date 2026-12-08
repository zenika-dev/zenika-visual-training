/*
 * Scène « Autoscaling » : HPA, stabilisation, VPA, Cluster Autoscaler.
 * Une fonction par étape de cours/14-autoscaling.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { RichLine } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import {
  board,
  card,
  comp,
  fleet,
  K,
  MUTED,
  nodeRow,
  pod,
  wire,
  type Board,
  type Fleet,
} from './lib/board';

const SPARK = '▁▂▃▄▅▆▇█';
const spark = (h: readonly number[], max = 8): string =>
  h.map((v) => SPARK[Math.min(7, Math.round((v / max) * 7))] ?? '▁').join('');

interface Hpa {
  b: Board;
  f: Fleet;
  load: number; // charge totale, en « cœurs × 100 »
  history: number[];
  /** CPU d'un pod, en % de ses requests : la charge n'est jamais parfaitement répartie. */
  cpuOf(i: number): number;
  /** Moyenne sur tous les pods : ce que le HPA compare à la cible. */
  cpu(): number;
  redraw(): void;
  scaleTo(n: number): void;
}

function hpa(w: World, min = 2, max = 8): Hpa {
  const b = board(w);
  const f = fleet(nodeRow(['node-1', 'node-2', 'node-3', 'node-4'], { slots: 2, y: 2, gap: 5.6 }));
  const h: Hpa = {
    b,
    f,
    load: 100,
    history: [],
    cpuOf: (i) =>
      Math.round((h.load / Math.max(1, f.pods.length)) * (SHARE[i % SHARE.length] ?? 1)),
    cpu: () => {
      const n = f.pods.length;
      if (!n) return 0;
      let sum = 0;
      for (let i = 0; i < n; i++) sum += h.cpuOf(i);
      return Math.round(sum / n);
    },
    redraw() {
      const c = h.cpu();
      const each = f.pods.map((_, i) => `${h.cpuOf(i)} %`);
      b.put(
        comp('users', -14, -7, K.client, 'utilisateurs'),
        comp('hpa', -6, -12, COL.yellow, 'HPA', { label: 'cible 50 % CPU' }),
        comp('metrics', -6, -5, COL.purple, 'metrics-server', {
          label: 'CPU de chaque pod',
        }),
        card(
          'formula',
          4,
          -14,
          'calcul',
          [
            [['CPU mesuré : ', MUTED], each.slice(0, 4).join(' · ')],
            ...(each.length > 4 ? [suite(each.slice(4).join(' · '))] : []),
            [
              ['moyenne : ', MUTED],
              [`${c} %`, '#1d1b18', true],
            ],
            [
              ['⌈ ', MUTED],
              `${f.pods.length} × ${c} % / 50 %`,
              [' ⌉ = ', MUTED],
              [
                String(Math.min(max, Math.max(min, Math.ceil((f.pods.length * c) / 50)))),
                '#1d1b18',
                true,
              ],
            ],
            [['répliques : ', MUTED], spark(h.history)],
          ],
          { w: 250 },
        ),
        ...f.specs({
          podPatch: (p) => {
            const v = h.cpuOf(f.pods.indexOf(p));
            return { label: `${v} %`, labelFill: heat(v) };
          },
        }),
      )
        .wire(wire('hpa', 'users', { hidden: true }), wire('metrics', 'hpa'))
        .draw();
    },
    scaleTo(n) {
      n = Math.min(max, Math.max(min, n));
      while (f.pods.length < n) {
        const p = f.add('web', K.v1, undefined, { ready: false });
        if (!p) break;
        w.after(900, () => {
          p.ready = true;
          h.redraw();
        });
      }
      while (f.pods.length > n) {
        const last = f.pods[f.pods.length - 1];
        if (!last) break;
        w.burst(last.id, 'fail');
        f.remove(last.id);
      }
      h.history.push(f.pods.length);
      if (h.history.length > 18) h.history.shift();
      h.redraw();
    },
  };
  for (let i = 0; i < min; i++) f.add('web', K.v1);
  return h;
}

/** Part de la charge reçue par chaque pod (rang 0, 1, 2…), autour de 1. */
const SHARE = [1.12, 0.88, 1.05, 0.95, 1.1, 0.9, 1.04, 0.96] as const;
/** Suite d'une ligne de la carte, alignée sous la valeur. */
const suite = (text: string): RichLine => [['             ', MUTED], text];
const heat = (v: number): string => (v > 70 ? COL.pink : v > 50 ? COL.yellow : COL.green);

/**
 * Une boucle du HPA : chaque pod remonte son CPU au metrics-server, qui sert la moyenne au HPA ;
 * le HPA applique la formule et ajuste le nombre de répliques.
 */
function collect(w: World, h: Hpa): void {
  h.f.pods.forEach((p, i) => {
    w.after(i * 70, () => {
      if (h.f.pods.includes(p))
        w.fly(p.id, 'metrics', { kind: 'req', color: heat(h.cpuOf(i)), dur: 0.6, pop: false });
    });
  });
  w.after(h.f.pods.length * 70 + 650, () => {
    w.pulse('metrics');
    const avg = h.cpu();
    w.fly('metrics', 'hpa', {
      kind: 'req',
      color: COL.purple,
      text: `moyenne ${avg} %`,
      dur: 0.6,
      pop: false,
      onArrive: () => {
        const n = h.f.pods.length;
        h.scaleTo(Math.ceil((n * avg) / 50));
        if (h.f.pods.length !== n)
          w.flash('hpa', `${n} → ${h.f.pods.length} répliques`, COL.yellow, { ms: 1300 });
      },
    });
  });
}

/** Trafic proportionnel à la charge. */
function users(w: World, h: Hpa): void {
  let k = 0;
  w.every(
    260,
    () => {
      const pods = h.f.pods.filter((p) => p.ready);
      if (!pods.length || Math.random() * 400 > h.load) return;
      const p = pods[k++ % pods.length];
      if (p) w.fly('users', p.id, { kind: 'req', color: K.req, dur: 0.8, pop: false });
    },
    300,
  );
}

export default defineScene({
  legend: [
    [K.v1, 'pod'],
    [COL.yellow, 'autoscaler'],
    [COL.purple, 'metrics-server'],
  ],
  steps: {
    hpa(w) {
      const h = hpa(w);
      h.redraw();
      h.b.draw(true);
      users(w, h);
      w.every(
        2600,
        () => {
          collect(w, h);
        },
        1600,
      );
      const set = (l: number) => (): void => {
        h.load = l;
        h.redraw();
      };
      w.after(2500, set(360));
      w.controls([
        { label: 'Charge faible', on: () => h.load === 100, fn: set(100) },
        { label: 'Pic de charge', on: () => h.load === 360, fn: set(360) },
      ]);
      w.watch([
        ['cpu', 'CPU moyen', () => [`${h.cpu()} %`, h.cpu() > 60 ? 'bad' : 'good']],
        ['n', 'Répliques', () => h.f.pods.length],
      ]);
    },

    stabilisation(w) {
      const h = hpa(w);
      let stable = false;
      const recent: number[] = [];
      h.redraw();
      h.b.draw(true);
      users(w, h);
      let t = 0;
      w.every(
        900,
        () => {
          t++;
          h.load = t % 6 < 3 ? 320 : 90; // dents de scie
        },
        900,
      );
      w.every(
        1400,
        () => {
          const want = Math.ceil((h.f.pods.length * h.cpu()) / 50);
          recent.push(want);
          if (recent.length > 5) recent.shift();
          // avec la fenêtre : on ne descend qu'au maximum des recommandations récentes
          h.scaleTo(stable ? Math.max(want, ...recent) : want);
        },
        1400,
      );
      w.controls([
        {
          label: 'Fenêtre de stabilisation',
          on: () => stable,
          fn: () => {
            stable = !stable;
            h.history.length = 0;
          },
        },
      ]);
      w.watch([['n', 'Répliques', () => h.f.pods.length]]);
    },

    vpa(w) {
      const b = board(w);
      let req = 250;
      let gen = 0;
      const use = 700;
      const draw = (): void => {
        b.put(
          comp('rec', -10, -9, COL.yellow, 'recommender', { fs: 8.5 }),
          comp('upd', -3, -9, COL.yellow, 'updater', { fs: 9 }),
          pod('web', 2, -1, K.pod, {
            label: 'web-' + gen,
            w: 1 + req / 700,
            d: 1 + req / 700,
            h: 1,
            badge: `request ${req}m`,
            badgeFill: req < use ? COL.pink : COL.green,
          }),
          card(
            'reco',
            7,
            -12,
            'kubectl describe vpa web',
            [
              [['consommation : ', MUTED], `${use}m`],
              [
                ['recommandation : ', MUTED],
                ['cpu 700m', COL.greenD, true],
              ],
            ],
            { w: 230 },
          ),
        )
          .wire(wire('rec', 'web'), wire('upd', 'web'))
          .draw();
      };
      draw();
      b.draw(true);
      w.every(
        1500,
        () => {
          w.fly('web', 'rec', {
            kind: 'msg',
            color: K.probe,
            text: `${use}m`,
            dur: 0.7,
            pop: false,
          });
        },
        500,
      );
      const apply = (): void => {
        if (req >= use) return;
        w.fly('upd', 'web', {
          kind: 'req',
          color: COL.red,
          text: 'evict',
          dur: 0.7,
          onArrive: () => {
            w.burst('web', 'fail');
            w.after(700, () => {
              req = use;
              gen++;
              draw();
              w.flash('web', 'recréé avec request 700m', COL.green, { ms: 1600 });
            });
          },
        });
      };
      w.after(5000, apply);
      w.controls([
        {
          label: 'Rejouer',
          fn: () => {
            req = 250;
            draw();
            w.after(3000, apply);
          },
        },
      ]);
    },

    'cluster-autoscaler'(w) {
      const b = board(w);
      const names = ['node-1', 'node-2'];
      let f = fleet(nodeRow(names, { slots: 4, y: 2 }));
      const pending: string[] = [];
      const redraw = (): void => {
        b.put(
          comp('ca', -10, -9, COL.yellow, 'autoscaler', { fs: 8.5, label: 'Cluster Autoscaler' }),
          comp('cloud', 3, -12, K.client, 'cloud', { label: 'API du fournisseur' }),
        );
        pending.forEach((p, i) =>
          b.put(
            pod(p, -12 + i * 1.3, -3, K.v1, {
              dim: true,
              workload: 'web',
              badge: i === 0 ? 'Pending' : null,
              badgeFill: COL.pink,
            }),
          ),
        );
        b.put(...f.specs()).draw();
      };
      for (let i = 0; i < 8; i++) f.add('web', K.v1);
      redraw();
      b.draw(true);
      const burst = (): void => {
        if (names.length >= 4) {
          w.flash('ca', 'maxNodes atteint (4)', COL.yellow, { ms: 1400 });
          return;
        }
        for (let i = 0; i < 4; i++) pending.push('pend-' + Math.random().toString(36).slice(2, 6));
        redraw();
        w.after(1200, () => {
          w.flash('ca', '4 pods Pending : il faut un nœud', COL.yellow, { ms: 1500 });
          w.fly('ca', 'cloud', {
            kind: 'req',
            color: COL.yellow,
            text: 'crée une VM',
            dur: 0.9,
            onArrive: () => {
              w.after(1800, () => {
                names.push('node-' + (names.length + 1));
                const keep = f.pods;
                f = fleet(nodeRow(names, { slots: 4, y: 2 }));
                f.pods = keep;
                for (const p of pending.splice(0)) {
                  b.del(p);
                  f.add('web', K.v1, f.nodes[f.nodes.length - 1]?.id ?? null);
                }
                redraw();
                b.draw(true);
                w.flash('ca', 'node-' + names.length + ' Ready', COL.green, { ms: 1400 });
              });
            },
          });
        });
      };
      w.after(1500, burst);
      w.controls([{ label: 'Nouveau pic', fn: burst }]);
      w.watch([
        ['n', 'Nœuds', () => names.length],
        ['p', 'Pods Pending', () => [pending.length, pending.length ? 'warn' : 'good']],
      ]);
    },
  },
});
