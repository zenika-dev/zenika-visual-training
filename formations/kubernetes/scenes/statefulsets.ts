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

function sts(w: World, o: { pvc?: boolean } = {}): Sts {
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
      // Comparaison : un Service classique répartit au hasard, le headless vise un pod précis.
      const s = sts(w, { pvc: false });
      let headless = false;
      const ips = ['10.244.1.4', '10.244.2.9', '10.244.3.2'];
      let toPrimary = 0;
      let refused = 0;
      const draw = (): void => {
        s.b.put(
          comp('app', -17, -2, K.client, 'application', { label: 'écrit dans la base' }),
          comp('dns', -17, -9, COL.green, 'CoreDNS', { fs: 9 }),
        );
        if (headless) {
          s.b.del('svc').unwire('app>svc');
          s.b.put(
            card(
              'rec',
              -10,
              -15,
              'Service db · clusterIP: None',
              [
                [["pas d'IP virtuelle : un nom par pod", MUTED]],
                ...ips.map((ip, i) => `db-${i}.db → ${ip}`),
              ],
              { w: 240 },
            ),
          );
        } else {
          s.b.del('rec');
          s.b.put(
            comp('svc', -12, -7, K.svc, 'Service db', { fs: 8.5, label: 'ClusterIP 10.96.0.20' }),
          );
          s.b.wire(wire('app', 'svc'));
        }
        s.draw();
      };
      const hit = (target: string): void => {
        if (target === 'db-0') {
          toPrimary++;
          w.burst(target, 'ok', COL.green);
        } else {
          refused++;
          w.burst(target, 'fail');
          w.flash(target, 'réplique : écriture refusée', COL.pink, { ms: 1000 });
        }
      };
      let n = 0;
      const send = (): void => {
        if (!(s.ready[0] ?? false) && headless) return;
        if (headless) {
          // on demande le primaire par son nom : toujours db-0
          const connect = (): void => {
            w.fly('app', 'db-0', {
              kind: 'req',
              color: K.req,
              text: 'INSERT',
              dur: 0.8,
              onArrive: () => hit('db-0'),
            });
          };
          const answer = (): void => {
            w.fly('dns', 'app', {
              kind: 'ack',
              color: COL.green,
              text: ips[0] ?? '',
              dur: 0.5,
              onArrive: connect,
            });
          };
          w.fly('app', 'dns', {
            kind: 'req',
            color: COL.green,
            text: 'db-0.db ?',
            dur: 0.5,
            onArrive: answer,
          });
        } else {
          // ClusterIP : kube-proxy choisit n'importe quel pod derrière le Service
          const target = 'db-' + (n++ % 3);
          const forward = (): void => {
            w.fly('svc', target, {
              kind: 'req',
              color: K.req,
              dur: 0.7,
              onArrive: () => hit(target),
            });
          };
          w.fly('app', 'svc', {
            kind: 'req',
            color: K.req,
            text: 'INSERT',
            dur: 0.5,
            onArrive: forward,
          });
        }
      };
      const mode = (h: boolean) => (): void => {
        headless = h;
        toPrimary = 0;
        refused = 0;
        draw();
      };
      const restart = (): void => {
        if (!(s.ready[0] ?? false)) return;
        w.burst('db-0', 'fail');
        s.ready[0] = false;
        draw();
        w.after(1800, () => {
          // nouveau pod, nouvelle IP… mais toujours le même nom db-0
          ips[0] = `10.244.1.${10 + Math.floor(Math.random() * 200)}`;
          s.ready[0] = true;
          draw();
          w.flash('db-0', `db-0 revient : ${ips[0]}`, '#fff', { ms: 1400 });
        });
      };
      draw();
      s.b.draw(true);
      w.every(1800, send, 600);
      w.controls([
        { label: 'Service classique', on: () => !headless, fn: mode(false) },
        { label: 'Service headless', on: () => headless, fn: mode(true) },
        { label: 'Redémarrer db-0', fn: restart },
      ]);
      w.watch([
        ['ok', 'Écritures sur le primaire', () => [toPrimary, toPrimary ? 'good' : '']],
        ['ko', 'Refusées par une réplique', () => [refused, refused ? 'bad' : '']],
      ]);
      w.after(7000, mode(true));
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
