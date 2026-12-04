/*
 * Scène « Arrêt propre et disponibilité » : arrêt brutal, séquence d'arrêt, PodDisruptionBudget, drain.
 * Une fonction par étape de cours/08-arret-propre.md.
 */
import { COL } from '@en-mouvement/engine/iso';
import { defineScene } from '@en-mouvement/engine/types';
import type { World } from '@en-mouvement/engine/world';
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
} from './lib/board';

interface Ctx {
  b: Board;
  f: Fleet;
  /** Pods retirés des endpoints (le Service ne les voit plus). */
  out: Set<string>;
  /** Pods dont le processus est arrêté. */
  dead: Set<string>;
  redraw(): void;
}

function setup(w: World, replicas = 3, slots = 2): Ctx {
  const b = board(w);
  const f = fleet(nodeRow(['node-1', 'node-2', 'node-3'], { slots, y: 2 }));
  const c: Ctx = {
    b,
    f,
    out: new Set(),
    dead: new Set(),
    redraw() {
      b.put(
        comp('client', -12, -5, K.client, 'clients'),
        comp('svc', -5, -5, K.svc, 'Service web', { fs: 9 }),
        ...f.specs({
          nodePatch: (n) =>
            f.off.has(n.id) ? { badge: 'SchedulingDisabled', badgeFill: COL.yellow } : {},
          podPatch: (p) => ({
            badge: p.tag === 'term' ? 'Terminating' : p.ready ? null : '…',
            badgeFill: p.tag === 'term' ? COL.pink : COL.yellow,
            down: c.dead.has(p.id),
          }),
        }),
      )
        .wire(wire('client', 'svc'))
        .draw();
    },
  };
  for (let i = 0; i < replicas; i++) f.add('web-' + i, K.v1);
  return c;
}

/** Trafic vers les pods encore dans les endpoints ; échec si le processus est déjà mort. */
const serve = (w: World, c: Ctx): ReturnType<typeof traffic> =>
  traffic(w, 'client', () => c.f.pods.filter((p) => p.ready && !c.out.has(p.id)).map((p) => p.id), {
    via: 'svc',
    ms: 260,
    onHit: (id) => !c.dead.has(id),
  });

/** Remplaçant créé par le ReplicaSet, Ready après un court démarrage. */
function replace(w: World, c: Ctx, name: string): void {
  const p = c.f.add(name, K.v1, undefined, { ready: false });
  c.redraw();
  if (!p) return;
  w.after(1500, () => {
    p.ready = true;
    c.redraw();
  });
}

/** Suppression d'un pod, propre ou non. */
function terminate(w: World, c: Ctx, graceful: boolean, then?: () => void): void {
  const p = c.f.pods.find((x) => x.tag !== 'term' && x.ready);
  if (!p) return;
  p.tag = 'term';
  c.redraw();
  replace(w, c, p.name + "'");
  // retrait des endpoints : se propage avec un temps de retard
  w.after(1400, () => c.out.add(p.id));
  if (graceful) {
    w.flash(p.id, 'preStop : sleep 5', '#fff', { ms: 1500 });
    w.after(1800, () => w.flash(p.id, 'SIGTERM : finit ses requêtes', COL.yellow, { ms: 1200 }));
    w.after(3200, () => {
      c.f.remove(p.id);
      c.redraw();
      then?.();
    });
  } else {
    w.flash(p.id, 'SIGTERM : exit immédiat', COL.pink, { ms: 1200 });
    c.dead.add(p.id);
    c.redraw();
    w.after(1800, () => {
      c.f.remove(p.id);
      c.redraw();
      then?.();
    });
  }
}

export default defineScene({
  legend: [
    [K.v1, 'pod'],
    [K.svc, 'Service'],
    [K.req, 'requête'],
  ],
  steps: {
    sigterm(w) {
      const c = setup(w);
      c.redraw();
      c.b.draw(true);
      const t = serve(w, c);
      const kill = (): void => terminate(w, c, false);
      w.every(5000, kill, 2000);
      w.controls([{ label: 'Supprimer un pod', danger: true, fn: kill }]);
      w.watch([
        ['ok', 'Requêtes réussies', () => successRate(t)],
        ['ko', 'Échecs', () => [t.ko, t.ko ? 'bad' : '']],
      ]);
    },

    sequence(w) {
      const c = setup(w);
      let graceful = true;
      c.b.put(
        card(
          'seq',
          6,
          -9,
          'kubectl delete pod',
          [
            [['t+0 ', MUTED], 'Terminating, retrait des endpoints'],
            [['t+0 ', MUTED], 'preStop (sleep 5)'],
            [['t+5 ', MUTED], 'SIGTERM : finit, puis exit 0'],
            [['t+30', MUTED], 'SIGKILL si toujours là'],
          ],
          { w: 270 },
        ),
      );
      c.redraw();
      c.b.draw(true);
      const t = serve(w, c);
      const kill = (): void => terminate(w, c, graceful);
      w.every(5000, kill, 2000);
      w.controls([
        {
          label: 'Arrêt propre',
          on: () => graceful,
          fn: () => {
            graceful = !graceful;
            t.ok = 0;
            t.ko = 0;
          },
        },
        { label: 'Supprimer un pod', fn: kill },
      ]);
      w.watch([
        ['ok', 'Requêtes réussies', () => successRate(t)],
        ['ko', 'Échecs', () => [t.ko, t.ko ? 'bad' : 'good']],
      ]);
    },

    pdb(w) {
      const c = setup(w, 3, 2);
      let pdb = false;
      c.redraw();
      c.b
        .put(card('pdb', 6, -9, 'PodDisruptionBudget', [[['aucun', MUTED]]], { w: 200 }))
        .draw(true);
      const t = serve(w, c);
      const ready = (): number => c.f.pods.filter((p) => p.ready && p.tag !== 'term').length;
      const upgrade = (): void => {
        // l'outil de mise à jour vide les trois nœuds : une éviction par pod d'origine
        const victims = c.f.pods.filter((p) => p.tag !== 'term').map((p) => p.id);
        victims.forEach((id, i) => {
          const tryEvict = (): void => {
            const p = c.f.find(id);
            if (!p || p.tag === 'term') return;
            if (pdb && ready() - 1 < 2) {
              w.flash(id, 'éviction refusée (PDB)', COL.yellow, { ms: 900 });
              w.after(1200, tryEvict);
              return;
            }
            p.tag = 'term';
            c.out.add(id);
            c.redraw();
            w.after(400, () => {
              c.f.remove(id);
              c.redraw();
              w.after(2500, () => replace(w, c, 'web'));
            });
          };
          w.after(300 + i * 150, tryEvict);
        });
      };
      w.after(1500, upgrade);
      w.controls([
        {
          label: 'PDB minAvailable: 2',
          on: () => pdb,
          fn: () => {
            pdb = !pdb;
            c.b.put(
              card(
                'pdb',
                6,
                -9,
                'PodDisruptionBudget',
                [pdb ? 'minAvailable: 2' : [['aucun', MUTED]]],
                { w: 200 },
              ),
            );
            c.redraw();
          },
        },
        { label: 'Mettre à jour les nœuds', fn: upgrade },
      ]);
      w.watch([
        ['ready', 'Pods Ready', () => [ready(), ready() >= 2 ? 'good' : 'bad']],
        ['ok', 'Requêtes réussies', () => successRate(t)],
      ]);
    },

    drain(w) {
      const c = setup(w, 0, 4);
      c.f.add('web-1', K.v1, 'node-0');
      c.f.add('web-2', K.v1, 'node-0');
      c.f.add('api-1', K.v2, 'node-0');
      c.f.add('web-3', K.v1, 'node-1');
      c.f.add('api-2', K.v2, 'node-2');
      c.f.add('agent', COL.purple, 'node-0', { tag: 'ds' });
      c.f.add('agent', COL.purple, 'node-1', { tag: 'ds' });
      c.f.add('agent', COL.purple, 'node-2', { tag: 'ds' });
      c.redraw();
      c.b.draw(true);
      const t = serve(w, c);
      const cordon = (): void => {
        c.f.off.add('node-0');
        c.redraw();
      };
      const drain = (): void => {
        cordon();
        const victims = c.f.byNode('node-0').filter((p) => p.tag !== 'ds');
        victims.forEach((p, i) => {
          w.after(i * 1300, () => {
            p.tag = 'term';
            c.out.add(p.id);
            c.redraw();
            w.after(600, () => {
              const color = p.color;
              const name = p.name;
              c.f.remove(p.id);
              const n = c.f.add(name, color, undefined, { ready: false });
              c.redraw();
              if (n)
                w.after(1200, () => {
                  n.ready = true;
                  c.redraw();
                });
            });
          });
        });
      };
      const uncordon = (): void => {
        c.f.off.delete('node-0');
        c.redraw();
      };
      w.after(1200, cordon);
      w.after(2600, drain);
      w.after(9000, uncordon);
      w.controls([
        { label: 'cordon', on: () => c.f.off.has('node-0'), fn: cordon },
        { label: 'drain', fn: drain },
        { label: 'uncordon', fn: uncordon },
      ]);
      w.watch([
        ['n1', 'Pods sur node-1', () => c.f.byNode('node-0').length],
        ['ok', 'Requêtes réussies', () => successRate(t)],
      ]);
    },
  },
});
