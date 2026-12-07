/*
 * Scène « Gouvernance et sécurité » : RBAC, ServiceAccount, NetworkPolicy, quotas, Pod Security.
 * Une fonction par étape de cours/13-gouvernance.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene, type RichLine } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { board, card, comp, K, MUTED, pad, pod, wire } from './lib/board';
import { API_SERVER_LABEL, apiServer, controlPlane, kubectl } from './lib/control-plane';

/** Une requête vers l'api-server, acceptée ou refusée. */
function ask(
  w: World,
  from: string,
  to: string,
  text: string,
  ok: boolean,
  then?: () => void,
): void {
  w.fly(from, to, {
    kind: 'req',
    color: ok ? K.req : COL.red,
    text,
    dur: 0.8,
    onArrive: () => {
      w.flash(to, ok ? 'autorisé' : '403 Forbidden', ok ? COL.green : COL.pink, { ms: 1100 });
      w.fly(to, from, { kind: 'ack', color: ok ? COL.green : COL.red, dur: 0.6 });
      then?.();
    },
  });
}

export default defineScene({
  legend: [
    [K.api, API_SERVER_LABEL],
    [COL.yellow, 'Role / Binding'],
    [K.pod, 'pod'],
  ],
  steps: {
    rbac(w) {
      const b = board(w);
      b.put(
        comp('alice', -14, -2, K.client, 'alice', { label: 'groupe dev' }),
        apiServer(-5, -2),
        comp('rb', -5, -9, COL.yellow, 'RoleBinding', { fs: 8.5, label: 'dev → lecteur-pods' }),
        card(
          'role',
          3,
          -11,
          'Role lecteur-pods (ns dev)',
          [[['pods, pods/log : ', MUTED], 'get list watch']],
          { w: 250 },
        ),
        pad('ns', 2, -3, 8, 5, 'namespace dev'),
        pod('web', 4, -1.5, K.pod, { label: 'web' }),
      )
        .wire(wire('alice', 'api'), wire('api', 'rb'), wire('api', 'web'))
        .draw(true);
      // requête, réponse attendue si autorisée
      const reqs: readonly [string, boolean, string][] = [
        ['get pods', true, 'web Running'],
        ['logs web', true, 'GET / 200…'],
        ['delete pod web', false, ''],
        ['get secrets', false, ''],
      ];
      let i = 0;
      const run = (text: string, ok: boolean, result: string): void => {
        // 3. réponse finale à alice
        const reply = (): void => {
          w.fly('api', 'alice', {
            kind: 'ack',
            color: ok ? COL.green : COL.red,
            text: ok ? result : '403',
            dur: 0.7,
          });
        };
        // 2b. autorisé : l'api-server va chercher la ressource, puis répond
        const fetch = (): void => {
          w.fly('api', 'web', {
            kind: 'req',
            color: K.req,
            dur: 0.6,
            onArrive: () => {
              w.pulse('web');
              w.fly('web', 'api', { kind: 'ack', color: COL.green, dur: 0.6, onArrive: reply });
            },
          });
        };
        // 2. l'api-server demande au RBAC si le verbe est accordé
        const check = (): void => {
          w.fly('api', 'rb', {
            kind: 'req',
            color: COL.yellow,
            text: 'accordé ?',
            dur: 0.5,
            onArrive: () => {
              w.fly('rb', 'api', {
                kind: 'ack',
                color: ok ? COL.green : COL.red,
                dur: 0.5,
                onArrive: () => {
                  w.flash('api', ok ? 'autorisé' : '403 Forbidden', ok ? COL.green : COL.pink, {
                    ms: 1100,
                  });
                  if (ok) fetch();
                  else reply();
                },
              });
            },
          });
        };
        // 1. alice envoie sa requête
        w.fly('alice', 'api', {
          kind: 'req',
          color: K.req,
          text,
          dur: 0.8,
          onArrive: check,
        });
      };
      w.every(
        4200,
        () => {
          const [text, ok, result] = reqs[i++ % reqs.length] ?? ['get pods', true, ''];
          run(text, ok, result);
        },
        500,
      );
    },

    serviceaccount(w) {
      const b = board(w);
      let bound = true;
      const draw = (): void => {
        b.put(
          pad('ns', -12, -3, 10, 6, 'namespace outils'),
          pod('ci', -9, -1.5, K.pod, {
            label: 'outil-ci',
            w: 1.4,
            d: 1.4,
            h: 1,
            badge: 'sa : lecteur-config',
            badgeFill: '#fff',
          }),
          apiServer(3, -2),
          card(
            'tok',
            -12,
            5,
            'jeton monté dans le pod',
            [[['/var/run/secrets/…/token', MUTED]], 'JWT · expire dans 1 h · renouvelé'],
            { w: 250 },
          ),
          comp('rb', 3, -9, COL.yellow, 'RoleBinding', {
            fs: 8.5,
            dim: !bound,
            label: bound ? 'get, list configmaps' : 'aucun droit',
          }),
        )
          .wire(wire('ci', 'api'), wire('api', 'rb'))
          .draw();
      };
      draw();
      b.draw(true);
      w.every(2400, () => ask(w, 'ci', 'api', 'list configmaps + JWT', bound), 600);
      w.controls([
        {
          label: 'RoleBinding',
          on: () => bound,
          fn: () => {
            bound = !bound;
            draw();
          },
        },
      ]);
    },

    networkpolicy(w) {
      const b = board(w);
      let deny = false;
      let allow = false;
      const draw = (): void => {
        b.put(
          pad('ns', -6, -6, 15, 12, 'namespace boutique', { color: deny ? '#fde8ec' : '#f7f6f9' }),
          pod('front', -4, -4, K.v1, { label: 'front', scale: 1.25 }),
          pod('back', 3, -1, K.v2, {
            label: 'back',
            scale: 1.25,
            badge: deny ? (allow ? 'depuis front' : 'deny all') : null,
            badgeFill: allow ? COL.green : COL.pink,
          }),
          pod('db', 6, 3, K.v3, { label: 'db', scale: 1.25 }),
          pod('intrus', -13, 2, '#d9d2c3', { label: "pod d'un autre ns", w: 1.3, d: 1.3 }),
          card(
            'np',
            10,
            -9,
            'NetworkPolicies',
            [
              deny
                ? [['deny-all : ', MUTED], 'aucune entrée']
                : [['aucune : tout est ouvert', COL.red]],
              allow ? [['back-depuis-front : ', MUTED], 'front → back:8080'] : '',
            ],
            { w: 250 },
          ),
        ).draw();
      };
      draw();
      b.draw(true);
      const flows: readonly [string, string, () => boolean][] = [
        ['front', 'back', () => !deny || allow],
        ['intrus', 'back', () => !deny],
        ['intrus', 'db', () => !deny],
        ['back', 'db', () => !deny],
      ];
      let i = 0;
      w.every(
        900,
        () => {
          const [from, to, ok] = flows[i++ % flows.length] ?? ['front', 'back', () => true];
          const pass = ok();
          w.fly(from, to, {
            kind: 'req',
            color: from === 'intrus' ? COL.red : K.req,
            dur: 0.8,
            ...(pass ? {} : { failAt: 0.8 }),
          });
        },
        500,
      );
      w.after(3500, () => {
        deny = true;
        draw();
      });
      w.after(7000, () => {
        allow = true;
        draw();
      });
      w.controls([
        {
          label: 'deny all',
          on: () => deny,
          fn: () => {
            deny = !deny;
            draw();
          },
        },
        {
          label: 'front → back',
          on: () => allow,
          fn: () => {
            allow = !allow;
            draw();
          },
        },
      ]);
      w.legend([
        [K.req, 'flux légitime'],
        [COL.red, 'flux non voulu'],
      ]);
    },

    quotas(w) {
      const b = board(w);
      let used = 0;
      let n = 0;
      const draw = (): void => {
        const lines: RichLine[] = [
          [
            ['requests.cpu ', MUTED],
            [`${used}/4`, used >= 4 ? COL.red : '#1d1b18', true],
          ],
          [['LimitRange : défaut ', MUTED], '500m si non précisé'],
        ];
        b.put(
          comp('dev', -14, -2, K.client, 'équipe A'),
          apiServer(-6, -2),
          pad('ns', 0, -4, 11, 8, 'namespace equipe-a'),
          card('q', 12, -9, 'ResourceQuota', lines, { w: 220 }),
        )
          .wire(wire('dev', 'api'))
          .draw();
      };
      draw();
      b.draw(true);
      const create = (): void => {
        const cpu = 1;
        const ok = used + cpu <= 4;
        ask(w, 'dev', 'api', `pod (cpu: ${cpu})`, ok, () => {
          if (!ok) {
            w.flash('q', 'exceeded quota: requests.cpu', COL.pink, { ms: 1600 });
            return;
          }
          used += cpu;
          const k = n++;
          b.put(
            pod('p' + k, 1 + (k % 3) * 2.4, -2.6 + Math.floor(k / 3) * 2.4, K.pod, {
              label: 'app-' + (k + 1),
            }),
          );
          draw();
        });
      };
      w.every(2000, create, 600);
      w.controls([
        { label: 'Créer un pod', fn: create },
        {
          label: 'Vider le namespace',
          fn: () => {
            for (let k = 0; k < n; k++) b.del('p' + k);
            used = 0;
            n = 0;
            draw();
          },
        },
      ]);
      w.watch([['cpu', 'CPU demandé', () => [`${used} / 4`, used >= 4 ? 'bad' : '']]]);
    },

    'pod-security'(w) {
      const b = board(w);
      b.put(
        kubectl(-16, -2),
        controlPlane(-9.2, -3.2, 4.4, 4.4),
        apiServer(-8, -2),
        comp('pss', -8, -9, COL.green, 'Pod Security', { fs: 8.5, label: 'restricted' }),
        comp('kyv', -1, -9, COL.purple, 'Kyverno', { label: 'registre interne' }),
        pad('ns', 0, -3, 10, 6, 'namespace prod'),
      )
        .wire(wire('kubectl', 'api'), wire('api', 'pss'), wire('api', 'kyv'))
        .draw(true);
      const cases: readonly { text: string; reason: string | null }[] = [
        { text: 'image: registry.zenika.com/web', reason: null },
        { text: 'privileged: true', reason: 'refusé par Pod Security (restricted)' },
        {
          text: 'image: docker.io/nginx:latest',
          reason: 'refusé par Kyverno : registre non autorisé',
        },
        { text: 'runAsUser: 0', reason: 'refusé par Pod Security (restricted)' },
      ];
      let i = 0;
      let placed = 0;
      w.every(
        3000,
        () => {
          const c = cases[i++ % cases.length];
          if (!c) return;
          w.fly('kubectl', 'api', {
            kind: 'req',
            color: c.reason ? COL.red : K.req,
            text: c.text,
            dur: 0.8,
            onArrive: () => {
              w.fly('api', c.reason?.includes('Kyverno') ? 'kyv' : 'pss', {
                kind: 'req',
                color: K.probe,
                dur: 0.5,
                pop: false,
              });
              w.after(600, () => {
                if (c.reason) {
                  w.flash('api', c.reason, COL.pink, { ms: 1800 });
                  return;
                }
                const k = placed++ % 6;
                b.put(
                  pod('ok' + k, 1.5 + (k % 3) * 2.4, -1.5 + Math.floor(k / 3) * 2.2, K.pod, {
                    label: 'web',
                  }),
                ).draw();
                w.flash('api', 'admis', COL.green, { ms: 1000 });
              });
            },
          });
        },
        500,
      );
    },
  },
});
