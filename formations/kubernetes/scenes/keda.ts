/*
 * Scène « Autoscaling piloté par les événements » : limites du HPA, ScaledObject, scale to zero, ScaledJob.
 * Une fonction par étape de cours/15-keda.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { board, card, comp, K, MUTED, pad, pod, server, wire, type Board } from './lib/board';

const gauge = (v: number, max: number, n = 12): string => {
  const f = Math.round((Math.min(v, max) / max) * n);
  return '█'.repeat(f) + '░'.repeat(n - f);
};

interface Q {
  b: Board;
  lag: number;
  /** Production par seconde (en messages). */
  rate: number;
  consumers: number;
  max: number;
  redraw(): void;
  setConsumers(n: number): void;
}

/** Kafka → consumers, avec un lag qui monte ou descend selon le débit et le nombre de consumers. */
function queue(
  w: World,
  o: { title: string; scaler: string | null; min: number; max: number; start: number },
): Q {
  const b = board(w);
  const q: Q = {
    b,
    lag: 0,
    rate: 40,
    consumers: o.start,
    max: o.max,
    redraw() {
      b.put(
        comp('prod', -16, -3, COL.orange, 'producers'),
        server('kafka', -9, -4, {
          label: 'topic commandes · 6 partitions',
          color: COL.blue,
        }),
        card(
          'lag',
          -9,
          3,
          'lag du groupe commandes',
          [[[gauge(q.lag, 1200), q.lag > 500 ? COL.red : COL.greenD], ` ${Math.round(q.lag)}`]],
          { w: 220 },
        ),
        o.scaler ? comp('keda', -2, -12, COL.yellow, o.scaler, { fs: 9 }) : null,
      ).wire(wire('prod', 'kafka'), o.scaler ? wire('keda', 'kafka') : null);
      for (let i = 0; i < 8; i++) {
        const id = 'c' + i;
        if (i < q.consumers)
          b.put(
            pod(id, 0 + (i % 4) * 2, -3 + Math.floor(i / 4) * 2.4 + (i % 4) * 0.4, K.v2, {
              workload: 'worker',
              label: i < 6 ? 'p' + i : 'inactif',
              dim: i >= 6,
              badge: o.scaler ? null : '15 % CPU',
              badgeFill: COL.green,
            }),
          );
        else b.del(id);
      }
      b.draw();
    },
    setConsumers(n) {
      q.consumers = Math.max(o.min, Math.min(o.max, n));
      q.redraw();
    },
  };
  w.every(
    500,
    () => {
      const active = Math.min(6, q.consumers);
      q.lag = Math.max(0, q.lag + q.rate / 2 - active * 18);
      q.redraw();
    },
    500,
  );
  w.every(
    400,
    () => {
      if (Math.random() * 120 < q.rate)
        w.fly('prod', 'kafka', { kind: 'msg', color: K.req, dur: 0.5, pop: false });
      const active = Math.min(6, q.consumers);
      if (q.lag > 0 && active > 0)
        w.fly('kafka', 'c' + Math.floor(Math.random() * active), {
          kind: 'msg',
          color: K.req,
          dur: 0.6,
          pop: false,
        });
    },
    300,
  );
  return q;
}

export default defineScene({
  legend: [
    [COL.blue, 'Kafka'],
    [K.v2, 'consumer'],
    [COL.yellow, 'autoscaler'],
  ],
  steps: {
    'limites-hpa'(w) {
      const q = queue(w, { title: '', scaler: null, min: 2, max: 2, start: 2 });
      q.b
        .put(
          comp('hpa', -2, -12, COL.yellow, 'HPA CPU', { fs: 9, label: 'CPU 15 % : rien à faire' }),
        )
        .wire(wire('hpa', 'c0'));
      q.redraw();
      q.b.draw(true);
      w.after(2000, () => {
        q.rate = 180;
        w.flash('prod', 'pic de commandes', COL.yellow, { ms: 1500 });
      });
      w.every(2000, () => w.flash('hpa', 'CPU 15 % < 50 % : OK', '#fff', { ms: 900 }), 3000);
      w.watch([
        ['lag', 'Lag', () => [Math.round(q.lag), q.lag > 500 ? 'bad' : '']],
        ['cpu', 'CPU des consumers', () => ['15 %', 'good']],
        ['n', 'Consumers', () => q.consumers],
      ]);
    },

    scaledobject(w) {
      const q = queue(w, { title: '', scaler: 'KEDA', min: 1, max: 6, start: 1 });
      q.redraw();
      q.b
        .put(
          card(
            'so',
            4,
            -14,
            'ScaledObject',
            [
              [['lagThreshold: ', MUTED], '100'],
              [['max: ', MUTED], '6 (= partitions)'],
            ],
            { w: 190 },
          ),
        )
        .draw(true);
      w.every(
        1500,
        () => {
          w.fly('keda', 'kafka', {
            kind: 'req',
            color: COL.yellow,
            text: 'lag ?',
            dur: 0.5,
            pop: false,
          });
          const want = Math.ceil(q.lag / 100);
          if (want !== q.consumers) {
            w.flash(
              'keda',
              `lag ${Math.round(q.lag)} → ${Math.max(1, Math.min(6, want))} répliques`,
              COL.yellow,
              { ms: 1000 },
            );
            q.setConsumers(want);
          }
        },
        1000,
      );
      const peak = (): void => {
        q.rate = 200;
        w.after(9000, () => {
          q.rate = 30;
        });
      };
      w.after(1500, peak);
      w.controls([{ label: 'Pic de commandes', fn: peak }]);
      w.watch([
        ['lag', 'Lag', () => [Math.round(q.lag), q.lag > 500 ? 'bad' : 'good']],
        ['n', 'Consumers', () => q.consumers],
      ]);
    },

    'scale-zero'(w) {
      const q = queue(w, { title: '', scaler: 'KEDA', min: 0, max: 6, start: 0 });
      q.rate = 0;
      q.redraw();
      q.b.draw(true);
      let idle = 0;
      w.every(
        1200,
        () => {
          w.fly('keda', 'kafka', {
            kind: 'req',
            color: COL.yellow,
            text: 'lag ?',
            dur: 0.5,
            pop: false,
          });
          if (q.lag > 0 && q.consumers === 0) {
            w.flash('keda', 'activation : 0 → 1', COL.green, { ms: 1400 });
            q.setConsumers(1);
            idle = 0;
          } else if (q.lag === 0 && q.consumers > 0) {
            idle++;
            if (idle >= 3) {
              w.flash('keda', 'cooldown écoulé : → 0', '#fff', { ms: 1400 });
              q.setConsumers(0);
            }
          } else idle = 0;
        },
        1000,
      );
      const burst = (): void => {
        q.rate = 60;
        w.after(2500, () => {
          q.rate = 0;
        });
      };
      w.after(2500, burst);
      w.controls([{ label: 'Quelques messages', fn: burst }]);
      w.watch([
        ['n', 'Consumers', () => [q.consumers, q.consumers ? 'warn' : 'good']],
        ['lag', 'Lag', () => Math.round(q.lag)],
      ]);
    },

    scaledjob(w) {
      const b = board(w);
      let waiting = 0;
      let seq = 0;
      /** Jobs en cours : avancement et emplacement fixe (8 places). */
      const jobs = new Map<string, { pct: number; slot: number }>();
      const SLOTS = 8;
      const freeSlot = (): number | null => {
        const used = new Set([...jobs.values()].map((j) => j.slot));
        for (let k = 0; k < SLOTS; k++) if (!used.has(k)) return k;
        return null;
      };
      const draw = (): void => {
        b.put(
          comp('prod', -16, -3, COL.orange, 'uploads'),
          server('mq', -9, -4, {
            label: `file videos · ${waiting} en attente`,
            color: COL.purple,
          }),
          comp('keda', -2, -12, COL.yellow, 'KEDA', { label: 'ScaledJob' }),
          pad('jobs', 0, -5, 12.5, 7.8, 'Jobs encode · 1 pod par vidéo'),
        ).wire(wire('prod', 'mq'), wire('keda', 'mq'));
        for (const [id, { pct, slot }] of jobs) {
          b.put(
            pod(
              id,
              1 + (slot % 4) * 3,
              -4 + Math.floor(slot / 4) * 3.6,
              pct >= 100 ? '#d9d2c3' : K.v2,
              {
                workload: 'worker',
                name: id,
                label: pct >= 100 ? '✓ Completed' : `${pct} %`,
                labelFill: pct >= 100 ? COL.green : COL.yellow,
                dim: pct >= 100,
              },
            ),
          );
        }
        b.draw();
      };
      draw();
      b.draw(true);
      w.every(
        1800,
        () => {
          if (Math.random() < 0.7) {
            waiting++;
            w.fly('prod', 'mq', { kind: 'msg', color: K.req, text: 'video.mp4', dur: 0.6 });
          }
          draw();
        },
        300,
      );
      w.every(
        1500,
        () => {
          const slot = freeSlot();
          if (!waiting || slot === null) return;
          waiting--;
          const id = 'encode-' + ++seq;
          jobs.set(id, { pct: 0, slot });
          w.flash('keda', '1 message → 1 Job', COL.yellow, { ms: 900 });
          draw();
          w.fly('mq', id, { kind: 'msg', color: K.req, dur: 0.6 });
        },
        1200,
      );
      w.every(
        600,
        () => {
          for (const [id, j] of jobs) {
            if (j.pct >= 100) continue;
            j.pct = Math.min(100, j.pct + 10);
            // un Job terminé reste visible un instant, puis son pod est nettoyé
            if (j.pct === 100)
              w.after(1400, () => {
                jobs.delete(id);
                b.del(id);
                draw();
              });
          }
          draw();
        },
        600,
      );
    },
  },
});
