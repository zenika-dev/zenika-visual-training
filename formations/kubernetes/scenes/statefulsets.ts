/*
 * Scène « StatefulSets » : identité ordonnée, Service headless, un volume par réplique, mise à jour ordonnée.
 * Une fonction par étape de cours/12-statefulsets.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { board, card, comp, cyl, K, MUTED, pad, pod, wire, type Board } from './lib/board';

const N = 3;
const NODES = [
  { id: 'n1', x: -9 },
  { id: 'n2', x: -1 },
  { id: 'n3', x: 7 },
];

interface Sts {
  b: Board;
  /** Nœud de chaque réplique (index dans NODES), -1 si absente. */
  at: number[];
  ready: boolean[];
  version: string[];
  draw(): void;
}

function sts(w: World, o: { pvc?: boolean; svc?: boolean } = {}): Sts {
  const b = board(w);
  const s: Sts = {
    b,
    at: [0, 1, 2],
    ready: [true, true, true],
    version: ['v1', 'v1', 'v1'],
    draw() {
      for (const n of NODES) b.put(pad(n.id, n.x, -3, 6.5, 5, 'node-' + n.id.slice(1)));
      for (let i = 0; i < N; i++) {
        const node = NODES[s.at[i] ?? -1];
        const id = 'db-' + i;
        if (!node) {
          b.del(id).unwire(`${id}>data-${i}`);
          continue;
        }
        b.put(
          pod(
            id,
            node.x + 1 + (s.at.slice(0, i).filter((x) => x === s.at[i]).length ? 2.4 : 0),
            -2,
            s.version[i] === 'v2' ? K.v2 : K.v1,
            {
              label: id,
              w: 1.3,
              d: 1.3,
              h: 1,
              dim: !(s.ready[i] ?? false),
              badge: i === 0 ? 'primaire' : null,
              badgeFill: COL.yellow,
            },
          ),
        );
        if (o.pvc ?? true) b.wire(wire(id, `data-${i}`, { cut: !(s.ready[i] ?? false) }));
      }
      if (o.pvc ?? true)
        for (let i = 0; i < N; i++)
          b.put(
            cyl(`data-${i}`, -7 + i * 7, 7, { name: `data-db-${i}`, fs: 8, r: 1, label: 'PVC' }),
          );
      if (o.svc)
        b.put(
          comp('dns', -16, -9, COL.green, 'CoreDNS', { fs: 9 }),
          card(
            'svc',
            -10,
            -15,
            'Service db · clusterIP: None',
            [
              [["pas d'IP : un nom DNS par pod", MUTED]],
              'db-0.db → 10.244.1.4',
              'db-1.db → 10.244.2.9',
              'db-2.db → 10.244.3.2',
            ],
            { w: 230 },
          ),
        );
      b.draw();
    },
  };
  return s;
}

export default defineScene({
  legend: [
    [K.v1, 'réplique'],
    [K.store, 'PVC'],
  ],
  steps: {
    identite(w) {
      const s = sts(w);
      s.at = [-1, -1, -1];
      s.draw();
      s.at = [0, 1, 2];
      s.draw();
      s.b.draw(true);
      const create = (): void => {
        s.at = [-1, -1, -1];
        s.ready = [false, false, false];
        s.draw();
        for (let i = 0; i < N; i++) {
          w.after(600 + i * 1600, () => {
            s.at[i] = i;
            s.draw();
            w.flash('db-' + i, `db-${i} démarre`, '#fff', { ms: 900 });
            w.after(1000, () => {
              s.ready[i] = true;
              w.burst('db-' + i, 'ok', COL.green);
              s.draw();
            });
          });
        }
      };
      create();
      w.controls([{ label: 'Recréer le StatefulSet', fn: create }]);
    },

    headless(w) {
      const s = sts(w, { pvc: false, svc: true });
      s.b.put(comp('app', -16, -2, K.client, 'application', { label: 'veut db-0, db-1…' }));
      s.draw();
      s.b.draw(true);
      let i = 0;
      w.every(
        2200,
        () => {
          const n = i++ % 3;
          const target = 'db-' + n;
          const ip = ['10.244.1.4', '10.244.2.9', '10.244.3.2'][n] ?? '';
          w.fly('app', 'dns', {
            kind: 'req',
            color: COL.green,
            text: `${target}.db ?`,
            dur: 0.6,
            onArrive: () => {
              w.fly('dns', 'app', {
                kind: 'ack',
                color: COL.green,
                text: ip,
                dur: 0.6,
                onArrive: () => {
                  // connexion directe au pod : pas d'IP de Service au milieu
                  w.fly('app', target, { kind: 'req', color: K.req, dur: 0.8 });
                },
              });
            },
          });
        },
        500,
      );
    },

    stockage(w) {
      const s = sts(w);
      s.draw();
      s.b.draw(true);
      const kill = (): void => {
        w.burst('db-1', 'fail');
        s.at[1] = -1;
        s.draw();
        w.after(1300, () => {
          s.at[1] = 2; // recréé sur un autre nœud
          s.ready[1] = false;
          s.draw();
          w.flash('db-1', 'même nom, même PVC data-db-1', COL.green, { ms: 2000 });
          w.after(1400, () => {
            s.ready[1] = true;
            s.draw();
            w.fly('db-1', 'data-1', {
              kind: 'msg',
              color: K.store,
              text: 'données intactes',
              dur: 0.7,
            });
          });
        });
      };
      w.after(2000, kill);
      w.controls([
        {
          label: 'Supprimer db-1',
          danger: true,
          fn: () => {
            s.at = [0, 1, 2];
            kill();
          },
        },
      ]);
      w.every(
        1300,
        () => {
          for (let i = 0; i < N; i++)
            if (s.ready[i] && s.at[i] !== -1)
              w.fly('db-' + i, 'data-' + i, { kind: 'msg', color: K.req, dur: 0.5, pop: false });
        },
        700,
      );
    },

    'mise-a-jour'(w) {
      const s = sts(w);
      s.draw();
      s.b.draw(true);
      const update = (): void => {
        const target = s.version[0] === 'v2' ? 'v1' : 'v2';
        [2, 1, 0].forEach((i, k) => {
          w.after(800 + k * 2200, () => {
            s.ready[i] = false;
            s.version[i] = target;
            w.burst('db-' + i, 'fail');
            s.draw();
            w.after(1300, () => {
              s.ready[i] = true;
              s.draw();
            });
          });
        });
      };
      update();
      w.controls([{ label: 'Nouvelle image', fn: update }]);
      w.legend([
        [K.v1, 'v1'],
        [K.v2, 'v2'],
      ]);
    },
  },
});
