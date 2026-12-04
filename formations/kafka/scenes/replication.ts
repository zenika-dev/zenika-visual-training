/*
 * Scène « La réplication » : une partition P0 répliquée sur 3 brokers.
 * Chaque étape du fichier src/cours/05-replication.md a ici une fonction du même id.
 */
import { defineScene, type WatchItem } from '@en-mouvement/engine/types';
import type { World } from '@en-mouvement/engine/world';
import { COL } from '@en-mouvement/engine/iso';
import {
  BROKERS,
  L,
  num,
  partition,
  prefill,
  type BrokerId,
  type PartitionSim,
} from './lib/partition';

const ALL_LOGS = BROKERS.map(L);
/** Leader vivant et partition en ligne. */
const leaderUp = (st: PartitionSim): BrokerId | null =>
  st.leader && st.live(st.leader) && !st.offline ? st.leader : null;
const isrWatch = (st: PartitionSim): WatchItem => [
  'isr',
  'ISR',
  () => [`${st.isr.size} / 3`, st.isr.size === 3 ? 'good' : 'warn'] as const,
];
/** Démarre avec n messages déjà répliqués partout. */
const settled = (w: World, st: PartitionSim, n: number): void => {
  st.draw(true);
  prefill(w, ALL_LOGS, n);
  st.lastHw = n;
  st.pos = n;
  st.updateHw();
};

export default defineScene({
  legend: [
    [COL.orange, 'message'],
    ['#fff', 'requête fetch'],
    [COL.green, 'acquittement'],
    [COL.red, 'HW = high watermark'],
  ],
  steps: {
    seule(w) {
      const st = partition(w, { brokers: ['b1'] });
      st.draw(true);
      prefill(w, [L('b1')], 3);
      st.pos = 3;
      w.set('cons', { label: 'consumer · lus : 3' });
      w.watch([
        ['copies', 'Copies de P0', () => '1'],
        [
          'ecr',
          'Écritures',
          () => (st.live('b1') ? (['ok', 'good'] as const) : (['en échec', 'bad'] as const)),
        ],
        ['risque', 'Messages en danger', () => [w.end(L('b1')), 'warn'] as const],
      ]);
      w.controls([
        {
          label: 'Panne du broker',
          danger: true,
          fn: () => {
            st.kill('b1');
          },
        },
        {
          label: 'Redémarrer',
          fn: () => {
            st.restart('b1');
          },
        },
      ]);
    },

    copies(w) {
      const st = partition(w, {});
      st.draw(true);
      prefill(w, [L('b1')], 3);
      prefill(w, [L('b2'), L('b3')], 0);
      w.watch([
        ['copies', 'Copies de P0', () => '3'],
        ['ecr', 'Messages écrits', () => w.end(L('b1'))],
        [
          'retard',
          'Retard des followers',
          () => {
            const ld = st.leader,
              end = ld ? w.end(L(ld)) : 0;
            const r = Math.max(...(['b2', 'b3'] as const).map((b) => end - w.end(L(b))));
            return [r + ' msg', r > 2 ? 'warn' : 'good'] as const;
          },
        ],
      ]);
    },

    isr(w) {
      const st = partition(w, { hw: true, acks: 'all' });
      settled(w, st, 4);
      w.watch([
        isrWatch(st),
        ['hw', 'High watermark', () => st.lastHw],
        ['lus', 'Lus par le consumer', () => st.pos],
      ]);
    },

    lent(w) {
      const st = partition(w, { hw: true, acks: '1', rate: 800 });
      settled(w, st, 4);
      w.after(1800, () => {
        st.slow.add('b3');
        st.draw();
        w.flash('b3', 'surchargé : recopie lentement', COL.yellow, { ms: 2400 });
      });
      w.watch([
        isrWatch(st),
        [
          'retard',
          'Retard du broker 3',
          () => {
            const r = w.end(L('b1')) - w.end(L('b3'));
            return [r + ' msg', r > 1 ? 'warn' : 'good'] as const;
          },
        ],
        ['hw', 'High watermark', () => st.lastHw],
      ]);
      w.controls([
        {
          label: 'Ralentir le broker 3',
          on: () => st.slow.has('b3'),
          fn: () => {
            st.slow.add('b3');
            st.draw();
          },
        },
        {
          label: 'Rétablir le broker 3',
          fn: () => {
            st.slow.delete('b3');
            st.draw();
            w.flash('b3', 'de nouveau rapide', COL.green);
          },
        },
      ]);
    },

    bascule(w) {
      const st = partition(w, { hw: true, acks: 'all', controller: true });
      settled(w, st, 5);
      w.watch([
        [
          'leader',
          'Leader de P0',
          () => {
            const ld = leaderUp(st);
            return ld ? 'broker ' + num(ld) : (['aucun', 'bad'] as const);
          },
        ],
        [
          'ecr',
          'Écritures',
          () => (leaderUp(st) ? (['ok', 'good'] as const) : (['en échec', 'bad'] as const)),
        ],
        [
          'perdus',
          'Messages validés perdus',
          () => [st.lostAcked, st.lostAcked ? 'bad' : 'good'] as const,
        ],
      ]);
      w.controls([
        {
          label: 'Panne du leader',
          danger: true,
          fn: () => {
            const b = st.leader;
            if (!b || !st.live(b)) return;
            st.kill(b);
            st.detect(b, () => {
              const c = st.brokers.find((x) => st.live(x) && st.isr.has(x));
              if (c) st.elect(c);
            });
          },
        },
        {
          label: 'Redémarrer le broker en panne',
          fn: () => {
            const [b] = st.down;
            if (b) st.restart(b);
          },
        },
      ]);
    },

    unclean(w) {
      const st = partition(w, {
        hw: true,
        acks: 'all',
        controller: true,
        isr: ['b1', 'b2'],
        frozen: ['b3'],
      });
      st.draw(true);
      prefill(w, [L('b1'), L('b2')], 8);
      prefill(w, [L('b3')], 4);
      st.lastHw = 8;
      st.pos = 6;
      st.updateHw();
      w.after(900, () => {
        w.flash('b3', 'en retard, hors ISR', COL.grey, { ms: 2400 });
      });
      let lost = 0;
      w.watch([
        [
          'leader',
          'Leader de P0',
          () => {
            const ld = leaderUp(st);
            return ld ? 'broker ' + num(ld) : (['aucun', 'bad'] as const);
          },
        ],
        [
          'dispo',
          'Partition',
          () =>
            leaderUp(st) ? (['disponible', 'good'] as const) : (['indisponible', 'bad'] as const),
        ],
        ['perdus', 'Messages perdus', () => [lost, lost ? 'bad' : 'good'] as const],
      ]);
      const ISR2 = ['b1', 'b2'] as const;
      w.controls([
        {
          label: 'unclean = false',
          on: () => !st.unclean,
          fn: () => {
            st.unclean = false;
          },
        },
        {
          label: 'unclean = true',
          on: () => st.unclean,
          fn: () => {
            st.unclean = true;
          },
        },
        {
          label: 'Panne des ISR',
          danger: true,
          fn: () => {
            if (!st.live('b1')) return;
            st.kill('b1');
            w.after(250, () => {
              st.kill('b2');
            });
            st.detect('b1', () => {
              st.isr.delete('b2');
              st.draw();
              if (!st.unclean) {
                st.offline = true;
                st.draw();
                w.flash('ctrl', 'aucun ISR vivant : on attend', COL.pink, { ms: 2600 });
                return;
              }
              const end3 = w.end(L('b3'));
              lost = st.lastHw - end3;
              for (const b of ISR2)
                w.updateRecs(L(b), (r) => (r.off >= end3 ? { ...r, lost: true } : r));
              w.flash('ctrl', 'élection unclean du broker 3', COL.yellow, { ms: 2200 });
              st.isr = new Set(['b3']);
              st.elect('b3', () => {
                st.lastHw = end3;
                st.pos = Math.min(st.pos, end3);
                st.updateHw();
                w.flash('b1', `${lost} messages validés perdus`, COL.pink, { ms: 3000 });
              });
            });
          },
        },
        {
          label: 'Redémarrer les brokers',
          fn: () => {
            const waiting = st.offline;
            for (const b of ISR2)
              if (!st.live(b)) {
                st.down.delete(b);
                if (st.leader === 'b3') {
                  w.truncate(L(b), w.end(L('b3')));
                  st.caught[b] = w.now();
                  w.flash(b, 'tronqué : messages effacés', COL.pink);
                }
              }
            if (waiting) {
              st.isr = new Set(ISR2);
              st.offline = false;
              st.leader = 'b1';
              w.flash('b1', '✓ de retour, rien de perdu', COL.green);
            }
            st.draw();
            st.updateHw();
          },
        },
      ]);
    },

    recap(w) {
      const st = partition(w, { hw: true, acks: 'all', controller: true });
      settled(w, st, 5);
      w.watch([
        ['isr', 'ISR', () => [`${st.isr.size} / 3`, 'good'] as const],
        ['hw', 'High watermark', () => st.lastHw],
        ['lus', 'Lus par le consumer', () => st.pos],
      ]);
    },
  },
});
