/*
 * Scène « Cycle de vie et sondes » : phases, CrashLoopBackOff, liveness, startup, bonne sonde.
 * Une fonction par étape de cours/03-cycle-de-vie.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { board, card, comp, cyl, K, MUTED, pad, pod, script, wire, type Board } from './lib/board';

/** Décor commun : un nœud, son kubelet et un pod. */
function stage(w: World, extra = 0): Board {
  const b = board(w);
  b.put(
    pad('node', -4, -3, 10 + extra, 6, 'node-1'),
    comp('kubelet', -3.2, -2.2, COL.orange, 'kubelet'),
  ).wire(wire('kubelet', 'web'));
  return b;
}
const badgeOf = (phase: string): { badge: string; badgeFill: string } => ({
  badge: phase,
  badgeFill:
    phase === 'Running' || phase === 'Succeeded'
      ? COL.green
      : phase.includes('BackOff') || phase === 'Failed' || phase === 'Error'
        ? COL.pink
        : COL.yellow,
});

export default defineScene({
  legend: [
    [COL.orange, 'kubelet'],
    [K.pod, 'pod'],
    [K.probe, 'sonde'],
  ],
  steps: {
    phases(w) {
      const b = stage(w, 6);
      const show = (
        id: string,
        x: number,
        phase: string,
        o: { down?: boolean; dim?: boolean } = {},
      ): void => {
        b.put(pod(id, x, -0.5, K.pod, { label: id, ...badgeOf(phase), ...o })).draw();
      };
      const cycle = (): void => {
        b.del('web', 'job').draw();
        script(w, [
          [300, () => show('web', 1.5, 'Pending', { dim: true })],
          [1200, () => show('web', 1.5, 'ContainerCreating', { dim: true })],
          [1200, () => show('web', 1.5, 'Running')],
          [400, () => show('job', 6, 'Pending', { dim: true })],
          [1000, () => show('job', 6, 'Running')],
          [2200, () => show('job', 6, 'Succeeded', { dim: true })],
          [1200, () => w.burst('web', 'fail')],
          [0, () => show('web', 1.5, 'Error', { down: true })],
          [
            900,
            () =>
              w.fly('kubelet', 'web', {
                kind: 'req',
                color: COL.orange,
                text: 'restartPolicy: Always',
                dur: 0.8,
              }),
          ],
          [900, () => show('web', 1.5, 'Running')],
        ]);
      };
      cycle();
      w.every(12000, cycle, 12000);
      w.controls([{ label: 'Rejouer le cycle', fn: cycle }]);
    },

    crashloop(w) {
      const b = stage(w);
      let restarts = 0;
      let backoff = 1; // 10 s réels, accélérés : 1 s ici
      let phase = 'Running';
      let retryAt: number | null = null;
      const retryText = (): string => {
        if (retryAt === null) return phase === 'CrashLoopBackOff' ? 'Redémarrage…' : '—';
        const seconds = Math.max(1, Math.ceil((retryAt - w.now()) / 100));
        return `dans ${seconds} s`;
      };
      const draw = (): void => {
        b.put(
          pod('web', 2, -0.5, K.pod, {
            label: 'web',
            ...badgeOf(phase),
            down: phase !== 'Running',
          }),
          card(
            'st',
            8,
            2,
            'kubectl get pods',
            [
              [['NAME  STATUS              RESTARTS', MUTED]],
              [
                ['web   ', '#1d1b18', true],
                [phase.padEnd(20), phase === 'Running' ? COL.greenD : COL.red, true],
                String(restarts),
              ],
              [
                ['Relance : ', MUTED],
                [retryText(), '#1d1b18', true],
              ],
            ],
            { w: 300 },
          ),
        ).draw();
      };
      const crash = (): void => {
        phase = 'Error';
        w.burst('web', 'fail');
        w.flash('web', 'exit code 1', COL.pink, { ms: 900 });
        draw();
        w.after(700, () => {
          phase = 'CrashLoopBackOff';
          const delay = backoff * 1000;
          retryAt = w.now() + delay;
          draw();
          w.flash('kubelet', `attente ${backoff * 10} s`, '#fff', { ms: delay });
          const countdown = w.every(100, draw);
          w.after(delay, () => {
            countdown.kill();
            retryAt = null;
            restarts++;
            backoff = Math.min(backoff * 2, 30);
            draw();
            w.fly('kubelet', 'web', {
              kind: 'req',
              color: COL.orange,
              text: 'redémarre',
              dur: 0.6,
            });
            w.after(700, () => {
              phase = 'Running';
              draw();
              w.after(1200, crash);
            });
          });
        });
      };
      draw();
      b.draw(true);
      w.after(1500, crash);
      w.watch([
        ['restarts', 'Redémarrages', () => [restarts, restarts > 2 ? 'bad' : '']],
        ['delai', 'Prochain délai', () => `${Math.min(backoff * 10, 300)} s`],
      ]);
    },

    liveness(w) {
      const b = stage(w);
      let blocked = false;
      let fails = 0;
      let restarts = 0;
      const threshold = 3;
      const draw = (): void => {
        b.put(
          pod('web', 2, -0.5, K.pod, {
            label: 'web',
            badge: blocked ? 'bloquée' : 'Running',
            badgeFill: blocked ? COL.pink : COL.green,
            dim: blocked,
          }),
          card(
            'probe',
            8,
            2,
            'livenessProbe',
            [
              'httpGet /healthz · toutes les 10 s',
              [
                ['échecs consécutifs : ', MUTED],
                [`${fails} / ${threshold}`, fails ? COL.red : COL.greenD, true],
              ],
            ],
            { w: 250 },
          ),
        ).draw();
      };
      draw();
      b.draw(true);
      w.every(
        1300,
        () => {
          w.fly('kubelet', 'web', {
            kind: 'req',
            color: K.probe,
            text: 'GET /healthz',
            dur: 0.6,
            pop: false,
            onArrive: () => {
              if (!blocked) {
                fails = 0;
                w.fly('web', 'kubelet', { kind: 'ack', color: COL.green, text: '200', dur: 0.5 });
                draw();
                return;
              }
              fails++;
              w.flash('web', 'timeout', COL.pink, { ms: 700 });
              draw();
              if (fails >= threshold) {
                w.after(500, () => {
                  restarts++;
                  fails = 0;
                  blocked = false;
                  w.burst('web', 'ok', COL.green);
                  w.flash('kubelet', `Relance du conteneur après ${threshold} échecs`, COL.yellow, {
                    ms: 1600,
                  });
                  draw();
                });
              }
            },
          });
        },
        500,
      );
      w.controls([
        {
          label: "Bloquer l'application",
          danger: true,
          fn: () => {
            blocked = true;
            draw();
          },
        },
      ]);
      w.after(3000, () => {
        blocked = true;
        draw();
      });
      w.watch([
        ['fails', 'Échecs consécutifs', () => [fails, fails ? 'warn' : '']],
        ['restarts', 'Redémarrages', () => restarts],
      ]);
    },

    startup(w) {
      const b = stage(w);
      let withStartup = false;
      let progress = 0; // % du démarrage (30 s réels, 6 s ici)
      let started = false;
      let fails = 0;
      let restarts = 0;
      let startupOk = false;
      const draw = (): void => {
        b.put(
          pod('web', 2, -0.5, K.pod, {
            label: 'web (JVM)',
            badge: started ? 'Running' : `démarrage ${progress} %`,
            badgeFill: started ? COL.green : COL.yellow,
            dim: !started,
          }),
          card(
            'probe',
            8,
            2,
            withStartup ? 'startupProbe + liveness' : 'liveness seule',
            [
              withStartup
                ? startupOk
                  ? 'startup OK : liveness active'
                  : 'startup en cours : liveness en pause'
                : 'liveness active dès le début',
              [
                ['échecs : ', MUTED],
                [`${fails} / 3`, fails ? COL.red : COL.greenD, true],
              ],
            ],
            { w: 260 },
          ),
        ).draw();
      };
      const boot = (): void => {
        progress = 0;
        started = false;
        startupOk = false;
        fails = 0;
        draw();
      };
      draw();
      b.draw(true);
      w.every(
        300,
        () => {
          if (started) return;
          progress = Math.min(100, progress + 5);
          if (progress >= 100) {
            started = true;
            w.burst('web', 'ok', COL.green);
          }
          draw();
        },
        300,
      );
      w.every(
        1200,
        () => {
          const probe = withStartup && !startupOk ? 'startup' : 'liveness';
          w.fly('kubelet', 'web', {
            kind: 'req',
            color: probe === 'startup' ? COL.purple : K.probe,
            text: probe,
            dur: 0.5,
            pop: false,
            onArrive: () => {
              if (started) {
                if (probe === 'startup') startupOk = true;
                fails = 0;
                draw();
                return;
              }
              if (probe === 'startup') return; // tolérée : jusqu'à 30 échecs
              fails++;
              draw();
              if (fails >= 3) {
                restarts++;
                w.burst('web', 'fail');
                w.flash('kubelet', 'liveness KO : redémarre… avant la fin du démarrage', COL.pink, {
                  ms: 1800,
                });
                boot();
              }
            },
          });
        },
        900,
      );
      w.controls([
        {
          label: 'startupProbe',
          on: () => withStartup,
          fn: () => {
            withStartup = !withStartup;
            boot();
          },
        },
      ]);
      w.watch([
        ['restarts', 'Redémarrages', () => [restarts, restarts ? 'bad' : '']],
        ['etat', 'Application', () => (started ? ['démarrée', 'good'] : [`${progress} %`, 'warn'])],
      ]);
    },

    'bonne-sonde'(w) {
      const b = board(w);
      let dbUp = true;
      let checksDb = true;
      const pods = ['web-1', 'web-2', 'web-3'];
      const down = new Set<string>();
      let restarts = 0;
      const draw = (): void => {
        b.put(
          pad('node', -5, -3, 12, 6, 'cluster'),
          comp('kubelet', -4.2, -2.2, COL.orange, 'kubelets'),
          cyl('db', 12, -2, { name: 'db', down: !dbUp, color: COL.blue }),
        );
        pods.forEach((id, i) => {
          b.put(
            pod(id, 0 + i * 2, -1 + i * 0.4, K.pod, {
              label: id,
              down: down.has(id),
              dim: down.has(id),
            }),
          );
        });
        b.put(
          card(
            'probe',
            -6,
            4,
            'livenessProbe',
            checksDb
              ? ['GET /healthz → teste aussi la base ✗']
              : ['GET /healthz → le processus répond ✓'],
            {
              w: 260,
            },
          ),
        ).draw();
      };
      draw();
      b.draw(true);
      w.every(
        1600,
        () => {
          pods.forEach((id, i) => {
            w.after(i * 150, () => {
              w.fly('kubelet', id, {
                kind: 'req',
                color: K.probe,
                dur: 0.5,
                pop: false,
                onArrive: () => {
                  const ok = !checksDb || dbUp;
                  if (checksDb)
                    w.fly(id, 'db', {
                      kind: 'req',
                      color: K.probe,
                      dur: 0.5,
                      pop: false,
                      ...(dbUp ? {} : { failAt: 0.8 }),
                    });
                  if (ok) return;
                  down.add(id);
                  restarts++;
                  w.burst(id, 'fail');
                  draw();
                  w.after(800, () => {
                    down.delete(id);
                    draw();
                  });
                },
              });
            });
          });
        },
        800,
      );
      w.controls([
        {
          label: 'Couper la base',
          danger: true,
          on: () => !dbUp,
          fn: () => {
            dbUp = !dbUp;
            draw();
          },
        },
        {
          label: 'Liveness teste la base',
          on: () => checksDb,
          fn: () => {
            checksDb = !checksDb;
            draw();
          },
        },
      ]);
      w.after(2500, () => {
        dbUp = false;
        draw();
      });
      w.watch([['restarts', 'Redémarrages', () => [restarts, restarts ? 'bad' : 'good']]]);
    },
  },
});
