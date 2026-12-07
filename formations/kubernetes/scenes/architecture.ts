/*
 * Scène « L'architecture d'un cluster » : machines sans orchestrateur, control plane,
 * nœuds et kubelet, parcours d'un pod, panne d'un nœud.
 * Une fonction par étape de cours/01-architecture.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene, type Legend } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { cluster, COMP, NODES, podColor, type Cluster, type NodeId } from './lib/cluster';
import { API_SERVER_LABEL } from './lib/control-plane';

const CONTROL_PLANE_LEGEND: Legend = [
  [COMP.api, API_SERVER_LABEL],
  [COMP.etcd, 'etcd'],
  [COMP.scheduler, 'scheduler'],
  [COMP.cm, 'controller-manager'],
];
const ARCHITECTURE_LEGEND: Legend = [...CONTROL_PLANE_LEGEND, [COMP.kubelet, 'kubelet']];

/** Deux pods par nœud : l'état de départ de plusieurs étapes. */
function seed(c: Cluster, count = 6): void {
  for (let i = 0; i < count; i++) {
    const n = NODES[i % NODES.length];
    if (n) c.place('web-' + (i + 1), podColor(i), n);
  }
}

const runningTone = (c: Cluster, want: number): readonly [number, '' | 'good' | 'bad'] => {
  const r = c.running();
  return [r, r >= want ? 'good' : 'bad'];
};

/** Le controller-manager et le scheduler observent l'api-server en continu (watch). */
function watchers(w: World): void {
  w.every(
    2600,
    () => {
      w.fly('api', 'sched', { kind: 'req', color: '#d9d2c3', dur: 0.7, lift: 24, pop: false });
      w.after(300, () => {
        w.fly('api', 'cm', { kind: 'req', color: '#d9d2c3', dur: 0.7, lift: 24, pop: false });
      });
    },
    900,
  );
}

export default defineScene({
  legend: ARCHITECTURE_LEGEND,
  steps: {
    'sans-orchestrateur'(w) {
      const c = cluster(w, { controlPlane: false, nodeLabel: (n) => 'machine ' + n.slice(1) });
      seed(c);
      c.draw(true);
      w.legend([[COL.orange, 'conteneur']]);
      w.watch([['run', 'Conteneurs en marche', () => runningTone(c, 6)]]);
      const crash = (): void => {
        if (c.down.has('n2')) return;
        c.killNode('n2');
        w.after(1600, () => {
          if (c.down.has('n2'))
            w.flash('pad-n2', 'personne ne relance ces conteneurs', COL.pink, {
              ms: 2600,
              dy: -30,
            });
        });
      };
      w.after(2200, crash);
      w.controls([
        { label: 'Arrêter la machine 2', fn: crash, danger: true },
        {
          label: 'Redémarrer la machine 2',
          fn: () => {
            if (!c.down.has('n2')) return;
            // sans orchestrateur, c'est un humain qui redémarre la machine et relance tout
            c.restartNode('n2', true);
            w.flash('pad-n2', 'relancés à la main', COL.green, { ms: 2200, dy: -30 });
          },
        },
      ]);
    },

    'control-plane'(w) {
      const c = cluster(w, { kubectl: true, nodeComponents: false });
      c.draw(true);
      w.legend(CONTROL_PLANE_LEGEND);
      watchers(w);
      w.every(
        3400,
        () => {
          w.fly('kubectl', 'api', {
            kind: 'req',
            color: COMP.kubectl,
            text: 'kubectl get pods',
            dur: 0.8,
            onArrive: () => {
              w.pulse('api');
              w.fly('api', 'etcd', {
                kind: 'req',
                color: COMP.etcd,
                dur: 0.6,
                onArrive: () => {
                  w.pulse('etcd');
                  w.fly('etcd', 'api', { kind: 'ack', color: COMP.etcd, dur: 0.6 });
                },
              });
            },
          });
        },
        600,
      );
    },

    workers(w) {
      const c = cluster(w, { kubectl: true });
      seed(c);
      c.draw(true);
      watchers(w);
      c.heartbeats();
      w.watch([
        ['nodes', 'Nœuds Ready', () => NODES.filter((n) => c.ready(n)).length],
        ['run', 'Pods Running', () => c.running()],
      ]);
    },

    apply(w) {
      const c = cluster(w, { kubectl: true, statusCard: true });
      c.draw(true);
      c.heartbeats(3000);
      let n = 0;
      const create = (): void => {
        const i = n++;
        const name = 'web-' + (i + 1);
        const color = podColor(i);
        w.fly('kubectl', 'api', {
          kind: 'req',
          color,
          text: 'apply ' + name,
          dur: 0.8,
          onArrive: () => {
            w.pulse('api');
            c.create(name, color);
          },
        });
      };
      w.after(700, create);
      w.watch([
        ['pending', 'Pending', () => c.pods.filter((p) => p.phase === 'Pending').length],
        ['run', 'Running', () => c.running()],
      ]);
      w.controls([{ label: 'Créer un pod', fn: create }]);
    },

    'panne-noeud'(w) {
      const c = cluster(w, { kubectl: true, statusCard: true });
      seed(c);
      c.draw(true);
      c.heartbeats();
      const victim: NodeId = 'n2';
      let replaced = 0;

      const crash = (): void => {
        if (c.down.has(victim)) return;
        const lost = c.pods.filter((p) => p.node === victim).map((p) => p.color);
        c.killNode(victim);
        // délai de grâce : quelques battements manqués avant de déclarer le nœud perdu
        w.after(4200, () => {
          if (!c.down.has(victim)) return;
          c.notReady.add(victim);
          c.draw();
          w.flash('cm', 'node-2 NotReady : 2 pods manquants', COL.pink, { ms: 2400 });
          lost.forEach((color, i) => {
            w.after(900 + i * 700, () => {
              w.fly('cm', 'api', {
                kind: 'req',
                color: COMP.cm,
                text: 'nouveau pod',
                dur: 0.7,
                lift: 24,
                onArrive: () => {
                  replaced++;
                  c.create('web-' + (6 + replaced), color);
                },
              });
            });
          });
        });
      };

      w.after(2600, crash);
      w.watch([
        ['want', 'Pods désirés', () => 6],
        ['run', 'Pods Running', () => runningTone(c, 6)],
        [
          'node',
          'node-2',
          () =>
            c.notReady.has(victim)
              ? ['NotReady', 'bad']
              : c.down.has(victim)
                ? ['muet', 'warn']
                : ['Ready', 'good'],
        ],
      ]);
      w.controls([
        { label: 'Arrêter node-2', fn: crash, danger: true },
        {
          label: 'Redémarrer node-2',
          fn: () => {
            // revenu avant d'être déclaré NotReady : ses pods n'ont pas été remplacés, ils repartent
            c.restartNode(victim, !c.notReady.has(victim));
          },
        },
      ]);
    },

    recap(w) {
      const c = cluster(w, { kubectl: true });
      seed(c);
      c.draw(true);
      watchers(w);
      c.heartbeats();
    },
  },
});
