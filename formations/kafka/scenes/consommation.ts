/* Scène « La consommation » : un topic de 4 partitions lu par un ou plusieurs groupes. */
import {
  defineScene,
  type Control,
  type Legend,
  type Tone,
  type WatchItem,
} from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { COL } from '@zenika-visual-training/engine/iso';
import { groupSim, KEYC, type GroupConfig, type GroupSim } from './lib/kit';

const LEG: Legend = [
  [KEYC.nora, 'clé nora (P0)'],
  [KEYC.alice, 'clé alice (P1)'],
  [KEYC.bob, 'clé bob (P2)'],
  [KEYC.hugo, 'clé hugo (P3)'],
];
const fac = (o: Partial<GroupConfig> = {}): GroupConfig => ({
  id: 'fac',
  name: 'facturation',
  consumers: 1,
  ...o,
});
const addRemove = (st: GroupSim): Control[] => [
  {
    label: '+ consumer',
    fn: () => {
      st.add();
    },
  },
  {
    label: '− consumer',
    fn: () => {
      st.remove();
    },
  },
];
const stats = (w: World, st: GroupSim, extra: readonly WatchItem[] = []): void => {
  const g = st.group();
  w.watch([
    ['prod', 'Produits', () => st.produced],
    ['cons', 'Consommés', () => g.consumed],
    [
      'lag',
      'Lag total',
      () => {
        const l = st.lag(g);
        return [l, l > 12 ? 'warn' : l < 5 ? 'good' : ''];
      },
    ],
    [
      'actifs',
      'Consumers actifs',
      () => `${st.members(g).filter((c) => c.parts.length).length} / ${g.cons.length}`,
    ],
    ...extra,
  ]);
};

export default defineScene({
  legend: LEG,
  steps: {
    poll(w) {
      const st = groupSim(w, {
        rate: 900,
        proc: 350,
        maxPoll: 2,
        showFetch: true,
        groups: [fac()],
      });
      w.legend([...LEG, ['#fff', 'requête fetch', 'signal']]);
      stats(w, st);
    },

    groupe(w) {
      const st = groupSim(w, { rate: 330, proc: 900, maxPoll: 2, max: 4, groups: [fac()] });
      stats(w, st);
      w.controls(addRemove(st));
    },

    groupes(w) {
      const st = groupSim(w, {
        rate: 450,
        proc: 900,
        maxPoll: 2,
        groups: [
          fac({ consumers: 2 }),
          { id: 'ana', name: 'analytics', cname: 'analytics', consumers: 1, proc: 250 },
        ],
      });
      const [f, a] = [st.group(0), st.group(1)];
      w.legend([
        [COL.greenD, '▲ groupe facturation'],
        ['#4f86d6', '▲ groupe analytics'],
      ]);
      w.watch([
        ['prod', 'Produits', () => st.produced],
        ['f', 'Lus par facturation', () => f.consumed],
        ['a', 'Lus par analytics', () => a.consumed],
        ['copies', 'Copies des données', () => ['0', 'good']],
      ]);
    },

    scalabilite(w) {
      const st = groupSim(w, {
        rate: 330,
        proc: 900,
        maxPoll: 2,
        max: 6,
        groups: [fac({ consumers: 5 })],
      });
      stats(w, st);
      w.controls(addRemove(st));
    },

    offsets(w) {
      const st = groupSim(w, {
        rate: 400,
        proc: 700,
        maxPoll: 2,
        commit: true,
        commitEvery: 2600,
        sessionTimeout: 2600,
        max: 4,
        groups: [fac({ consumers: 3 })],
      });
      const g = st.group();
      w.legend([
        [COL.greenD, '▲ position'],
        ['#fff', '△ dernier commit'],
        [COL.gold, 'commit'],
      ]);
      stats(w, st, [['re', 'Retraités', () => [g.reproc, g.reproc ? 'warn' : ''] as const]]);
      w.controls([
        {
          label: "Crash d'un consumer",
          danger: true,
          fn: () => {
            st.crash();
          },
        },
        {
          label: '+ consumer',
          fn: () => {
            st.add();
          },
        },
      ]);
    },

    reset(w) {
      const PREFILL = 8,
        PARTS = 4;
      const st = groupSim(w, {
        rate: 1000,
        proc: 250,
        maxPoll: 3,
        prefill: PREFILL,
        parts: PARTS,
        groups: [
          { id: 'ear', name: 'earliest', cname: 'earliest', consumers: 1, startAt: 0 },
          { id: 'lat', name: 'latest', cname: 'latest', consumers: 1, startAt: PREFILL },
        ],
      });
      const [e, l] = [st.group(0), st.group(1)];
      const skipped: readonly [string, Tone] = [`${PREFILL * PARTS} messages`, 'warn'];
      w.legend([
        [COL.greenD, '▲ E : auto.offset.reset = earliest'],
        ['#4f86d6', '▲ L : auto.offset.reset = latest'],
      ]);
      w.watch([
        ['e', 'Lus par earliest', () => e.consumed],
        ['l', 'Lus par latest', () => l.consumed],
        ['h', 'Historique ignoré par latest', () => skipped],
      ]);
    },
  },
});
