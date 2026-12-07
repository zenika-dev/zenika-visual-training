/*
 * Scène « Ressources et QoS » : requests et placement, OOMKilled, throttling CPU, classes de QoS, éviction.
 * Une fonction par étape de cours/04-ressources-qos.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene, type RichLine } from '@zenika-visual-training/engine/types';
import { board, card, comp, K, MUTED, pad, pod, script, wire, WORKLOAD } from './lib/board';

/** Jauge texte : ███░░ 3/5. */
const gauge = (used: number, total: number, n = 12): string => {
  const f = Math.round((Math.min(used, total) / total) * n);
  return '█'.repeat(f) + '░'.repeat(n - f);
};
const QOS_FILL = { Guaranteed: COL.green, Burstable: COL.yellow, BestEffort: COL.pink } as const;
type Qos = keyof typeof QOS_FILL;

export default defineScene({
  legend: [
    [K.pod, 'pod'],
    [COL.purple, 'scheduler'],
    [COL.orange, 'kubelet'],
  ],
  steps: {
    requests(w) {
      const b = board(w);
      const nodes = [
        { id: 'n1', x: -6, used: 0, pods: [] as string[] },
        { id: 'n2', x: 3, used: 0, pods: [] as string[] },
      ];
      const draw = (): void => {
        for (const n of nodes) {
          b.put(
            pad(n.id, n.x, -1, 7, 5.5, n.id === 'n1' ? 'node-1 · 4 CPU' : 'node-2 · 4 CPU'),
            card(
              'c-' + n.id,
              n.x + 7,
              4.5,
              '',
              [
                [
                  ['CPU demandé ', MUTED],
                  [gauge(n.used, 4, 8), n.used >= 4 ? COL.red : COL.greenD],
                  ` ${n.used}/4`,
                ],
              ],
              {
                w: 190,
                dy: 0,
              },
            ),
          );
        }
        b.draw();
      };
      b.put(comp('sched', -2, -8, COL.purple, 'scheduler'));
      draw();
      b.draw(true);
      const queue = [
        { name: 'api', cpu: 1, color: WORKLOAD.api.color },
        { name: 'web', cpu: 1, color: WORKLOAD.web.color },
        { name: 'worker', cpu: 1, color: WORKLOAD.worker.color },
        { name: 'cache', cpu: 1, color: WORKLOAD.cache.color },
        { name: 'gros', cpu: 3, color: K.pod },
      ];
      w.legend([
        [WORKLOAD.api.color, 'API'],
        [WORKLOAD.web.color, 'Web'],
        [WORKLOAD.worker.color, 'Worker'],
        [WORKLOAD.cache.color, 'Cache'],
        [K.pod, 'Pod générique'],
        [COL.purple, 'Scheduler'],
      ]);
      queue.forEach((p, i) => {
        w.after(800 + i * 1500, () => {
          const n = nodes.filter((x) => 4 - x.used >= p.cpu).sort((a, c) => a.used - c.used)[0];
          const size = 0.7 + p.cpu * 0.3;
          if (!n) {
            b.put(
              pod('p-' + p.name, -1.5, -4.5, p.color, {
                scale: size,
                label: `${p.name} · ${p.cpu} CPU`,
                badge: 'Pending',
                badgeFill: COL.pink,
                dim: true,
              }),
            ).draw();
            w.flash('sched', '0/2 nodes : Insufficient cpu', COL.pink, { ms: 3000 });
            return;
          }
          const k = n.pods.length;
          n.pods.push(p.name);
          n.used += p.cpu;
          w.pulse('sched');
          b.put(
            pod('p-' + p.name, n.x + 0.8 + (k % 2) * 3, -0.2 + Math.floor(k / 2) * 2.2, p.color, {
              scale: size,
              label: `${p.name} · ${p.cpu}`,
            }),
          );
          draw();
        });
      });
      w.watch([['libre', 'CPU libre (total)', () => 8 - nodes.reduce((s, n) => s + n.used, 0)]]);
    },

    memoire(w) {
      const b = board(w);
      let mem = 180;
      let restarts = 0;
      let dead = false;
      const draw = (): void => {
        b.put(
          pad('node', -4, -3, 9, 6, 'node-1'),
          comp('kubelet', -3.2, -2.2, COL.orange, 'kubelet'),
          pod('web', 1.5, -0.5, K.pod, {
            label: 'web',
            down: dead,
            badge: dead ? 'OOMKilled' : 'Running',
            badgeFill: dead ? COL.pink : COL.green,
            h: 0.6 + (mem / 512) * 1.2,
          }),
          card(
            'm',
            7,
            2,
            'mémoire du conteneur',
            [
              [[gauge(mem, 512), mem > 420 ? COL.red : COL.greenD], ` ${mem} Mi`],
              [['request 256Mi · limit 512Mi', MUTED]],
            ],
            { w: 240 },
          ),
        )
          .wire(wire('kubelet', 'web'))
          .draw();
      };
      draw();
      b.draw(true);
      w.every(
        350,
        () => {
          if (dead) return;
          mem += 14;
          if (mem > 512) {
            dead = true;
            restarts++;
            mem = 512;
            w.burst('web', 'fail');
            w.flash('web', 'OOMKilled · exit 137', COL.pink, { ms: 1500 });
            w.after(1600, () => {
              w.fly('kubelet', 'web', {
                kind: 'req',
                color: COL.orange,
                text: 'redémarre',
                dur: 0.6,
              });
              w.after(700, () => {
                dead = false;
                mem = 180;
                draw();
              });
            });
          }
          draw();
        },
        500,
      );
      w.watch([
        ['mem', 'Mémoire', () => [`${mem} Mi`, mem > 420 ? 'bad' : '']],
        ['restarts', 'Redémarrages', () => restarts],
      ]);
    },

    cpu(w) {
      const b = board(w);
      let limited = false;
      const lat: number[] = [];
      const draw = (): void => {
        b.put(
          pad('node', -2, -3, 9, 6, 'node-1 · CPU libre'),
          comp('client', -10, -1, K.client, 'clients'),
          pod('web', 2, -0.5, K.pod, {
            label: 'web',
            badge: limited ? 'limit 200m : bridé' : 'pas de limit',
            badgeFill: limited ? COL.yellow : COL.green,
          }),
          card(
            'q',
            7,
            3,
            'quota CFS (période 100 ms)',
            [
              limited
                ? [[gauge(20, 100, 10), COL.red], '  20 ms puis attente']
                : [[gauge(100, 100, 10), COL.greenD], '  tout le CPU libre'],
            ],
            { w: 250 },
          ),
        )
          .wire(wire('client', 'web'))
          .draw();
      };
      draw();
      b.draw(true);
      w.every(
        700,
        () => {
          const t = limited ? 1.6 + Math.random() * 0.8 : 0.35 + Math.random() * 0.15;
          w.fly('client', 'web', {
            kind: 'req',
            color: K.req,
            dur: 0.6,
            pop: false,
            onArrive: () => {
              const h = w.hold('web', limited ? COL.yellow : COL.green);
              w.after(t * 1000, () => {
                h.release();
                lat.push(t * 100);
                if (lat.length > 8) lat.shift();
                w.fly('web', 'client', { kind: 'ack', color: COL.green, dur: 0.6 });
              });
            },
          });
        },
        300,
      );
      w.controls([
        {
          label: 'Limite CPU 200m',
          on: () => limited,
          fn: () => {
            limited = !limited;
            lat.length = 0;
            draw();
          },
        },
      ]);
      w.after(5000, () => {
        limited = true;
        lat.length = 0;
        draw();
      });
      w.watch([
        [
          'lat',
          'Latence moyenne',
          () => {
            const m = lat.length ? Math.round(lat.reduce((s, x) => s + x, 0) / lat.length) : 0;
            return [`${m} ms`, m > 100 ? 'bad' : 'good'];
          },
        ],
      ]);
    },

    qos(w) {
      const b = board(w);
      const rows: { id: string; q: Qos; y: string }[] = [
        {
          id: 'db',
          q: 'Guaranteed',
          y: 'requests: { cpu: 1, memory: 2Gi }\nlimits:   { cpu: 1, memory: 2Gi }',
        },
        {
          id: 'api',
          q: 'Burstable',
          y: 'requests: { cpu: 250m, memory: 256Mi }\nlimits:   { memory: 512Mi }',
        },
        { id: 'batch', q: 'BestEffort', y: '# ni requests ni limits' },
      ];
      rows.forEach((r, i) => {
        const x = -6 + i * 6;
        b.put(
          pod(r.id, x, 0, K.pod, {
            label: r.id,
            badge: r.q,
            badgeFill: QOS_FILL[r.q],
            scale: 1.4,
          }),
          card(
            'y-' + r.id,
            x,
            3,
            '',
            r.y.split('\n').map((l): RichLine => [[l, l.startsWith('#') ? MUTED : '#1d1b18']]),
            { w: 250, fs: 10 },
          ),
        );
      });
      b.draw(true);
      script(
        w,
        rows.map((r, i) => [i === 0 ? 600 : 900, () => w.pulse(r.id)] as const),
      );
    },

    eviction(w) {
      const b = board(w);
      const pods: { id: string; q: Qos; mem: number; gone?: boolean }[] = [
        { id: 'db', q: 'Guaranteed', mem: 2 },
        { id: 'api', q: 'Burstable', mem: 1.5 },
        { id: 'web', q: 'Burstable', mem: 1 },
        { id: 'batch', q: 'BestEffort', mem: 1.5 },
        { id: 'tmp', q: 'BestEffort', mem: 0.5 },
      ];
      let pressure = 5.5;
      const used = (): number =>
        pods.filter((p) => !p.gone).reduce((s, p) => s + p.mem, 0) + pressure - 5.5;
      const draw = (): void => {
        b.put(
          pad('node', -6, -3, 14, 6, 'node-1 · 8 Gi'),
          comp('kubelet', -5.2, -2.2, COL.orange, 'kubelet'),
        );
        pods.forEach((p, i) => {
          b.put(
            pod(p.id, -1 + i * 1.9, -0.6 + (i % 2) * 1.4, K.pod, {
              label: p.id,
              badge: p.gone ? 'Evicted' : p.q,
              badgeFill: p.gone ? '#e4e4e8' : QOS_FILL[p.q],
              down: p.gone ?? false,
              dim: p.gone ?? false,
            }),
          );
        });
        const u = used();
        b.put(
          card(
            'm',
            10,
            3,
            'mémoire du nœud',
            [
              [[gauge(u, 8), u > 7 ? COL.red : COL.greenD], ` ${u.toFixed(1)} / 8 Gi`],
              u > 7 ? [['MemoryPressure', COL.red, true]] : [['OK', COL.greenD, true]],
            ],
            { w: 230 },
          ),
        ).draw();
      };
      draw();
      b.draw(true);
      const order: Qos[] = ['BestEffort', 'Burstable', 'Guaranteed'];
      w.every(
        900,
        () => {
          if (used() < 8) {
            pressure += 0.35;
            draw();
            return;
          }
          for (const q of order) {
            const victim = pods
              .filter((p) => !p.gone && p.q === q)
              .sort((a, c) => c.mem - a.mem)[0];
            if (victim) {
              w.fly('kubelet', victim.id, { kind: 'req', color: COL.red, text: 'evict', dur: 0.6 });
              w.after(650, () => {
                victim.gone = true;
                w.burst(victim.id, 'fail');
                draw();
              });
              return;
            }
          }
        },
        800,
      );
      w.watch([['exp', 'Pods expulsés', () => pods.filter((p) => p.gone).length]]);
      w.controls([
        {
          label: 'Rejouer',
          fn: () => {
            for (const p of pods) delete p.gone;
            pressure = 5.5;
            draw();
          },
        },
      ]);
    },
  },
});
