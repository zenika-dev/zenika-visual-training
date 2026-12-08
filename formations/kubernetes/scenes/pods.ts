/*
 * Scène « Le pod » : conteneurs d'un pod, manifeste, sidecar, initContainers, labels,
 * namespaces, securityContext. Une fonction par étape de cours/02-pods.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { RichLine } from '@zenika-visual-training/engine/types';
import { createActor } from 'xstate';
import {
  board,
  card,
  comp,
  container,
  cyl,
  K,
  manifest,
  MUTED,
  pad,
  pod,
  script,
  wire,
  WORKLOAD,
} from './lib/board';
import { API_SERVER_LABEL, apiServer, controlPlane, etcd, kubectl } from './lib/control-plane';
import { initMachine } from './pods/init-machine';

const POD_YAML = `
apiVersion: v1
kind: Pod
metadata:
  name: web
  labels:
    app: web
spec:
  containers:
    - name: app
      image: nginx:1.27
      ports:
        - containerPort: 80`;

export default defineScene({
  legend: [
    [K.pod, 'conteneur'],
    [K.store, 'volume'],
    [K.req, 'requête', 'signal'],
  ],
  steps: {
    pod(w) {
      const b = board(w);
      b.put(
        pad('node', -4, -3, 13, 9, 'node-1'),
        pad('pod', -2.6, -1.8, 9.4, 6, 'pod web · IP 10.244.1.7', { color: '#fff3e2' }),
        container('proxy', -1.8, -1, COL.purple, 'proxy', { label: ':443' }),
        container('app', 3.2, -1, K.pod, 'app', { label: ':8080', workload: 'web' }),
        cyl('vol', 1.1, 2, { name: 'vol', fs: 9 }),
        comp('client', -9, -1, K.client, 'client'),
      )
        .wire(
          wire('client', 'proxy'),
          wire('proxy', 'app', { label: 'localhost:8080' }),
          wire('app', 'vol'),
        )
        .draw(true);
      w.every(
        1800,
        () => {
          w.fly('client', 'proxy', {
            kind: 'req',
            color: K.req,
            dur: 0.7,
            onArrive: () => {
              w.fly('proxy', 'app', {
                kind: 'req',
                color: K.req,
                text: 'localhost',
                dur: 0.6,
                onArrive: () => {
                  w.fly('app', 'vol', { kind: 'req', color: K.store, dur: 0.5, pop: false });
                },
              });
            },
          });
        },
        500,
      );
    },

    manifeste(w) {
      const b = board(w);
      b.put(
        kubectl(-12, -1),
        manifest('yaml', -12, 2, 'pod.yaml', POD_YAML, { dx: -40, dy: 10, w: 200 }),
        controlPlane(-6, -9, 12, 5),
        apiServer(-4.6, -8.2),
        etcd(1.6, -7.2),
        pad('node', 5.9, 1.4, 6, 5, 'node-1'),
        comp('kubelet', 6.5, 2.1, COL.orange, 'kubelet', { w: 2, d: 1.4 }),
      )
        .wire(wire('kubectl', 'api'), wire('api', 'etcd'), wire('api', 'kubelet'))
        .draw(true);
      w.legend([
        [K.api, API_SERVER_LABEL],
        [K.store, 'etcd'],
        [COL.orange, 'kubelet et pod'],
      ]);
      const apply = (): void => {
        b.del('web').draw();
        script(w, [
          [
            0,
            () =>
              w.fly('kubectl', 'api', {
                kind: 'req',
                color: K.client,
                text: 'apply -f pod.yaml',
                dur: 0.8,
              }),
          ],
          [
            900,
            () =>
              w.fly('api', 'etcd', {
                kind: 'req',
                color: K.store,
                text: 'validé, enregistré',
                dur: 0.6,
              }),
          ],
          [
            800,
            () =>
              w.fly('api', 'kubelet', {
                kind: 'req',
                color: K.pod,
                text: 'web → node-1',
                dur: 0.8,
              }),
          ],
          [
            900,
            () => {
              b.put(
                pod('web', 10.6, 2.05, K.pod, {
                  label: 'web',
                  badge: 'Running',
                  badgeFill: COL.green,
                }),
              ).draw();
            },
          ],
        ]);
      };
      apply();
      w.controls([{ label: 'kubectl apply', fn: apply }]);
    },

    sidecar(w) {
      const b = board(w);
      b.put(
        pad('pod', -3.4, -2, 11.4, 5, 'pod web', { color: '#fff3e2' }),
        container('app', -2.6, -1.2, K.pod, 'app', {
          label: 'écrit /var/log/app.log',
          workload: 'web',
        }),
        // aligné entre app et log-shipper : rien ne masque app en vue isométrique
        cyl('vol', 1.2, -1.2, { name: 'logs', fs: 9, label: 'emptyDir' }),
        container('ship', 4.8, -1.2, COL.purple, 'log-shipper', { fs: 8.5 }),
        comp('loki', 13, -1.2, COL.green, 'Loki', { label: 'plateforme de logs' }),
      )
        .wire(wire('app', 'vol'), wire('vol', 'ship'), wire('ship', 'loki'))
        .draw(true);
      w.every(
        1400,
        () => {
          w.fly('app', 'vol', {
            kind: 'msg',
            color: K.req,
            text: 'log',
            dur: 0.6,
            onArrive: () => {
              w.fly('vol', 'ship', {
                kind: 'msg',
                color: K.req,
                dur: 0.5,
                onArrive: () => {
                  w.fly('ship', 'loki', { kind: 'msg', color: K.req, dur: 0.8 });
                },
              });
            },
          });
        },
        400,
      );
    },

    init(w) {
      const b = board(w);
      const draw = (stage: number, dbUp: boolean): void => {
        const status: RichLine[] = [
          [
            ['web   ', '#1d1b18', true],
            [stage < 2 ? `Init:${stage}/2` : 'Running', stage < 2 ? MUTED : COL.greenD, true],
          ],
        ];
        b.put(
          pad('pod', -4, -2, 13.5, 4.6, 'pod web', { color: '#fff3e2' }),
          container('i1', -3.2, -1.2, stage > 0 ? COL.green : COL.yellow, '1 · attend-db', {
            fs: 8.5,
            dim: stage > 0,
          }),
          container('i2', 0.6, -1.2, stage > 1 ? COL.green : COL.yellow, '2 · migrations', {
            fs: 8.5,
            dim: stage !== 1,
          }),
          container('app', 4.6, -1.2, K.pod, 'app', { dim: stage < 2, workload: 'web' }),
          cyl('db', 2, -8, { name: 'db', down: !dbUp, color: COL.blue }),
          card('st', 10, 3, 'kubectl get pod web', status, { w: 200 }),
        )
          .wire(wire('i1', 'db', { cut: !dbUp }))
          .draw();
      };
      const actor = createActor(
        initMachine.provide({
          actions: {
            probeDatabase: ({ context, self }) => {
              const { attempt, dbAvailable } = context;
              w.fly('i1', 'db', {
                kind: 'req',
                color: K.probe,
                text: 'nc -z db 5432',
                dur: 0.7,
                ...(dbAvailable ? {} : { failAt: 0.7 }),
                onArrive: () => self.send({ type: 'PROBE_SUCCEEDED', attempt }),
                onFail: () => self.send({ type: 'PROBE_FAILED', attempt }),
                onDrop: () => self.send({ type: 'PROBE_FAILED', attempt }),
              });
            },
            runMigrations: ({ context, self }) => {
              const { attempt } = context;
              w.pulse('i2');
              w.flash('i2', 'migrations…', '#fff', { ms: 900 });
              w.after(1200, () => self.send({ type: 'MIGRATIONS_FINISHED', attempt }));
            },
            markDatabaseReady: () => w.burst('i1', 'ok', COL.green),
            markApplicationReady: () => w.burst('app', 'ok', COL.green),
          },
        }),
      );
      const stage = (): number => {
        const state = actor.getSnapshot();
        if (state.matches('running')) return 2;
        return state.matches('readyToMigrate') || state.matches('migrating') ? 1 : 0;
      };
      actor.subscribe(({ context }) => draw(stage(), context.dbAvailable));
      actor.start();
      w.onReset(() => actor.stop());
      b.draw(true);
      w.every(1700, () => actor.send({ type: 'TICK' }), 600);
      w.controls([
        {
          label: 'Base disponible',
          on: () => actor.getSnapshot().context.dbAvailable,
          fn: () => actor.send({ type: 'TOGGLE_DATABASE' }),
        },
      ]);
      w.watch([
        [
          'etat',
          'État du pod',
          () => {
            const currentStage = stage();
            return currentStage < 2 ? [`Init:${currentStage}/2`, 'warn'] : ['Running', 'good'];
          },
        ],
      ]);
    },

    labels(w) {
      const b = board(w);
      const pods = [
        { name: 'web-1', app: 'web', env: 'prod' },
        { name: 'web-2', app: 'web', env: 'prod' },
        { name: 'api-1', app: 'api', env: 'prod' },
        { name: 'web-3', app: 'web', env: 'dev' },
        { name: 'api-2', app: 'api', env: 'dev' },
        { name: 'db-1', app: 'db', env: 'prod' },
      ] as const;
      let sel: { app?: string; env?: string } = {};
      const match = (p: (typeof pods)[number]): boolean =>
        (sel.app === undefined || p.app === sel.app) &&
        (sel.env === undefined || p.env === sel.env);
      const draw = (fit = false): void => {
        const filters = Object.entries(sel).map(([key, value]) => `${key}=${value}`);
        pods.forEach((p, i) => {
          const column = i % 3;
          const row = Math.floor(i / 3);
          // La projection isométrique transforme ces coordonnées en deux rangées horizontales.
          const x = (column - 1) * 3.8 + row * 5.2;
          const y = (1 - column) * 3.8 + row * 5.2;
          const { color } = WORKLOAD[p.app];
          const selected = filters.length > 0 && match(p);
          b.put(
            pod(p.name, x, y, match(p) ? color : '#d9dce3', {
              name: p.name,
              workload: p.app,
              scale: 1.8,
              label: `app=${p.app} · env=${p.env}`,
              labelFill: selected ? '#dcf6dd' : '#fff',
              badge: selected ? '✓' : null,
              badgeFill: '#dcf6dd',
            }),
          );
        });
        b.put(
          card(
            'sel',
            -8,
            -8,
            'Sélecteur de pods',
            [
              [[filters.join(',') || 'Aucun filtre', '#4a55c9', true]],
              `${pods.filter(match).length} / ${pods.length} pods correspondent`,
            ],
            { w: 240, dx: -120 },
          ),
        ).draw(fit);
      };
      w.legend([
        [WORKLOAD.web.color, 'app=web'],
        [WORKLOAD.api.color, 'app=api'],
        [WORKLOAD.db.color, 'app=db'],
        ['#d9dce3', 'Hors sélection'],
      ]);
      draw(true);
      const pick = (s: { app?: string; env?: string }) => (): void => {
        sel = s;
        draw();
        for (const p of pods) if (match(p)) w.pulse(p.name);
      };
      w.controls([
        {
          label: 'app=web',
          fn: pick({ app: 'web' }),
          on: () => sel.app === 'web' && sel.env === undefined,
        },
        {
          label: 'env=prod',
          fn: pick({ env: 'prod' }),
          on: () => sel.env === 'prod' && sel.app === undefined,
        },
        {
          label: 'app=web,env=prod',
          fn: pick({ app: 'web', env: 'prod' }),
          on: () => sel.app === 'web' && sel.env === 'prod',
        },
        { label: 'Tout', fn: pick({}), on: () => Object.keys(sel).length === 0 },
      ]);
    },

    namespaces(w) {
      const b = board(w);
      const ns = [
        { id: 'dev', color: '#eef4ff', pods: ['web', 'api', 'db'] },
        { id: 'prod', color: '#fff0f2', pods: ['web', 'api', 'db'] },
        { id: 'kube-system', color: '#eef8ef', pods: ['coredns', 'kube-proxy'] },
      ] as const;
      const colors = {
        web: WORKLOAD.web.color,
        api: WORKLOAD.api.color,
        db: WORKLOAD.db.color,
        coredns: WORKLOAD.dns.color,
        'kube-proxy': WORKLOAD.proxy.color,
      };
      ns.forEach((n, i) => {
        const x = -8 + i * 7.5;
        b.put(pad('ns-' + n.id, x, -2, 6.5, 5, 'namespace ' + n.id, { color: n.color }));
        n.pods.forEach((name, j) => {
          b.put(
            pod(
              `${n.id}-${name}`,
              x + 0.8 + (j % 2) * 2.6,
              -1.2 + Math.floor(j / 2) * 2,
              colors[name],
              {
                label: name,
              },
            ),
          );
        });
      });
      b.draw(true);
      w.legend(Object.entries(colors).map(([name, color]) => [color, name]));
      w.after(1500, () => {
        w.flash('dev-web', 'web', '#fff', { ms: 1800 });
        w.flash('prod-web', 'web : même nom, autre namespace', COL.yellow, { ms: 2400 });
      });
      w.after(4200, () => {
        w.fly('dev-api', 'prod-db', {
          kind: 'req',
          color: COL.red,
          text: 'joignable sans NetworkPolicy !',
          dur: 1.2,
        });
      });
    },

    securite(w) {
      const b = board(w);
      let hardened = true;
      const draw = (): void => {
        b.put(
          pad('pod', -3, -2, 7, 5, 'pod web', { color: hardened ? '#eef8ef' : '#fff3e2' }),
          container('app', -2, -1, K.pod, 'app', {
            workload: 'web',
            badge: hardened ? 'uid 1000 · ro' : 'root',
            badgeFill: hardened ? COL.green : COL.pink,
          }),
          comp('attacker', -11, -1, COL.pink, 'attaquant'),
          manifest(
            'ctx',
            7,
            -2,
            'securityContext',
            hardened
              ? `
runAsNonRoot: true
readOnlyRootFilesystem: true
allowPrivilegeEscalation: false
capabilities:
  drop: ['ALL']`
              : `
# aucun : root, fichiers modifiables`,
            { w: 240 },
          ),
        )
          .wire(wire('attacker', 'app', { color: COL.red }))
          .draw();
      };
      draw();
      b.draw(true);
      const attempts = ['écrit /usr/bin/x', 'apt install nmap', 'mount /host'];
      let i = 0;
      w.every(
        2200,
        () => {
          const what = attempts[i++ % attempts.length] ?? '';
          w.fly('attacker', 'app', {
            kind: 'req',
            color: COL.red,
            text: what,
            dur: 0.9,
            ...(hardened ? { failAt: 0.85 } : {}),
            onArrive: () => {
              w.flash('app', 'réussi : ' + what, COL.pink, { ms: 1400 });
            },
            onFail: () => {
              w.flash('app', 'refusé', COL.green, { ms: 1000 });
            },
          });
        },
        800,
      );
      w.controls([
        {
          label: 'securityContext durci',
          on: () => hardened,
          fn: () => {
            hardened = !hardened;
            draw();
          },
        },
      ]);
    },
  },
});
