/*
 * Scène « CRD et opérateurs » : CRD, opérateur, réconciliation, chemin d'admission.
 * Une fonction par étape de cours/16-operateurs.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene, type RichLine } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { board, card, comp, K, manifest, pad, pod, script, wire, type Board } from './lib/board';
import { API_SERVER_LABEL, apiServer, controlPlane, etcd, kubectl } from './lib/control-plane';

const DB_YAML = `
kind: Database
metadata:
  name: pg-prod
spec:
  instances: 3`;

/** Ce que l'opérateur crée pour une Database. */
function children(b: Board, n: number, o: { svc?: boolean } = {}): void {
  // un cadre autour des pods, pas un bloc de plus qui ressemblerait à un pod
  b.put(pad('sts', 3, -2.4, 9.4, 3.6, `pods pg-prod · ${n}/3`, { color: '#fbf6e4' }));
  for (let i = 0; i < 5; i++) {
    if (i < n)
      b.put(
        pod('pg-' + i, 4 + i * 1.6, -1 + i * 0.3, K.v1, {
          label: 'pg-' + (i + 1),
          badge: i === 0 ? 'primaire' : null,
          badgeFill: COL.yellow,
        }),
      );
    else b.del('pg-' + i);
  }
  if (o.svc ?? true) b.put(comp('svc', 12, -6, K.svc, 'Service', { fs: 9, label: 'pg-prod-rw' }));
  else b.del('svc');
  b.put(comp('sec', 12, -12, K.secret, 'Secret', { fs: 9, label: 'pg-prod-app' }));
  b.wire(wire('op', 'sts'), (o.svc ?? true) ? wire('op', 'svc') : null, wire('op', 'sec'));
  if (!(o.svc ?? true)) b.unwire('op>svc');
}

function operator(w: World): Board {
  const b = board(w);
  b.put(
    kubectl(-14, -3),
    controlPlane(-8, -4, 4.4, 4.4),
    apiServer(-7, -3),
    comp('op', -1, -10, COL.purple, 'opérateur', { label: 'contrôleur pg' }),
    manifest('cr', -14, 3, 'Database (CR)', DB_YAML, { w: 180 }),
  ).wire(wire('kubectl', 'api'), wire('api', 'op'));
  return b;
}

export default defineScene({
  legend: [
    [K.api, API_SERVER_LABEL],
    [COL.purple, 'opérateur'],
    [COL.yellow, 'objets créés'],
  ],
  steps: {
    crd(w) {
      const b = board(w);
      let installed = false;
      const draw = (): void => {
        const lines: RichLine[] = [
          'pods',
          'services',
          'deployments',
          installed
            ? [['backups.zenika.com  ← nouveau', COL.greenD, true]]
            : [["backups : the server doesn't have a resource type", COL.red]],
        ];
        b.put(
          kubectl(-14, -3),
          controlPlane(-7.5, -9, 11.5, 5),
          apiServer(-6, -8),
          etcd(0.2, -7),
          card('res', -7, 3, 'kubectl api-resources', lines, { w: 300 }),
        )
          .wire(wire('kubectl', 'api'), wire('api', 'etcd'))
          .draw();
      };
      draw();
      b.draw(true);
      script(w, [
        [
          800,
          () =>
            w.fly('kubectl', 'api', {
              kind: 'req',
              color: COL.red,
              text: 'get backups',
              dur: 0.8,
              failAt: 0.9,
            }),
        ],
        [
          1800,
          () =>
            w.fly('kubectl', 'api', {
              kind: 'req',
              color: COL.purple,
              text: 'apply crd.yaml',
              dur: 0.8,
            }),
        ],
        [
          900,
          () => {
            installed = true;
            draw();
            w.pulse('api');
          },
        ],
        [
          1200,
          () =>
            w.fly('kubectl', 'api', {
              kind: 'req',
              color: K.req,
              text: 'apply backup-nuit.yaml',
              dur: 0.8,
            }),
        ],
        [
          900,
          () =>
            w.fly('api', 'etcd', { kind: 'msg', color: K.req, text: 'Backup stocké', dur: 0.6 }),
        ],
        [1000, () => w.flash('api', "mais personne ne s'en occupe…", COL.yellow, { ms: 2000 })],
      ]);
    },

    operateur(w) {
      const b = operator(w);
      b.draw(true);
      b.put(
        pad('sts', 3, -2.4, 9.4, 3.6, 'pods pg-prod', { color: '#fbf6e4' }),
        comp('svc', 12, -6, K.svc, 'Service', { dim: true }),
        comp('sec', 12, -12, K.secret, 'Secret', { dim: true }),
      ).draw(true);
      b.del('sts', 'svc', 'sec').draw();
      script(w, [
        [
          800,
          () =>
            w.fly('kubectl', 'api', {
              kind: 'req',
              color: K.req,
              text: 'Database pg-prod',
              dur: 0.8,
            }),
        ],
        [
          900,
          () =>
            w.fly('api', 'op', {
              kind: 'msg',
              color: COL.purple,
              text: 'watch : nouvelle Database',
              dur: 0.8,
            }),
        ],
        [
          1000,
          () => {
            w.fly('op', 'api', {
              kind: 'req',
              color: COL.purple,
              text: 'crée Secret, pods, Service',
              dur: 0.8,
            });
          },
        ],
        [
          900,
          () => {
            children(b, 1);
            b.draw();
            w.flash('op', 'initialise le primaire', COL.yellow, { ms: 1200 });
          },
        ],
        [
          1500,
          () => {
            children(b, 2);
            b.draw();
            w.flash('op', 'clone et branche une réplique', COL.yellow, { ms: 1200 });
          },
        ],
        [
          1500,
          () => {
            children(b, 3);
            b.draw();
            w.flash('op', 'status : 3/3 ready', COL.green, { ms: 1400 });
          },
        ],
      ]);
    },

    reconciliation(w) {
      const b = operator(w);
      let n = 3;
      let svc = true;
      let want = 3;
      const draw = (): void => {
        children(b, n, { svc });
        b.put(
          manifest(
            'cr',
            -14,
            3,
            'Database (CR)',
            DB_YAML.replace('instances: 3', `instances: ${want}`),
            { w: 180 },
          ),
        ).draw();
      };
      draw();
      b.draw(true);
      w.every(
        1500,
        () => {
          w.fly('op', 'api', { kind: 'req', color: K.probe, dur: 0.5, pop: false });
          if (!svc) {
            w.after(500, () => {
              svc = true;
              w.flash('op', 'Service manquant : je le recrée', COL.yellow, { ms: 1400 });
              draw();
            });
          } else if (n !== want) {
            w.after(500, () => {
              n += n < want ? 1 : -1;
              w.flash('op', `instances ${n}/${want}`, COL.yellow, { ms: 1000 });
              draw();
            });
          }
        },
        800,
      );
      const delSvc = (): void => {
        svc = false;
        w.burst('svc', 'fail');
        draw();
      };
      w.after(2500, delSvc);
      w.controls([
        { label: 'Supprimer le Service', danger: true, fn: delSvc },
        {
          label: 'instances: 5',
          on: () => want === 5,
          fn: () => {
            want = 5;
            draw();
          },
        },
        {
          label: 'instances: 3',
          on: () => want === 3,
          fn: () => {
            want = 3;
            draw();
          },
        },
      ]);
    },

    admission(w) {
      const b = board(w);
      const stages = [
        ['authn', 'authentification', K.client],
        ['authz', 'RBAC', COL.yellow],
        ['mut', 'mutation', COL.purple],
        ['schema', 'schéma', K.svc],
        ['val', 'validation', COL.green],
      ] as const;
      b.put(
        kubectl(-16, -2.5),
        controlPlane(-11, -10.5, 25, 10),
        apiServer(-8.5, -9),
        etcd(-2.3, -8),
      );
      stages.forEach(([id, name, color], i) =>
        b.put(comp(id, -9 + i * 4.9, -4, color, name, { fs: 8.5 })),
      );
      const ids = ['kubectl', 'api', ...stages.map(([id]) => id), 'api', 'etcd'];
      for (let i = 0; i + 1 < ids.length; i++) b.wire(wire(ids[i] ?? '', ids[i + 1] ?? ''));
      b.draw(true);
      const cases = [
        { text: 'Pod web', stop: null as string | null, note: { mut: '+ sidecar, + label team' } },
        { text: 'Pod root', stop: 'val', note: { mut: '' } },
        { text: 'Pod (alice sans droits)', stop: 'authz', note: { mut: '' } },
      ];
      let k = 0;
      const run = (): void => {
        const c = cases[k++ % cases.length];
        if (!c) return;
        const go = (i: number): void => {
          const from = ids[i];
          const to = ids[i + 1];
          if (!from || !to) return;
          const stop = c.stop === to;
          w.fly(from, to, {
            kind: 'req',
            color: c.stop ? COL.red : K.req,
            text: i === 0 ? c.text : null,
            dur: 0.5,
            ...(stop ? { failAt: 0.85 } : {}),
            onArrive: () => {
              if (to === 'mut' && c.note.mut) w.flash('mut', c.note.mut, COL.purple, { ms: 1000 });
              if (to === 'etcd') w.flash('etcd', 'enregistré', COL.green, { ms: 1000 });
              go(i + 1);
            },
            onFail: () => w.flash(to, 'refusé', COL.pink, { ms: 1200 }),
          });
        };
        go(0);
      };
      w.every(5200, run, 500);
    },
  },
});
