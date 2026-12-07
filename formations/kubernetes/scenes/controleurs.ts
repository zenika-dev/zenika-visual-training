/*
 * Scène « Contrôleurs et réconciliation » : boucle, ReplicaSet, sélecteur, DaemonSet, Job, CronJob.
 * Une fonction par étape de cours/06-controleurs.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { board, card, comp, fleet, K, MUTED, nodeRow, type Board, type Fleet } from './lib/board';
import { API_SERVER_LABEL, apiServer, controlPlane } from './lib/control-plane';

const CTRL = { x: -9, y: -8 };

/**
 * Un ReplicaSet simulé : remet le nombre de pods `app=web` au niveau désiré.
 * Comme le vrai, il corrige tout l'écart d'un coup (3 manquants → 3 créés).
 */
function replicaSet(
  w: World,
  f: Fleet,
  o: { desired: () => number; label?: string; redraw: () => void },
): void {
  let n = 0;
  w.every(
    1100,
    () => {
      const mine = f.pods.filter((p) => p.tag === 'web');
      const want = o.desired();
      w.fly('ctrl', 'api', { kind: 'req', color: K.probe, dur: 0.4, pop: false });
      if (mine.length === want) return;
      const created: string[] = [];
      for (let i = mine.length; i < want; i++) {
        const name = 'web-' + (++n).toString(36).padStart(2, '0');
        const p = f.add(name, K.v1, undefined, { tag: 'web', ready: false });
        if (!p) break;
        created.push(name);
        w.after(700, () => {
          p.ready = true;
          o.redraw();
        });
      }
      const removed = mine.slice(want);
      for (const victim of removed) {
        w.burst(victim.id, 'fail');
        f.remove(victim.id);
      }
      const what = created.length
        ? `je crée ${created.join(', ')}`
        : `je supprime ${removed.map((p) => p.name).join(', ')}`;
      if (created.length || removed.length)
        w.flash('ctrl', `${mine.length}/${want} : ${what}`, COL.yellow, { ms: 1100 });
      o.redraw();
    },
    500,
  );
}

function base(w: World, slots = 4): { b: Board; f: Fleet; redraw: (extra?: () => void) => void } {
  const b = board(w);
  const f = fleet(nodeRow(['node-1', 'node-2', 'node-3'], { slots }));
  const redraw = (): void => {
    b.put(...f.specs()).draw();
  };
  return { b, f, redraw };
}

export default defineScene({
  legend: [
    [COL.yellow, 'contrôleur'],
    [K.api, API_SERVER_LABEL],
    [K.v1, 'pod géré'],
  ],
  steps: {
    boucle(w) {
      const { b, f, redraw } = base(w);
      for (let i = 0; i < 3; i++) f.add('web-' + i, K.v1, undefined, { tag: 'web' });
      b.put(
        comp('ctrl', CTRL.x, CTRL.y, COL.yellow, 'contrôleur'),
        controlPlane(CTRL.x - 1, CTRL.y - 1, 10.5, 4.5),
        apiServer(CTRL.x + 6, CTRL.y),
        card(
          'loop',
          CTRL.x + 12,
          CTRL.y - 1,
          'boucle de contrôle',
          [
            "1. observer   l'état réel",
            '2. comparer   au désiré : 3',
            '3. agir       créer / supprimer',
          ],
          { w: 230 },
        ),
      );
      redraw();
      b.draw(true);
      replicaSet(w, f, { desired: () => 3, redraw });
      w.every(
        5000,
        () => {
          const victim = f.pods.filter((p) => p.tag === 'web')[0];
          if (!victim) return;
          w.burst(victim.id, 'fail');
          w.flash(victim.id, 'disparu', COL.pink, { ms: 900 });
          f.remove(victim.id);
          redraw();
        },
        2500,
      );
      w.watch([
        ['desire', 'Désiré', () => 3],
        [
          'reel',
          'Réel',
          () => {
            const r = f.pods.filter((p) => p.tag === 'web').length;
            return [r, r === 3 ? 'good' : 'warn'];
          },
        ],
      ]);
    },

    replicaset(w) {
      const { b, f, redraw } = base(w);
      let desired = 3;
      b.put(
        comp('ctrl', CTRL.x, CTRL.y, COL.yellow, 'ReplicaSet web', { fs: 8.5 }),
        controlPlane(CTRL.x - 1, CTRL.y - 1, 10.5, 4.5),
        apiServer(CTRL.x + 6, CTRL.y),
      );
      redraw();
      b.draw(true);
      replicaSet(w, f, { desired: () => desired, redraw });
      const kill = (): void => {
        const victim = f.pods.find((p) => p.tag === 'web');
        if (!victim) return;
        w.burst(victim.id, 'fail');
        f.remove(victim.id);
        redraw();
      };
      w.controls([
        { label: 'Supprimer un pod', danger: true, fn: kill },
        {
          label: 'replicas: 2',
          on: () => desired === 2,
          fn: () => {
            desired = 2;
          },
        },
        {
          label: 'replicas: 3',
          on: () => desired === 3,
          fn: () => {
            desired = 3;
          },
        },
        {
          label: 'replicas: 6',
          on: () => desired === 6,
          fn: () => {
            desired = 6;
          },
        },
      ]);
      w.watch([
        ['desire', 'spec.replicas', () => desired],
        ['reel', 'status.replicas', () => f.pods.filter((p) => p.tag === 'web').length],
      ]);
    },

    selecteur(w) {
      const { b, f } = base(w);
      b.put(
        comp('ctrl', CTRL.x, CTRL.y, COL.yellow, 'ReplicaSet web', { fs: 8.5 }),
        controlPlane(CTRL.x - 1, CTRL.y - 1, 10.5, 4.5),
        apiServer(CTRL.x + 6, CTRL.y),
        card(
          'sel',
          CTRL.x + 12,
          CTRL.y - 1,
          'selector',
          [[['matchLabels: app=web', '#4a55c9', true]], 'replicas: 3'],
          { w: 200 },
        ),
      );
      const redraw = (): void => {
        b.put(
          ...f.specs({
            podPatch: (p) => ({
              label: p.tag === 'web' ? 'app=web' : 'app=debug',
              ...(p.tag === 'web' ? {} : { color: '#d9d2c3' }),
            }),
          }),
        ).draw();
      };
      for (let i = 0; i < 3; i++) f.add('web-' + i, K.v1, undefined, { tag: 'web' });
      redraw();
      b.draw(true);
      replicaSet(w, f, { desired: () => 3, redraw });
      const relabel = (): void => {
        const p = f.pods.find((x) => x.tag === 'web');
        if (!p) return;
        p.tag = 'debug';
        w.flash(p.id, 'app=debug : hors du compte', COL.yellow, { ms: 1500 });
        redraw();
      };
      const extra = (): void => {
        const p = f.add('manuel', K.v1, undefined, { tag: 'web' });
        if (p) w.flash(p.id, 'créé à la main', '#fff', { ms: 1200 });
        redraw();
      };
      w.controls([
        { label: 'Relabelliser un pod', fn: relabel },
        { label: 'Pod app=web en trop', fn: extra },
      ]);
      w.after(2500, relabel);
    },

    daemonset(w) {
      const b = board(w);
      const names = ['node-1', 'node-2', 'node-3'];
      let f = fleet(nodeRow(names, { slots: 2 }));
      const redraw = (): void => {
        b.put(comp('ctrl', CTRL.x, CTRL.y, COL.yellow, 'DaemonSet', { label: 'fluent-bit' }));
        b.put(...f.specs()).draw();
      };
      const sync = (): void => {
        for (const n of f.nodes) {
          if (f.byNode(n.id).some((p) => p.tag === 'ds')) continue;
          w.fly('ctrl', n.id, { kind: 'req', color: COL.yellow, text: 'fluent-bit', dur: 0.8 });
          w.after(800, () => {
            if (!f.byNode(n.id).some((p) => p.tag === 'ds'))
              f.add('fluent-bit', COL.purple, n.id, {
                tag: 'ds',
                badge: 'agent',
                badgeFill: COL.purple,
              });
            redraw();
          });
        }
      };
      f.add('web', K.v1, 'node-0');
      f.add('api', K.v2, 'node-1');
      redraw();
      b.draw(true);
      w.every(1500, sync, 600);
      w.controls([
        {
          label: 'Ajouter un nœud',
          fn: () => {
            if (names.length >= 5) return;
            names.push('node-' + (names.length + 1));
            const keep = f.pods;
            f = fleet(nodeRow(names, { slots: 2 }));
            f.pods = keep;
            redraw();
            b.draw(true);
          },
        },
      ]);
      w.after(4500, () => {
        names.push('node-4');
        const keep = f.pods;
        f = fleet(nodeRow(names, { slots: 2 }));
        f.pods = keep;
        w.flash('ctrl', 'node-4 a rejoint le cluster', '#fff', { ms: 1500 });
        redraw();
        b.draw(true);
      });
      w.watch([
        [
          'n',
          'Nœuds / agents',
          () => `${f.nodes.length} / ${f.pods.filter((p) => p.tag === 'ds').length}`,
        ],
      ]);
    },

    job(w) {
      const { b, f } = base(w, 2);
      const completions = 5;
      let done = 0;
      let failures = 0;
      let started = 0;
      const active = (): number => f.pods.filter((p) => p.tag === 'run').length;
      const redraw = (): void => {
        b.put(
          comp('ctrl', CTRL.x, CTRL.y, COL.yellow, 'Job import', { fs: 9 }),
          card(
            'st',
            CTRL.x + 7,
            CTRL.y - 1,
            'completions 5 · parallelism 2',
            [
              [
                ['réussis ', MUTED],
                [`${done}/${completions}`, done === completions ? COL.greenD : '#1d1b18', true],
              ],
              [
                ['échecs  ', MUTED],
                [`${failures}/4 (backoffLimit)`, failures ? COL.red : '#1d1b18', true],
              ],
            ],
            { w: 240 },
          ),
          ...f.specs({
            podPatch: (p) =>
              p.tag === 'ok'
                ? { badge: 'Completed', badgeFill: COL.green, dim: true }
                : p.tag === 'ko'
                  ? { badge: 'Error', badgeFill: COL.pink, down: true }
                  : { badge: 'Running', badgeFill: COL.yellow },
          }),
        ).draw();
      };
      redraw();
      b.draw(true);
      w.every(
        900,
        () => {
          if (done >= completions) return;
          // parallelism 2 : on lance d'un coup tous les pods qui manquent
          while (active() < 2 && done + active() < completions) {
            let p = f.add('import-' + started, K.pod, undefined, { tag: 'run' });
            if (!p) {
              // plus de place : on fait le ménage d'un ancien pod terminé
              const old = f.pods.find((x) => x.tag === 'ok' || x.tag === 'ko');
              if (!old) break;
              f.remove(old.id);
              p = f.add('import-' + started, K.pod, undefined, { tag: 'run' });
              if (!p) break;
            }
            started++;
            const pod = p;
            redraw();
            const fail = started === 3;
            w.after(2000 + Math.random() * 1200, () => {
              pod.tag = fail ? 'ko' : 'ok';
              if (fail) {
                failures++;
                w.burst(pod.id, 'fail');
              } else {
                done++;
                w.burst(pod.id, 'ok', COL.green);
              }
              redraw();
              if (done === completions) w.flash('ctrl', 'Job Complete', COL.green, { ms: 2500 });
            });
          }
        },
        500,
      );
    },

    cronjob(w) {
      const { b, f } = base(w, 2);
      let minute = 0;
      let skipped = 0;
      const redraw = (): void => {
        b.put(
          comp('ctrl', CTRL.x, CTRL.y, COL.yellow, 'CronJob backup', { fs: 8.5 }),
          card(
            'clock',
            CTRL.x + 7,
            CTRL.y - 1,
            'schedule: */1 * * * *',
            [
              [
                ['10:0' + (minute % 10), '#1d1b18', true],
                ['  concurrencyPolicy: Forbid', MUTED],
              ],
              [
                ['tours sautés : ', MUTED],
                [String(skipped), skipped ? COL.red : '#1d1b18', true],
              ],
            ],
            { w: 250 },
          ),
          ...f.specs({
            podPatch: (p) =>
              p.tag === 'ok'
                ? { badge: 'Completed', badgeFill: COL.green, dim: true }
                : { badge: 'Running', badgeFill: COL.yellow },
          }),
        ).draw();
      };
      redraw();
      b.draw(true);
      w.every(
        2600,
        () => {
          minute++;
          const running = f.pods.find((p) => p.tag === 'run');
          if (running) {
            skipped++;
            w.flash('ctrl', 'Job précédent en cours : tour sauté', COL.pink, { ms: 1500 });
            redraw();
            return;
          }
          const done = f.pods.filter((p) => p.tag === 'ok');
          const oldest = done[0];
          if (done.length >= 3 && oldest) f.remove(oldest.id); // successfulJobsHistoryLimit: 3
          w.pulse('ctrl');
          const p = f.add(`backup-10${String(minute).padStart(2, '0')}`, K.v2, undefined, {
            tag: 'run',
          });
          redraw();
          if (!p) return;
          const long = minute === 4;
          w.after(long ? 4400 : 1500, () => {
            p.tag = 'ok';
            redraw();
          });
        },
        600,
      );
    },
  },
});
