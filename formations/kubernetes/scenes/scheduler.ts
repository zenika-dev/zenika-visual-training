/*
 * Scène « Le scheduler en action » : filtrage et score, affinité, taints, zones, préemption.
 * Une fonction par étape de cours/05-scheduler.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import {
  board,
  comp,
  fleet,
  K,
  nodeDepth,
  nodeRow,
  pad,
  pod,
  tint,
  type Board,
  type Fleet,
  type NodeLayout,
} from './lib/board';

const SCHED = { x: -8, y: -9 };

/** Le scheduler place un pod : vol du pod en attente vers son nœud. */
function bind(
  w: World,
  b: Board,
  f: Fleet,
  name: string,
  color: string,
  n: NodeLayout | null,
  o: { badge?: string } = {},
): boolean {
  const tmp = 'pending-' + name;
  b.put(pod(tmp, SCHED.x + 3.2, SCHED.y + 0.3, color, { label: name, dim: true })).draw();
  if (!n) {
    w.after(700, () => {
      b.patch(tmp, { badge: 'Pending', badgeFill: COL.pink }).draw();
      w.flash('sched', 'aucun nœud ne convient', COL.pink, { ms: 2200 });
    });
    return false;
  }
  w.after(600, () => {
    w.pulse('sched');
    w.fly('sched', n.id, {
      kind: 'req',
      color: COL.purple,
      text: name + ' → ' + n.name,
      dur: 0.8,
      onArrive: () => {
        b.del(tmp);
        f.add(name, color, n.id, o.badge ? { badge: o.badge } : {});
        b.put(...f.specs()).draw();
      },
    });
  });
  return true;
}

export default defineScene({
  legend: [
    [COL.purple, 'scheduler'],
    [K.pod, 'pod'],
  ],
  steps: {
    'filtrage-score'(w) {
      const b = board(w);
      const nodes = nodeRow(['node-1', 'node-2', 'node-3', 'node-4']);
      const f = fleet(nodes);
      // état de départ : node-1 plein, node-2 teinté, node-3 chargé, node-4 léger
      for (let i = 0; i < 4; i++) f.add('a' + i, tint(i), 'node-0');
      f.add('b', tint(4), 'node-2');
      f.add('c', tint(5), 'node-2');
      f.add('d', tint(1), 'node-3');
      const verdict: Record<string, [string, string]> = {
        'node-0': ['✗ CPU insuffisant', COL.pink],
        'node-1': ['✗ taint gpu', COL.pink],
        'node-2': ['score 62', COL.yellow],
        'node-3': ['score 85 ✓', COL.green],
      };
      let shown = 0;
      const draw = (): void => {
        b.put(
          comp('sched', SCHED.x, SCHED.y, COL.purple, 'scheduler'),
          ...f.specs({
            nodePatch: (n) => {
              const i = nodes.indexOf(n);
              const v = verdict[n.id];
              return i < shown && v ? { badge: v[0], badgeFill: v[1] } : {};
            },
          }),
        ).draw();
      };
      draw();
      b.draw(true);
      const run = (): void => {
        shown = 0;
        // retirer aussi du plateau le pod du tour précédent, sinon il reste affiché
        b.del(...f.pods.filter((p) => p.name === 'nouveau').map((p) => p.id));
        f.pods = f.pods.filter((p) => p.name !== 'nouveau');
        draw();
        nodes.forEach((n, i) => {
          w.after(700 + i * 800, () => {
            w.fly('sched', n.id, { kind: 'req', color: COL.purple, dur: 0.6, pop: false });
            w.after(600, () => {
              shown = i + 1;
              draw();
            });
          });
        });
        w.after(700 + nodes.length * 800 + 600, () => {
          bind(w, b, f, 'nouveau', K.pod, nodes[3] ?? null);
        });
      };
      run();
      w.controls([{ label: 'Rejouer', fn: run }]);
    },

    affinite(w) {
      const b = board(w);
      const nodes = nodeRow(['node-1', 'node-2', 'node-3 · ssd', 'node-4 · ssd']);
      const f = fleet(nodes);
      const ssd = (n: NodeLayout): boolean => n.name.includes('ssd');
      b.put(
        comp('sched', SCHED.x, SCHED.y, COL.purple, 'scheduler'),
        ...f.specs({ nodePatch: (n) => (ssd(n) ? { color: '#e9f6ec' } : {}) }),
      ).draw(true);
      let i = 0;
      const next = (): void => {
        const db = i % 2 === 0;
        const name = (db ? 'db-' : 'web-') + i;
        const n = db ? f.leastLoaded(ssd) : f.leastLoaded();
        i++;
        bind(w, b, f, name, db ? K.v3 : K.v1, n, db ? { badge: 'ssd' } : {});
      };
      w.every(2200, next, 600);
      w.controls([{ label: 'Nouveau pod', fn: next }]);
      w.legend([
        [K.v3, 'db : nodeSelector disktype=ssd'],
        [K.v1, 'web : aucune contrainte'],
      ]);
    },

    taints(w) {
      const b = board(w);
      const nodes = nodeRow(['node-1 · gpu', 'node-2', 'node-3']);
      const f = fleet(nodes);
      const tainted = (n: NodeLayout): boolean => n.name.includes('gpu');
      b.put(
        comp('sched', SCHED.x, SCHED.y, COL.purple, 'scheduler'),
        ...f.specs({
          nodePatch: (n) =>
            tainted(n)
              ? { color: '#fde8ec', badge: 'gpu=true:NoSchedule', badgeFill: COL.pink }
              : {},
        }),
      ).draw(true);
      let i = 0;
      const next = (): void => {
        const gpu = i % 3 === 2;
        const name = (gpu ? 'ml-' : 'web-') + i;
        i++;
        const n = gpu ? f.leastLoaded(tainted) : f.leastLoaded((x) => !tainted(x));
        bind(w, b, f, name, gpu ? K.v2 : K.v1, n, gpu ? { badge: 'tolère gpu' } : {});
        b.put(
          ...f.specs({
            nodePatch: (x) =>
              tainted(x)
                ? { color: '#fde8ec', badge: 'gpu=true:NoSchedule', badgeFill: COL.pink }
                : {},
          }),
        );
      };
      w.every(2000, next, 600);
      w.legend([
        [K.v1, 'web : sans tolérance'],
        [K.v2, 'ml : tolérance + affinité gpu'],
      ]);
    },

    repartition(w) {
      const b = board(w);
      const nodes = nodeRow(['a-1', 'a-2', 'b-1', 'b-2', 'c-1', 'c-2'], { gap: 5.6, slots: 2 });
      const f = fleet(nodes);
      let spread = true;
      let zoneDown = false;
      const draw = (): void => {
        b.put(comp('sched', SCHED.x, SCHED.y, COL.purple, 'scheduler'));
        ['a', 'b', 'c'].forEach((z, i) => {
          const first = nodes[i * 2];
          if (first)
            b.put(
              pad(
                'zone-' + z,
                first.x - 0.4,
                first.y - 0.5,
                11,
                nodeDepth(first) + 1,
                'zone ' + z,
                {
                  color: z === 'b' && zoneDown ? '#e4e4e8' : '#f7f4ec',
                  dashed: z === 'b' && zoneDown,
                },
              ),
            );
        });
        b.put(
          ...f.specs({
            nodePatch: () => ({ label: null }),
            podPatch: (p) => ({
              down: zoneDown && nodes.find((n) => n.id === p.node)?.name.startsWith('b') === true,
            }),
          }),
        ).draw();
      };
      const fill = (): void => {
        // les pods reçoivent de nouveaux ids : effacer les anciens du plateau
        b.del(...f.pods.map((p) => p.id));
        f.pods = [];
        zoneDown = false;
        f.off.clear();
        // avec la contrainte : une réplique par zone, puis la suivante ; sans : le scheduler a tassé la zone b
        const order = spread ? [0, 2, 4, 1, 3, 5] : [2, 2, 3, 3, 0, 0];
        order.forEach((k, i) => {
          const target = nodes[k];
          if (target) f.add('web-' + i, K.v1, target.id);
        });
        draw();
      };
      fill();
      b.draw(true);
      const alive = (): number =>
        f.pods.filter(
          (p) => !(zoneDown && nodes.find((n) => n.id === p.node)?.name.startsWith('b') === true),
        ).length;
      w.controls([
        {
          label: 'topologySpread',
          on: () => spread,
          fn: () => {
            spread = !spread;
            fill();
          },
        },
        {
          label: 'Panne de la zone b',
          danger: true,
          on: () => zoneDown,
          fn: () => {
            zoneDown = !zoneDown;
            if (zoneDown) w.burst('zone-b', 'fail');
            draw();
          },
        },
      ]);
      w.watch([
        ['up', 'Répliques en vie', () => [`${alive()} / 6`, alive() >= 4 ? 'good' : 'bad']],
      ]);
    },

    priorite(w) {
      const b = board(w);
      const nodes = nodeRow(['node-1', 'node-2'], { slots: 4 });
      const f = fleet(nodes);
      for (let i = 0; i < 8; i++)
        f.add('batch-' + i, '#d9d2c3', nodes[i % 2]?.id ?? null, {
          badge: 'basse',
          badgeFill: '#fff',
        });
      b.put(comp('sched', SCHED.x, SCHED.y, COL.purple, 'scheduler'), ...f.specs()).draw(true);
      const critical = (): void => {
        b.put(
          pod('crit', SCHED.x + 3.2, SCHED.y + 0.3, COL.red, {
            label: 'paiement',
            badge: 'critique',
            badgeFill: COL.pink,
          }),
        ).draw();
        w.after(900, () => {
          w.flash('sched', 'cluster plein : préemption', COL.yellow, { ms: 1800 });
          const victim = f.pods.find((p) => p.badge === 'basse');
          if (!victim) return;
          w.fly('sched', victim.id, { kind: 'req', color: COL.red, text: 'préempte', dur: 0.7 });
          w.after(800, () => {
            const node = victim.node;
            w.burst(victim.id, 'fail');
            f.remove(victim.id);
            b.put(
              pod('evicted', SCHED.x + 3.2, SCHED.y + 2, '#d9d2c3', {
                label: victim.name,
                badge: 'Pending',
                badgeFill: COL.pink,
                dim: true,
              }),
            );
            b.put(...f.specs()).draw();
            w.after(700, () => {
              b.del('crit');
              f.add('paiement', COL.red, node, { badge: 'critique', badgeFill: COL.pink });
              b.put(...f.specs()).draw();
            });
          });
        });
      };
      w.after(1200, critical);
    },
  },
});
