/*
 * Scène « Déployer sans coupure » : Deployment, rolling update, Recreate, rollback, canary.
 * Une fonction par étape de cours/07-deploiements.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import {
  board,
  card,
  comp,
  fleet,
  K,
  MUTED,
  nodeRow,
  successRate,
  traffic,
  wire,
  type Board,
  type Fleet,
  type PodState,
} from './lib/board';

const vnum = (v: string): number => Number(v.slice(1)) || 1;
/** Couleur d'une version : v1, v2, v3 puis on recommence. */
const vcol = (v: string): string => [K.v1, K.v2, K.v3][(vnum(v) - 1) % 3] ?? K.v1;
/** Version suivante : v1 → v2 → v3 → v4… */
const bump = (v: string): string => `v${vnum(v) + 1}`;

interface Rollout {
  f: Fleet;
  b: Board;
  target: string;
  surge: number;
  unavailable: number;
  broken: boolean;
  recreate: boolean;
  replicas: number;
  redraw(): void;
}

/** Décor : clients → Service → pods sur trois nœuds. */
function setup(w: World, version = 'v1', replicas = 3): Rollout {
  const b = board(w);
  const f = fleet(nodeRow(['node-1', 'node-2', 'node-3'], { slots: 2, y: 2 }));
  const r: Rollout = {
    f,
    b,
    target: version,
    surge: 1,
    unavailable: 0,
    broken: false,
    recreate: false,
    replicas,
    redraw() {
      b.put(
        comp('client', -12, -5, K.client, 'clients'),
        comp('svc', -5, -5, K.svc, 'Service web', { fs: 9 }),
        ...f.specs({
          podPatch: (p) => ({
            label: p.tag ?? '',
            badge: p.down ? 'CrashLoop' : p.ready ? null : '…',
            badgeFill: p.down ? COL.pink : COL.yellow,
          }),
        }),
      )
        .wire(wire('client', 'svc'))
        .draw();
    },
  };
  for (let i = 0; i < replicas; i++) f.add('web', vcol(version), undefined, { tag: version });
  return r;
}

/**
 * Une itération du contrôleur de Deployment, comme Kubernetes :
 * à chaque tour il fait tout ce que les limites autorisent.
 * - jamais plus de `replicas + surge` pods au total ;
 * - jamais moins de `replicas - unavailable` pods Ready.
 */
function step(w: World, r: Rollout): void {
  const { f } = r;
  const isReady = (p: PodState): boolean => p.ready && !p.down;
  let changed = false;
  const kill = (p: PodState): void => {
    w.burst(p.id, 'fail');
    f.remove(p.id);
    changed = true;
  };
  const old = (): PodState[] => f.pods.filter((p) => p.tag !== r.target);
  if (r.recreate) {
    // Recreate : tout l'ancien part d'un coup, avant de créer le nouveau
    for (const p of old()) kill(p);
  } else {
    // un ancien pod pas Ready ne compte pas : on peut toujours le retirer
    for (const p of old().filter((p) => !isReady(p))) kill(p);
    const minReady = r.replicas - r.unavailable;
    for (const p of old()) {
      if (f.pods.filter(isReady).length - 1 < minReady) break;
      kill(p);
    }
  }
  if (!r.recreate || !old().length) {
    const max = r.replicas + (r.recreate ? 0 : r.surge);
    while (f.pods.filter((p) => p.tag === r.target).length < r.replicas && f.pods.length < max) {
      const p = f.add('web', vcol(r.target), undefined, { tag: r.target, ready: false });
      if (!p) break;
      changed = true;
      start(w, r, p);
    }
  }
  if (changed) r.redraw();
}
function start(w: World, r: Rollout, p: PodState): void {
  w.after(2200, () => {
    if (!r.f.find(p.id)) return;
    if (r.broken && p.tag === r.target) p.down = true;
    else p.ready = true;
    r.redraw();
  });
}
const serve = (w: World, r: Rollout): ReturnType<typeof traffic> =>
  traffic(w, 'client', () => r.f.pods.filter((p) => p.ready && !p.down).map((p) => p.id), {
    via: 'svc',
    ms: 450,
  });
const versions = (r: Rollout): string =>
  [...new Set(r.f.pods.map((p) => p.tag ?? 'v1'))]
    .sort((a, b) => vnum(a) - vnum(b))
    .map((v) => [v, r.f.pods.filter((p) => p.tag === v && p.ready && !p.down).length] as const)
    .filter(([, n]) => n > 0)
    .map(([v, n]) => `${v}×${n}`)
    .join(' ') || 'aucun';

export default defineScene({
  legend: [
    [K.v1, 'v1'],
    [K.v2, 'v2'],
    [K.v3, 'v3'],
    [K.svc, 'Service'],
  ],
  steps: {
    deployment(w) {
      const b = board(w);
      const rs = (id: string, x: number, v: string, n: number, active: boolean): void => {
        b.put(
          comp(id, x, -3, COL.yellow, `ReplicaSet ${v}`, {
            fs: 8.5,
            badge: `${n} pod(s)`,
            badgeFill: active ? COL.green : '#fff',
            dim: !active,
          }),
        );
        for (let i = 0; i < 3; i++) {
          const pid = `${id}-p${i}`;
          if (i < n)
            b.put({
              id: pid,
              type: 'block',
              x: x + i * 1.6,
              y: 1.5,
              w: 1,
              d: 1,
              h: 0.85,
              color: vcol(v),
            });
          else b.del(pid);
        }
        b.wire(wire('dep', id, { hidden: !active && n === 0 }));
      };
      b.put(
        comp('dep', -2, -10, COL.orange, 'Deployment web'),
        card(
          'hist',
          8,
          -10,
          'kubectl rollout history',
          [
            [['REVISION  CHANGE', MUTED]],
            '1         nginx:1.26',
            [['2         nginx:1.27', COL.greenD, true]],
          ],
          { w: 220 },
        ),
      );
      let n = 0;
      const draw = (): void => {
        rs('rs1', -8, 'v1', 3 - n, n < 3);
        rs('rs2', 2, 'v2', n, true);
        b.draw();
      };
      draw();
      b.draw(true);
      w.every(
        1400,
        () => {
          n = n >= 3 ? 0 : n + 1;
          if (n === 1) w.flash('dep', 'set image nginx:1.27', '#fff', { ms: 1200 });
          draw();
        },
        1500,
      );
    },

    rolling(w) {
      const r = setup(w);
      r.redraw();
      r.b.draw(true);
      const t = serve(w, r);
      w.every(1100, () => step(w, r), 2000);
      const update = (): void => {
        r.target = bump(r.target);
        t.ok = 0;
        t.ko = 0;
      };
      w.after(1500, update);
      w.controls([
        { label: 'Nouvelle version', fn: update },
        {
          label: 'surge 1 · unavail 0',
          on: () => r.surge === 1 && r.unavailable === 0,
          fn: () => {
            r.surge = 1;
            r.unavailable = 0;
          },
        },
        {
          label: 'surge 1 · unavail 1',
          on: () => r.surge === 1 && r.unavailable === 1,
          fn: () => {
            r.surge = 1;
            r.unavailable = 1;
          },
        },
        {
          label: 'surge 3 · unavail 0',
          on: () => r.surge === 3,
          fn: () => {
            r.surge = 3;
            r.unavailable = 0;
          },
        },
      ]);
      w.watch([
        ['v', 'Pods Ready', () => versions(r)],
        ['n', 'Pods au total', () => String(r.f.pods.length)],
        ['ok', 'Requêtes réussies', () => successRate(t)],
      ]);
    },

    recreate(w) {
      const r = setup(w);
      r.recreate = true;
      r.redraw();
      r.b.draw(true);
      const t = serve(w, r);
      w.every(1100, () => step(w, r), 2000);
      const update = (): void => {
        r.target = bump(r.target);
        t.ok = 0;
        t.ko = 0;
      };
      w.after(1500, update);
      w.controls([{ label: 'Nouvelle version', fn: update }]);
      w.watch([
        ['v', 'Pods Ready', () => versions(r)],
        ['n', 'Pods au total', () => String(r.f.pods.length)],
        ['ok', 'Requêtes réussies', () => successRate(t)],
      ]);
    },

    rollback(w) {
      const r = setup(w, 'v2');
      r.redraw();
      r.b.draw(true);
      const t = serve(w, r);
      w.every(1100, () => step(w, r), 2000);
      w.after(1500, () => {
        r.target = 'v3';
        r.broken = true;
        w.flash('svc', 'déploiement de la v3', '#fff', { ms: 1400 });
      });
      const undo = (): void => {
        r.target = 'v2';
        r.broken = false;
        w.flash('svc', 'kubectl rollout undo', COL.yellow, { ms: 1600 });
      };
      w.after(11000, undo);
      w.controls([{ label: 'kubectl rollout undo', fn: undo }]);
      w.watch([
        ['v', 'Pods Ready', () => versions(r)],
        ['n', 'Pods au total', () => String(r.f.pods.length)],
        ['ok', 'Requêtes réussies', () => successRate(t)],
        ['etat', 'Rollout', () => (r.target === 'v3' ? ['bloqué', 'bad'] : ['OK', 'good'])],
      ]);
    },

    canary(w) {
      const r = setup(w, 'v1', 4);
      r.f.add('web', K.v2, undefined, { tag: 'v2' });
      r.redraw();
      r.b.draw(true);
      const hits: Record<string, number> = { v1: 0, v2: 0 };
      traffic(w, 'client', () => r.f.pods.filter((p) => p.ready).map((p) => p.id), {
        via: 'svc',
        ms: 380,
        onHit: (id) => {
          const v = r.f.find(id)?.tag ?? 'v1';
          hits[v] = (hits[v] ?? 0) + 1;
        },
      });
      const promote = (): void => {
        for (const p of r.f.pods) {
          p.tag = 'v2';
          p.color = K.v2;
        }
        hits['v1'] = 0;
        hits['v2'] = 0;
        r.redraw();
      };
      w.controls([{ label: 'Promouvoir la v2', fn: promote }]);
      const share = (v: string): string => {
        const total = (hits['v1'] ?? 0) + (hits['v2'] ?? 0);
        return total ? Math.round(((hits[v] ?? 0) / total) * 100) + ' %' : '—';
      };
      w.watch([
        ['v1', 'Trafic v1 (stable)', () => share('v1')],
        ['v2', 'Trafic v2 (canary)', () => share('v2')],
      ]);
    },
  },
});
