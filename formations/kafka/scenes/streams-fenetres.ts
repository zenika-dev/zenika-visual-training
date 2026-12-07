import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { createActor, setup } from 'xstate';
import { diagram, journeyPlayer, panel, STREAM_LEGEND, topic, op, window } from './lib/streams';

const SALES = [2, 8, 17] as const;
type WindowMode = 'Tumbling' | 'Hopping' | 'Session';
const TUMBLING = [0, 10] as const;
const HOPPING = [0, 5, 10, 15] as const;

function windowing(w: World, suppress: boolean): void {
  diagram(
    w,
    [
      topic('in', 'ventes', -1.5, 0, 'source', 'avec horodatage'),
      window('window', 'fenêtre [0, 10[', 0, 0, '40 €'),
      topic('out', suppress ? 'résultat final' : 'mises à jour', 1.5, 0, 'sink'),
      panel('time', 'Temps de flux et état', -270, 105, ['Minute 04', 'Fenêtre ouverte'], 315),
      panel(
        'result',
        suppress ? 'Tampon Suppress' : 'Dernière publication',
        105,
        105,
        suppress ? ['40 € retenus', 'Aucune émission'] : ['Lille · 40 €'],
        290,
      ),
    ],
    [
      ['in', 'window'],
      ['window', 'out'],
    ],
  );
  type WindowEvent = { type: 'MINUTE_12' | 'MINUTE_14' | 'LATE_SALE' };
  const flow = setup<{ time: number; total: number; rejected: number }, WindowEvent>({});
  const machine = flow.createMachine({
    context: { time: 4, total: 40, rejected: 0 },
    initial: 'open',
    states: {
      open: {
        on: {
          MINUTE_12: { actions: flow.assign({ time: 12 }) },
          MINUTE_14: {
            target: 'closed',
            actions: [
              flow.assign({ time: 14 }),
              ({ context }) => {
                if (suppress)
                  w.fly('window', 'out', {
                    text: context.total + ' € · final',
                    color: COL.green,
                    dur: 0.6,
                  });
              },
            ],
          },
          LATE_SALE: {
            actions: [
              flow.assign({
                total: ({ context }) => context.total + 25,
                time: ({ context }) => Math.max(8, context.time),
              }),
              ({ context }) => {
                w.fly('in', 'window', {
                  text: '08 min · 25 €',
                  dur: 0.55,
                  onArrive: () => {
                    if (!suppress)
                      w.fly('window', 'out', {
                        text: context.total + ' €',
                        color: COL.green,
                        dur: 0.55,
                      });
                  },
                });
              },
            ],
          },
        },
      },
      closed: {
        on: {
          LATE_SALE: {
            actions: [
              flow.assign({ rejected: ({ context }) => context.rejected + 1 }),
              () =>
                w.fly('in', 'window', {
                  text: '08 min · trop tard',
                  color: COL.pink,
                  dur: 0.55,
                  onArrive: () => w.burst('window', 'fail'),
                }),
            ],
          },
        },
      },
    },
  });
  const actor = createActor(machine);
  actor.subscribe(({ context, value }) => {
    const closed = value === 'closed';
    w.set('time', {
      lines: [
        `Minute ${String(context.time).padStart(2, '0')}`,
        closed ? 'Fenêtre fermée' : 'Fenêtre ouverte',
      ],
    });
    w.set('window', { note: context.total + ' €' });
    w.set('result', {
      lines: suppress
        ? closed
          ? ['Tampon vidé', `Publié : ${context.total} €`]
          : [context.total + ' € retenus', 'Aucune émission']
        : [`Lille · ${context.total} €`],
    });
  });
  actor.start();
  w.onReset(() => actor.stop());
  w.controls([
    { label: 'Avancer à 12', fn: () => actor.send({ type: 'MINUTE_12' }) },
    { label: 'Avancer à 14', fn: () => actor.send({ type: 'MINUTE_14' }) },
    { label: 'Envoyer une vente à 08', fn: () => actor.send({ type: 'LATE_SALE' }) },
  ]);
  w.watch([
    ['time', 'Temps de flux (min)', () => actor.getSnapshot().context.time],
    ['total', 'Total de la fenêtre', () => actor.getSnapshot().context.total + ' €'],
    ['rejected', 'Ventes trop tardives', () => actor.getSnapshot().context.rejected],
  ]);
}

export default defineScene({
  legend: STREAM_LEGEND,
  steps: {
    horloges(w) {
      const clocks = [
        { label: 'Événement', minute: '04', window: 'early' },
        { label: 'Ingestion', minute: '12', window: 'late' },
        { label: 'Traitement', minute: '18', window: 'late' },
      ] as const;
      diagram(
        w,
        [
          topic('in', 'ventes', -1.5, 0, 'source'),
          op('extract', 'TimestampExtractor', -0.2, 0, 'clock', 'choisit l’heure'),
          window('early', '[10:00, 10:10[', 1.4, -0.85),
          window('late', '[10:10, 10:20[', 1.4, 0.85),
          panel('clocks', 'Trois horloges', -270, 110, [
            'Vente · 10 h 04',
            'Ajout dans Kafka · 10 h 12',
            'Traitement · 10 h 18',
          ]),
        ],
        [
          ['in', 'extract'],
          ['extract', 'early'],
          ['extract', 'late'],
        ],
      );
      const play = journeyPlayer(w);
      w.controls(
        clocks.map(({ label, minute, window }) => ({
          label,
          fn: () =>
            play(
              [
                ['in', 'extract', 'Vente'],
                ['extract', window, '10 h ' + minute, COL.green],
              ],
              () => {
                w.set('extract', { note: label + ' · 10 h ' + minute });
              },
            ),
        })),
      );
    },

    decoupages(w) {
      const draw = (mode: WindowMode): void => {
        const windows =
          mode === 'Session'
            ? SALES.map((minute) => ({ title: 'Session', lines: [minute + ' min', '1 vente'] }))
            : (mode === 'Tumbling' ? TUMBLING : HOPPING).map((start) => {
                const end = start + 10;
                const records = SALES.filter((sale) => sale >= start && sale < end);
                return {
                  title: `[${start}, ${end}[`,
                  lines: [
                    records.map((sale) => sale + ' min').join(' · '),
                    records.length + ' vente(s)',
                  ],
                };
              });
        diagram(
          w,
          [
            topic('in', 'ventes', -1.2, 0, 'source', 'à 2, 8 et 17 min'),
            window('windows', mode, 1.2, 0),
            ...windows.map((entry, index) =>
              panel(
                'window-' + index,
                entry.title,
                (index - windows.length / 2) * 158,
                95,
                entry.lines,
                144,
              ),
            ),
          ],
          [['in', 'windows']],
        );
      };
      let mode: WindowMode = 'Tumbling';
      draw(mode);
      const modes: readonly WindowMode[] = ['Tumbling', 'Hopping', 'Session'];
      w.controls(
        modes.map((choice) => ({
          label: choice,
          on: () => mode === choice,
          fn: () => {
            mode = choice;
            draw(mode);
            w.fly('in', 'windows', { text: '2 · 8 · 17 min', dur: 0.62, color: COL.purple });
          },
        })),
      );
    },

    grace(w) {
      windowing(w, false);
    },

    suppression(w) {
      windowing(w, true);
    },
  },
});
