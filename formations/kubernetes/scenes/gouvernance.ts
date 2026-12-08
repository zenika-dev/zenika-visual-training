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
      // Sans NetworkPolicy, tout pod joint tout pod. Un câble vers un pod crée une politique
      // qui le vise : il n'accepte plus que les sources câblées. deny-all ferme les autres.
      const b = board(w);
      const inside = ['front', 'back', 'db'] as const;
      const port: Record<string, string> = { front: '80', back: '8080', db: '5432' };
      const cables = new Set<string>(); // "from>to"
      let source: string | null = null;
      let denyAll = false;
      let touched = false;
      let intrusions = 0;
      const attempts: readonly { from: string; to: string; wanted: boolean }[] = [
        { from: 'front', to: 'back', wanted: true },
        { from: 'intrus', to: 'db', wanted: false },
        { from: 'back', to: 'db', wanted: true },
        { from: 'front', to: 'db', wanted: false },
        { from: 'intrus', to: 'back', wanted: false },
      ];
      const sourcesOf = (to: string): string[] =>
        [...cables].filter((c) => c.endsWith('>' + to)).map((c) => c.split('>')[0] ?? '');
      /** Règle Kubernetes : pod visé par une politique → seulement ses sources ; sinon tout entre. */
      const open = (from: string, to: string): boolean => {
        const src = sourcesOf(to);
        if (src.length) return src.includes(from);
        return !denyAll;
      };
      const sel = (id: string): string =>
        id === 'intrus' ? 'namespace test, app: intrus' : `app: ${id}`;
      const yaml = (): RichLine[] => {
        const lines: RichLine[] = [];
        if (denyAll)
          lines.push([
            ['deny-all', '#1d1b18', true],
            ['  podSelector: {}', MUTED],
          ]);
        for (const to of inside) {
          const from = sourcesOf(to);
          if (!from.length) continue;
          lines.push([
            [`${to}-ingress`, COL.greenD, true],
            [`  podSelector: app: ${to}`, MUTED],
          ]);
          for (const f of from)
            lines.push([
              ['  from: ', MUTED],
              [sel(f), '#1d1b18'],
              [`  port ${port[to] ?? ''}`, MUTED],
            ]);
        }
        return lines.length ? lines : [[['aucune : tout pod joint tout pod', COL.red]]];
      };
      const badge = (id: string): string => {
        const from = sourcesOf(id);
        if (from.length) return 'entrée : ' + from.join(', ');
        return denyAll ? 'fermé' : 'ouvert à tous';
      };
      const draw = (): void => {
        const tier = (id: string, x: number, color: string): ReturnType<typeof pod> => {
          const text = badge(id);
          return pod(id, x, -1, color, {
            label: source === id ? `${id} · source` : id,
            scale: 1.4,
            badge: text,
            badgeFill:
              text === 'fermé' ? COL.pink : text === 'ouvert à tous' ? COL.yellow : COL.green,
          });
        };
        b.put(
          pad(
            'ns',
            -9,
            -4,
            20,
            6.5,
            denyAll ? 'namespace boutique · deny-all : fermé par défaut' : 'namespace boutique',
            { color: denyAll ? '#fdf1f3' : '#f7f6f9' },
          ),
          tier('front', -6.5, K.v1),
          tier('back', 0, K.v2),
          tier('db', 6.5, K.v3),
          pad('ns2', -9, 6, 7, 4.5, 'namespace test'),
          pod('intrus', -6.5, 7.5, '#d9d2c3', {
            label: source === 'intrus' ? 'pod compromis · source' : 'pod compromis',
            scale: 1.2,
          }),
          card(
            'how',
            -2,
            -13,
            source ? `Source : ${source}` : 'Tirer un câble',
            source
              ? [
                  [['cliquez le pod cible', '#1d1b18', true]],
                  [['ou re-cliquez la source pour annuler', MUTED]],
                ]
              : [
                  [['1. cliquez le pod qui appelle', '#1d1b18']],
                  [['2. cliquez le pod appelé', '#1d1b18']],
                  [['re-tirer un câble existant le débranche', MUTED]],
                ],
            { w: 260 },
          ),
          card('yaml', 14, -8, 'NetworkPolicies', yaml(), { w: 340 }),
        );
        for (const from of ['front', 'back', 'db', 'intrus'])
          for (const to of inside) {
            const id = `${from}>${to}`;
            if (cables.has(id))
              b.wire(
                wire(from, to, {
                  thick: true,
                  color: from === 'intrus' ? COL.red : COL.green,
                  label: ':' + (port[to] ?? ''),
                }),
              );
            else b.unwire(id);
          }
        b.draw();
      };
      const toggle = (from: string, to: string): void => {
        const id = `${from}>${to}`;
        const adding = !cables.has(id);
        if (adding) cables.add(id);
        else cables.delete(id);
        w.pulse(to);
        w.flash(to, badge(to), adding ? COL.green : '#fff', { ms: 1500 });
      };
      w.onPick(['front', 'back', 'db', 'intrus'], (id) => {
        touched = true;
        if (!source) {
          source = id;
          w.pulse(id);
        } else if (source === id) {
          source = null;
        } else if (id === 'intrus') {
          w.flash(id, 'hors du namespace : pas protégé ici', '#fff', { ms: 1400 });
          source = null;
        } else {
          toggle(source, id);
          source = null;
        }
        draw();
      });
      draw();
      b.draw(true);
      let i = 0;
      w.every(
        1500,
        () => {
          const a = attempts[i++ % attempts.length];
          if (!a) return;
          const pass = open(a.from, a.to);
          w.fly(a.from, a.to, {
            kind: 'req',
            color: a.wanted ? K.req : COL.red,
            text: `${a.from} → ${a.to}`,
            dur: 1,
            ...(pass ? {} : { failAt: 0.75 }),
            onArrive: () => {
              if (a.from === 'intrus') {
                intrusions++;
                w.flash(a.to, 'intrusion !', COL.pink, { ms: 900 });
              }
            },
          });
          if (!pass) w.after(800, () => w.flash(a.to, 'bloqué', '#fff', { ms: 600 }));
        },
        600,
      );
      // démonstration : un premier câble tiré tout seul, tant qu'on n'a pas cliqué
      w.after(6000, () => {
        if (touched) return;
        toggle('front', 'back');
        draw();
      });
      w.controls([
        {
          label: 'deny-all',
          on: () => denyAll,
          fn: () => {
            touched = true;
            denyAll = !denyAll;
            for (const id of inside) if (!sourcesOf(id).length) w.pulse(id);
            draw();
          },
        },
        // les mêmes câbles, par boutons, comme dans les autres schémas
        ...attempts.map((a) => ({
          label: `${a.from === 'intrus' ? 'pod compromis' : a.from} → ${a.to}`,
          on: () => cables.has(`${a.from}>${a.to}`),
          danger: !a.wanted,
          fn: () => {
            touched = true;
            source = null;
            toggle(a.from, a.to);
            draw();
          },
        })),
      ]);
      w.watch([
        [
          'legit',
          'Flux légitimes qui passent',
          () => {
            const n = Number(open('front', 'back')) + Number(open('back', 'db'));
            return [`${n} / 2`, n === 2 ? 'good' : 'warn'];
          },
        ],
        ['intr', 'Intrusions réussies', () => [intrusions, intrusions ? 'bad' : 'good']],
      ]);
      w.legend([
        [K.req, 'flux légitime', 'signal'],
        [COL.red, 'flux non voulu', 'signal'],
        [COL.green, 'câble = flux autorisé'],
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
      // Chaque pod passe les DEUX contrôles d'admission, dans l'ordre :
      // 1. Pod Security (intégré à l'api-server), 2. Kyverno (webhook). Le premier refus arrête tout.
      const b = board(w);
      interface Case {
        name: string;
        fields: readonly (readonly [string, string])[];
        /** Champ en cause, mis en avant dans le manifeste. */
        bad: string | null;
        pss: string | null;
        kyverno: string | null;
      }
      const cases: readonly Case[] = [
        {
          name: 'web',
          fields: [
            ['image', 'registry.zenika.com/web:1.4'],
            ['runAsNonRoot', 'true'],
          ],
          bad: null,
          pss: null,
          kyverno: null,
        },
        {
          name: 'debug',
          fields: [
            ['image', 'registry.zenika.com/debug'],
            ['privileged', 'true'],
          ],
          bad: 'privileged',
          pss: 'privileged interdit',
          kyverno: null,
        },
        {
          name: 'nginx',
          fields: [
            ['image', 'docker.io/nginx:latest'],
            ['runAsNonRoot', 'true'],
          ],
          bad: 'image',
          pss: null,
          kyverno: 'registre non autorisé',
        },
        {
          name: 'outil',
          fields: [
            ['image', 'registry.zenika.com/outil'],
            ['runAsUser', '0 (root)'],
          ],
          bad: 'runAsUser',
          pss: 'root interdit',
          kyverno: null,
        },
      ];
      type Step = 'wait' | 'ok' | 'ko' | 'skip';
      let current: Case | null = null;
      let pssStep: Step = 'wait';
      let kyvStep: Step = 'wait';
      let admitted = 0;
      let refused = 0;
      let placed = 0;
      const mark = (st: Step): readonly [string, string] =>
        st === 'ok'
          ? ['✓ ', COL.greenD]
          : st === 'ko'
            ? ['✗ ', COL.red]
            : st === 'skip'
              ? ['– ', MUTED]
              : ['… ', MUTED];
      const draw = (): void => {
        const c = current;
        const [pm, pc] = mark(pssStep);
        const [km, kc] = mark(kyvStep);
        b.put(
          kubectl(-17, -2),
          controlPlane(-12.4, -9.4, 4.6, 8.8),
          apiServer(-11, -2),
          comp('pss', -11, -7.6, COL.green, 'Pod Security', {
            fs: 8.5,
            label: 'intégré · restricted',
          }),
          // Kyverno n'est pas dans le control plane : ce sont des pods du cluster, appelés en webhook
          pad('ns-kyv', -5, -14, 5, 4, 'namespace kyverno'),
          pod('kyv', -3.2, -12.6, COL.purple, { label: 'kyverno', scale: 1.3 }),
          pad('ns', 1, -4, 10, 6, 'namespace prod'),
          card(
            'man',
            -20,
            -12,
            c ? `Pod ${c.name} soumis` : 'Pod soumis',
            c
              ? c.fields.map(([k, v]): RichLine => [
                  [k + ': ', MUTED],
                  [v, k === c.bad ? COL.red : '#1d1b18', k === c.bad],
                ])
              : [[['en attente', MUTED]]],
            { w: 250 },
          ),
          card(
            'chk',
            3,
            -15,
            "Contrôles d'admission",
            [
              [
                [pm, pc, true],
                ['1. Pod Security restricted', '#1d1b18'],
                ...(c?.pss && pssStep === 'ko' ? [['  ' + c.pss, COL.red] as const] : []),
              ],
              [
                [km, kc, true],
                ['2. Kyverno registre-interne', '#1d1b18'],
                ...(c?.kyverno && kyvStep === 'ko' ? [['  ' + c.kyverno, COL.red] as const] : []),
                ...(kyvStep === 'skip' ? [['  pas atteint', MUTED] as const] : []),
              ],
            ],
            { w: 360 },
          ),
        )
          .wire(
            wire('kubectl', 'api'),
            wire('api', 'pss'),
            wire('api', 'kyv', { label: 'webhook HTTPS' }),
            wire('api', 'ns'),
          )
          .draw();
      };
      const reject = (c: Case, by: string, why: string): void => {
        refused++;
        w.flash(by, '✗ ' + why, COL.pink, { ms: 1800 });
        w.fly('api', 'kubectl', { kind: 'ack', color: COL.red, text: '403', dur: 0.7 });
        w.after(1500, () => w.flash('kubectl', `pod ${c.name} refusé`, COL.pink, { ms: 1500 }));
      };
      const admit = (c: Case): void => {
        admitted++;
        w.flash('api', 'admis', COL.green, { ms: 1000 });
        const k = placed++ % 6;
        w.fly('api', 'ns', {
          kind: 'req',
          color: COL.green,
          dur: 0.7,
          onArrive: () => {
            b.put(
              pod('ok' + k, 2.5 + (k % 3) * 2.4, -2.5 + Math.floor(k / 3) * 2.2, K.pod, {
                label: c.name,
              }),
            ).draw();
          },
        });
      };
      // contrôle 2 : l'api-server appelle le webhook Kyverno
      const checkKyverno = (c: Case): void => {
        w.fly('api', 'kyv', {
          kind: 'req',
          color: COL.purple,
          text: 'image ?',
          dur: 0.6,
          onArrive: () => {
            kyvStep = c.kyverno ? 'ko' : 'ok';
            draw();
            w.fly('kyv', 'api', {
              kind: 'ack',
              color: c.kyverno ? COL.red : COL.green,
              dur: 0.6,
              onArrive: () => {
                if (c.kyverno) reject(c, 'kyv', c.kyverno);
                else admit(c);
              },
            });
          },
        });
      };
      // contrôle 1 : Pod Security, dans l'api-server
      const checkPss = (c: Case): void => {
        w.fly('api', 'pss', {
          kind: 'req',
          color: COL.green,
          text: 'sécurité ?',
          dur: 0.5,
          onArrive: () => {
            pssStep = c.pss ? 'ko' : 'ok';
            draw();
            w.fly('pss', 'api', {
              kind: 'ack',
              color: c.pss ? COL.red : COL.green,
              dur: 0.5,
              onArrive: () => {
                if (c.pss) {
                  kyvStep = 'skip';
                  draw();
                  reject(c, 'pss', c.pss);
                } else checkKyverno(c);
              },
            });
          },
        });
      };
      const submit = (c: Case): void => {
        current = c;
        pssStep = 'wait';
        kyvStep = 'wait';
        draw();
        w.fly('kubectl', 'api', {
          kind: 'req',
          color: K.req,
          text: 'pod ' + c.name,
          dur: 0.8,
          onArrive: () => checkPss(c),
        });
      };
      draw();
      b.draw(true);
      let i = 0;
      let manual = false;
      w.every(
        6500,
        () => {
          if (manual) return;
          const c = cases[i++ % cases.length];
          if (c) submit(c);
        },
        600,
      );
      w.controls(
        cases.map((c) => ({
          label: `Soumettre ${c.name}`,
          danger: Boolean(c.pss ?? c.kyverno),
          fn: () => {
            manual = true;
            submit(c);
          },
        })),
      );
      w.watch([
        ['ok', 'Pods admis', () => [admitted, admitted ? 'good' : '']],
        ['ko', 'Pods refusés', () => [refused, refused ? 'bad' : '']],
      ]);
    },
  },
});
