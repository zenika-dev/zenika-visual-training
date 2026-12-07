/*
 * Scène « Configuration et secrets » : ConfigMap en variables, en fichiers, redémarrage, Secrets, secrets externes.
 * Une fonction par étape de cours/10-config-secrets.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene, type RichLine } from '@zenika-visual-training/engine/types';
import { board, card, comp, cyl, K, MUTED, pod, script, wire } from './lib/board';
import { API_SERVER_LABEL, apiServer, controlPlane, etcd, kubectl } from './lib/control-plane';

const kv = (k: string, v: string, hl = false): RichLine => [
  [k + '=', MUTED],
  [v, hl ? COL.red : '#1d1b18', true],
];

export default defineScene({
  legend: [
    [K.cfg, 'ConfigMap'],
    [K.secret, 'Secret'],
    [K.pod, 'pod'],
  ],
  steps: {
    env(w) {
      const b = board(w);
      const values = ['info', 'true'];
      b.put(
        comp('cm', -10, -2, K.cfg, 'ConfigMap', { label: 'web-config' }),
        card(
          'cmc',
          -10,
          -8,
          'web-config',
          [kv('LOG_LEVEL', values[0] ?? ''), kv('FEATURE_X', values[1] ?? '')],
          { w: 180 },
        ),
      );
      const start = (i: number): void => {
        const id = 'web-' + i;
        b.put(pod(id, 0 + i * 2.2, -1 + i * 0.6, K.pod, { label: id, dim: true }))
          .wire(wire('cm', id))
          .draw();
        w.fly('cm', id, {
          kind: 'msg',
          color: K.cfg,
          text: 'envFrom',
          dur: 0.8,
          onArrive: () => {
            b.patch(id, { dim: false, badge: 'LOG_LEVEL=info', badgeFill: '#fff' }).draw();
          },
        });
      };
      for (let i = 0; i < 3; i++)
        b.put(pod('web-' + i, i * 2.2, -1 + i * 0.6, K.pod, { label: 'web-' + i, dim: true }));
      b.draw(true);
      script(w, [
        [600, () => start(0)],
        [900, () => start(1)],
        [900, () => start(2)],
      ]);
    },

    fichiers(w) {
      const b = board(w);
      let level = 'info';
      let file = 'info';
      const env = 'info';
      const draw = (): void => {
        b.put(
          comp('cm', -10, -2, K.cfg, 'ConfigMap', { label: 'web-config' }),
          card('cmc', -10, -8, 'ConfigMap', [kv('log_level', level, level !== 'info')], { w: 170 }),
          comp('kubelet', -2, -7, COL.orange, 'kubelet'),
          pod('web', 2, -1, K.pod, { label: 'web', scale: 1.2 }),
          card(
            'inpod',
            7,
            2,
            'dans le conteneur',
            [
              [
                ['/etc/app/log_level : ', MUTED],
                [file, file !== 'info' ? COL.greenD : '#1d1b18', true],
                file !== 'info' ? ['  ← mis à jour', COL.greenD] : '',
              ],
              [
                ['$LOG_LEVEL : ', MUTED],
                [env, '#1d1b18', true],
                level !== env ? ['  ← inchangé', COL.red] : '',
              ],
            ],
            { w: 300 },
          ),
        )
          .wire(wire('cm', 'kubelet'), wire('kubelet', 'web'))
          .draw();
      };
      draw();
      b.draw(true);
      const edit = (): void => {
        level = level === 'debug' ? 'info' : 'debug';
        w.flash('cm', 'kubectl edit configmap', '#fff', { ms: 1200 });
        draw();
        w.after(2600, () => {
          w.fly('kubelet', 'cm', { kind: 'req', color: K.probe, dur: 0.6, pop: false });
          w.after(700, () => {
            w.fly('cm', 'kubelet', {
              kind: 'msg',
              color: K.cfg,
              dur: 0.6,
              onArrive: () => {
                w.fly('kubelet', 'web', {
                  kind: 'msg',
                  color: K.cfg,
                  text: 'fichier réécrit',
                  dur: 0.6,
                  onArrive: () => {
                    file = level;
                    draw();
                  },
                });
              },
            });
          });
        });
      };
      w.after(1500, edit);
      w.controls([{ label: 'Modifier la ConfigMap', fn: edit }]);
    },

    'rollout-config'(w) {
      const b = board(w);
      let version = 1;
      const pods = [1, 1, 1];
      const draw = (): void => {
        b.put(
          comp('cm', -10, -2, K.cfg, 'ConfigMap', {
            label: `LOG_LEVEL=${version === 1 ? 'info' : 'debug'}`,
          }),
          comp('dep', -4, -8, COL.orange, 'Deployment', { fs: 9 }),
        );
        pods.forEach((v, i) =>
          b.put(
            pod('web-' + i, 1 + i * 2.2, -1 + i * 0.6, v === version ? K.v2 : K.v1, {
              label: v === 1 ? 'info' : 'debug',
              badge: v === version ? null : 'ancienne config',
              badgeFill: COL.yellow,
            }),
          ),
        );
        b.wire(wire('dep', 'web-1')).draw();
      };
      draw();
      b.draw(true);
      const change = (): void => {
        version = 2;
        w.flash('cm', 'ConfigMap modifiée', '#fff', { ms: 1200 });
        draw();
      };
      const restart = (): void => {
        w.flash('dep', 'kubectl rollout restart', COL.yellow, { ms: 1400 });
        pods.forEach((_, i) => {
          w.after(800 + i * 1100, () => {
            w.burst('web-' + i, 'ok', COL.green);
            pods[i] = version;
            draw();
          });
        });
      };
      w.after(1200, change);
      w.after(4000, restart);
      w.controls([
        {
          label: 'Modifier la ConfigMap',
          fn: () => {
            version = version === 1 ? 2 : 1;
            draw();
          },
        },
        { label: 'rollout restart', fn: restart },
      ]);
      w.legend([
        [K.v1, "pod avec l'ancienne config"],
        [K.v2, 'pod à jour'],
      ]);
    },

    secrets(w) {
      const b = board(w);
      let encrypted = false;
      const draw = (): void => {
        b.put(
          kubectl(-14, -2, 'RBAC : refusé'),
          comp('sec', -4, 0, K.secret, 'Secret', { label: 'db-credentials' }),
          card(
            'yaml',
            -14,
            1.5,
            'kubectl get secret -o yaml',
            [
              [
                ['password: ', MUTED],
                ['UzNjcjN0IQ==', '#1d1b18', true],
              ],
              [
                ['| base64 -d → ', MUTED],
                ['S3cr3t!', COL.red, true],
              ],
            ],
            { w: 240 },
          ),
          controlPlane(-8.5, -10, 11.5, 5),
          apiServer(-7, -9),
          etcd(-0.8, -8, {
            note: encrypted ? 'chiffré (KMS)' : 'en clair',
            noteFill: encrypted ? COL.green : COL.pink,
          }),
          pod('web', 3, -1, K.pod, {
            label: 'web',
            badge: 'tmpfs /run/secrets',
            badgeFill: '#fff',
          }),
        )
          .wire(wire('kubectl', 'api'), wire('api', 'etcd'), wire('api', 'sec'), wire('sec', 'web'))
          .draw();
      };
      draw();
      b.draw(true);
      w.legend([
        [K.api, API_SERVER_LABEL],
        [K.store, 'etcd'],
        [K.secret, 'Secret'],
        [K.pod, 'pod'],
      ]);
      w.every(
        3000,
        () => {
          w.fly('sec', 'web', { kind: 'msg', color: K.secret, text: 'monté en fichier', dur: 0.8 });
          w.after(1200, () => {
            w.fly('kubectl', 'api', {
              kind: 'req',
              color: COL.red,
              text: 'kubectl get secret',
              dur: 0.8,
              failAt: 0.85,
            });
          });
        },
        600,
      );
      w.controls([
        {
          label: 'Chiffrement au repos',
          on: () => encrypted,
          fn: () => {
            encrypted = !encrypted;
            draw();
          },
        },
      ]);
    },

    'secrets-externes'(w) {
      const b = board(w);
      let pass = 'v1';
      let synced = 'v1';
      const draw = (): void => {
        b.put(
          cyl('vault', -14, -4, {
            name: 'coffre',
            fs: 9,
            color: COL.yellow,
            label: 'Vault / cloud',
          }),
          comp('eso', -7, -4, COL.purple, 'ESO', { label: 'External Secrets Operator' }),
          comp('sec', 0, -4, K.secret, 'Secret', {
            label: 'db-credentials',
            badge: 'password ' + synced,
            badgeFill: '#fff',
          }),
          pod('web', 6, -3, K.pod, { label: 'web' }),
          card(
            'es',
            -7,
            2,
            'ExternalSecret',
            [
              [['refreshInterval: ', MUTED], '1h'],
              [['remoteRef: ', MUTED], 'prod/db'],
            ],
            { w: 200 },
          ),
        )
          .wire(wire('vault', 'eso'), wire('eso', 'sec'), wire('sec', 'web'))
          .draw();
      };
      draw();
      b.draw(true);
      const sync = (): void => {
        w.fly('eso', 'vault', {
          kind: 'req',
          color: COL.purple,
          text: 'lit prod/db',
          dur: 0.7,
          onArrive: () => {
            w.fly('vault', 'eso', {
              kind: 'ack',
              color: COL.yellow,
              dur: 0.7,
              onArrive: () => {
                w.fly('eso', 'sec', {
                  kind: 'msg',
                  color: K.secret,
                  text: 'met à jour',
                  dur: 0.7,
                  onArrive: () => {
                    synced = pass;
                    draw();
                  },
                });
              },
            });
          },
        });
      };
      w.every(4000, sync, 600);
      const rotate = (): void => {
        pass = pass === 'v1' ? 'v2' : pass === 'v2' ? 'v3' : 'v1';
        w.flash('vault', 'rotation du mot de passe', COL.yellow, { ms: 1400 });
      };
      w.after(3000, rotate);
      w.controls([{ label: 'Rotation dans le coffre', fn: rotate }]);
    },
  },
});
