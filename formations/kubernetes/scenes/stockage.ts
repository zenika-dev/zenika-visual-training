/*
 * Scène « Volumes et stockage » : éphémère, emptyDir, hostPath, PVC/PV, StorageClass.
 * Une fonction par étape de cours/11-stockage.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { board, card, comp, cyl, K, MUTED, pad, pod, script, wire, type Board } from './lib/board';

/** L'application écrit un fichier à intervalles réguliers vers `target`. */
function writer(w: World, from: string, target: () => string, onWrite: () => void, ms = 900): void {
  w.every(
    ms,
    () => {
      const to = target();
      if (!w.has(from) || !w.has(to)) return;
      w.fly(from, to, { kind: 'msg', color: K.req, dur: 0.5, pop: false, onArrive: onWrite });
    },
    500,
  );
}
const files = (n: number, lost = false): string =>
  lost ? 'fichiers : 0  (perdus)' : `fichiers : ${n}`;

export default defineScene({
  legend: [
    [K.pod, 'conteneur'],
    [K.store, 'volume'],
    [K.req, 'écriture'],
  ],
  steps: {
    ephemere(w) {
      const b = board(w);
      let n = 0;
      let down = false;
      let lost = false;
      const draw = (): void => {
        b.put(
          pad('node', -4, -3, 9, 6, 'node-1'),
          pod('app', -1, -1, K.pod, {
            label: 'app',
            w: 1.6,
            d: 1.6,
            h: 1.2,
            down,
            badge: down ? 'redémarre' : null,
            badgeFill: COL.pink,
          }),
          card(
            'fs',
            6,
            2,
            'couche du conteneur',
            [lost ? [[files(0, true), COL.red, true]] : files(n)],
            { w: 200 },
          ),
        ).draw();
      };
      draw();
      b.draw(true);
      w.every(
        500,
        () => {
          if (down) return;
          n++;
          lost = false;
          w.pulse('app');
          draw();
        },
        500,
      );
      w.every(
        6000,
        () => {
          down = true;
          w.burst('app', 'fail');
          draw();
          w.after(1200, () => {
            down = false;
            n = 0;
            lost = true;
            draw();
          });
        },
        4000,
      );
    },

    emptydir(w) {
      const b = board(w);
      let n = 0;
      let appDown = false;
      const draw = (): void => {
        b.put(
          pad('pod', -4, -3, 11, 6, 'pod web', { color: '#fff3e2' }),
          comp('app', -3, -2, K.pod, 'app', { down: appDown }),
          cyl('vol', 1.5, -0.5, { name: 'cache', fs: 9, label: 'emptyDir' }),
          comp('side', 3.6, -2, COL.purple, 'sidecar'),
          card('c', 8, 3, 'volume emptyDir', [files(n)], { w: 170 }),
        )
          .wire(wire('app', 'vol'), wire('vol', 'side'))
          .draw();
      };
      draw();
      b.draw(true);
      writer(
        w,
        'app',
        () => 'vol',
        () => {
          if (appDown) return;
          n++;
          draw();
          w.fly('vol', 'side', { kind: 'msg', color: K.store, dur: 0.5, pop: false });
        },
      );
      const crash = (): void => {
        appDown = true;
        w.burst('app', 'fail');
        draw();
        w.after(1400, () => {
          appDown = false;
          w.flash('vol', 'les fichiers sont toujours là', COL.green, { ms: 1600 });
          draw();
        });
      };
      const deletePod = (): void => {
        b.del('app', 'vol', 'side', 'pod').unwire('app>vol', 'vol>side').draw();
        w.after(1500, () => {
          n = 0;
          w.flash('c', 'pod recréé : emptyDir vide', COL.pink, { ms: 1600 });
          draw();
        });
      };
      w.after(3500, crash);
      w.controls([
        { label: 'Redémarrer le conteneur', fn: crash },
        { label: 'Supprimer le pod', danger: true, fn: deletePod },
      ]);
    },

    hostpath(w) {
      const b = board(w);
      const disk = [0, 0];
      let on = 0;
      const draw = (): void => {
        ['n1', 'n2'].forEach((n, i) => {
          b.put(
            pad(n, -6 + i * 9, -3, 7, 6, `node-${i + 1}`),
            cyl('disk-' + n, -5 + i * 9, 0.4, {
              name: '/data',
              fs: 8.5,
              color: '#d9d2c3',
              label: `${disk[i] ?? 0} fichiers`,
            }),
          );
        });
        const x = on === 0 ? -3 : 6;
        b.put(pod('app', x, -2.2, K.pod, { label: 'app', w: 1.4, d: 1.4, h: 1 }));
        b.draw();
      };
      draw();
      b.draw(true);
      writer(
        w,
        'app',
        () => (on === 0 ? 'disk-n1' : 'disk-n2'),
        () => {
          disk[on] = (disk[on] ?? 0) + 1;
          draw();
        },
      );
      const move = (): void => {
        w.burst('app', 'fail');
        on = on === 0 ? 1 : 0;
        draw();
        w.flash('app', `replacé sur node-${on + 1} : ${disk[on] ?? 0} fichier(s) ici`, COL.pink, {
          ms: 2200,
        });
      };
      w.after(5000, move);
      w.controls([{ label: 'Replacer le pod', fn: move }]);
    },

    pvc(w) {
      const b = board(w);
      let n = 0;
      let on = 0;
      let attaching = false;
      const draw = (): void => {
        ['n1', 'n2'].forEach((x, i) => b.put(pad(x, -6 + i * 9, -3, 7, 6, `node-${i + 1}`)));
        const x = on === 0 ? -3 : 6;
        b.put(
          pod('app', x, -2.2, K.pod, { label: 'app', w: 1.4, d: 1.4, h: 1 }),
          comp('pvc', x - 2.2, 4.5, COL.yellow, 'PVC', {
            label: 'data-db · Bound',
            w: 1.8,
            d: 1.4,
          }),
          cyl('pv', 1.5, 9, {
            name: 'PV',
            fs: 10,
            r: 1.2,
            h: 1.4,
            label: `disque réseau · ${n} fichiers`,
            color: K.store,
          }),
        )
          .unwire('app>pvc', 'pvc>pv')
          .wire(wire('app', 'pvc'), wire('pvc', 'pv', { cut: attaching }))
          .draw();
      };
      draw();
      b.draw(true);
      writer(
        w,
        'app',
        () => 'pv',
        () => {
          if (attaching) return;
          n++;
          draw();
        },
      );
      const move = (): void => {
        attaching = true;
        w.burst('app', 'fail');
        on = on === 0 ? 1 : 0;
        draw();
        w.flash('pv', 'détache… rattache au nouveau nœud', COL.yellow, { ms: 1600 });
        w.after(1800, () => {
          attaching = false;
          w.flash('app', `données retrouvées : ${n} fichiers`, COL.green, { ms: 1800 });
          draw();
        });
      };
      w.after(5000, move);
      w.controls([{ label: 'Replacer le pod', fn: move }]);
    },

    storageclass(w) {
      const b: Board = board(w);
      let status = 'Pending';
      const draw = (): void => {
        b.put(
          comp('sc', -10, -8, COL.purple, 'StorageClass', {
            fs: 8.5,
            label: 'ssd · reclaimPolicy Delete',
          }),
          comp('csi', -3, -8, COL.orange, 'CSI', { label: 'provisionneur' }),
          comp('pvc', -10, -1, COL.yellow, 'PVC', {
            label: `data-db · ${status}`,
            badge: '10Gi RWO',
            badgeFill: '#fff',
          }),
          card(
            'modes',
            6,
            2,
            'accessModes',
            [
              'ReadWriteOnce     un nœud',
              'ReadOnlyMany      plusieurs, lecture',
              'ReadWriteMany     plusieurs (NFS…)',
              [['ReadWriteOncePod  un seul pod', MUTED]],
            ],
            { w: 250 },
          ),
        )
          .wire(wire('pvc', 'sc'), wire('sc', 'csi'))
          .draw();
      };
      draw();
      b.draw(true);
      const provision = (): void => {
        status = 'Pending';
        b.del('pv', 'disk').unwire('pvc>pv');
        draw();
        script(w, [
          [
            600,
            () =>
              w.fly('pvc', 'sc', {
                kind: 'req',
                color: COL.yellow,
                text: 'storageClassName: ssd',
                dur: 0.7,
              }),
          ],
          [
            900,
            () =>
              w.fly('sc', 'csi', { kind: 'req', color: COL.purple, text: 'crée 10Gi', dur: 0.7 }),
          ],
          [
            900,
            () => {
              b.put(
                cyl('disk', 3, -7, {
                  name: 'disque',
                  fs: 8.5,
                  color: '#d9d2c3',
                  label: 'pd-ssd-7f3a',
                }),
              );
              draw();
              w.fly('csi', 'disk', { kind: 'msg', color: COL.orange, dur: 0.6 });
            },
          ],
          [
            900,
            () => {
              b.put(
                cyl('pv', -3, -1, { name: 'PV', fs: 10, color: K.store, label: 'pvc-7f3a…' }),
              ).wire(wire('pvc', 'pv', { label: 'Bound' }));
              status = 'Bound';
              draw();
              w.burst('pv', 'ok', COL.green);
            },
          ],
        ]);
      };
      provision();
      w.controls([{ label: 'Nouveau PVC', fn: provision }]);
      w.watch([
        ['st', 'PVC', () => (status === 'Bound' ? ['Bound', 'good'] : ['Pending', 'warn'])],
      ]);
    },
  },
});
