import { defineScene } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { cycle, groupSim, KEYC, partOf, type GroupSim, type Key } from './lib/kit';

const KEYS = ['nora', 'alice', 'bob', 'hugo'] as const;
const PARTITIONS = 4;
const NORMAL_PROCESSING = 240;

function scene(w: World, consumers: number, proc: number | (() => number), prefill = 0): GroupSim {
  return groupSim(w, {
    parts: PARTITIONS,
    keys: KEYS,
    max: PARTITIONS + 1,
    prefill,
    proc,
    maxPoll: 2,
    groups: [{ id: 'facturation', name: 'facturation', consumers, startAt: 0 }],
  });
}

function feed(w: World, sim: GroupSim, interval: number | (() => number), key: () => Key): void {
  w.every(interval, () => sim.produce(key()), 300);
}

function balancedKeys(): () => Key {
  let index = 0;
  return () => cycle(KEYS, index++);
}

function monitor(w: World, sim: GroupSim, signal: string, status: () => string): void {
  const group = sim.group();
  w.watch([
    ['produites', 'Nouvelles commandes', () => sim.produced],
    ['lues', 'Commandes lues', () => group.consumed],
    ['lag', 'Lag de lecture', () => sim.lag(group)],
    [
      'partitions',
      'Lag par partition',
      () =>
        Array.from({ length: PARTITIONS }, (_, p) => `P${p} ${sim.lagAt(group, p)}`).join(' · '),
    ],
    ['signal', signal, status],
  ]);
}

export default defineScene({
  legend: KEYS.map((key) => [KEYC[key], `${key} · P${partOf(key, PARTITIONS)}`]),
  steps: {
    alerte(w) {
      const sim = scene(w, 2, NORMAL_PROCESSING, 4);
      feed(w, sim, 110, balancedKeys());
      monitor(w, sim, 'Débit entrant', () => '≈ 9 commandes/s');
    },

    rafale(w) {
      const sim = scene(w, 2, NORMAL_PROCESSING);
      const baseline = 640;
      let burstEnd = 0;
      const isBurst = (): boolean => w.now() < burstEnd;
      feed(w, sim, () => (isBurst() ? 100 : baseline), balancedKeys());
      monitor(w, sim, 'Débit entrant', () => (isBurst() ? '10 commandes/s' : '≈ 1,6 commande/s'));
      w.controls([
        {
          label: 'Lancer une rafale',
          on: isBurst,
          fn: () => {
            if (isBurst()) return;
            burstEnd = w.now() + 5500;
          },
        },
      ]);
    },

    dependance(w) {
      let slow = true;
      const processingTime = (): number => (slow ? 2400 : NORMAL_PROCESSING);
      const sim = scene(w, 2, processingTime);
      feed(w, sim, 410, balancedKeys());
      monitor(w, sim, 'Traitement simulé / lot', () => (slow ? '2 400 ms' : '240 ms'));
      w.controls([
        {
          label: 'Dépendance lente',
          on: () => slow,
          fn: () => {
            slow = !slow;
          },
        },
      ]);
    },

    partition(w) {
      let concentrated = true;
      const sim = scene(w, PARTITIONS, NORMAL_PROCESSING);
      const nextBalanced = balancedKeys();
      feed(w, sim, 240, () => (concentrated ? 'alice' : nextBalanced()));
      monitor(w, sim, 'Consumers assignés', () => {
        const group = sim.group();
        return `${sim.members(group).filter((consumer) => consumer.parts.length > 0).length} / ${group.cons.length}`;
      });
      w.controls([
        {
          label: 'Ajouter un consumer',
          fn: () => sim.add(),
        },
        {
          label: 'Trafic concentré sur Alice',
          on: () => concentrated,
          fn: () => {
            concentrated = !concentrated;
          },
        },
      ]);
    },
  },
});
