/*
 * Scène « GitOps » : push ou pull, Flux, dérive corrigée, promotion, Argo CD.
 * Une fonction par étape de cours/18-gitops.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene, type RichLine } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { createActor, setup } from 'xstate';
import { fluxMachine } from './gitops/flux-machine';
import {
  board,
  card,
  comp,
  K,
  manifest,
  MUTED,
  pad,
  pod,
  script,
  wire,
  type Board,
} from './lib/board';

const FLUX = '#5468ff';
const ARGO = '#ef7b4d';
const VERSION = [K.v1, K.v2, K.v3] as const;

/** Un cluster : un plateau et `n` pods d'une version. */
function cluster(
  b: Board,
  id: string,
  x: number,
  y: number,
  label: string,
  n: number,
  v: number,
  o: { max?: number; tag?: string; w?: number } = {},
): void {
  b.put(pad(id, x, y, o.w ?? 7, 4, label, { color: '#f6f7fb' }));
  for (let i = 0; i < (o.max ?? 4); i++) {
    const pid = `${id}-p${i}`;
    if (i < n)
      b.put(
        pod(pid, x + 0.8 + i * 1.5, y + 1.4, VERSION[v % VERSION.length] ?? K.v1, {
          workload: 'web',
          badge: i === 0 ? (o.tag ?? null) : null,
          badgeFill: '#fff',
        }),
      );
    else b.del(pid);
  }
}

/** Le chemin « commit » : le développeur pousse dans Git. */
function commit(w: World, text: string, then?: () => void): void {
  w.fly('dev', 'git', {
    kind: 'msg',
    color: COL.purple,
    text,
    dur: 0.8,
    ...(then ? { onArrive: then } : {}),
  });
}

export default defineScene({
  legend: [
    [FLUX, 'Flux'],
    [ARGO, 'Argo CD'],
    [K.v1, 'version 1'],
    [K.v2, 'version 2'],
  ],
  steps: {
    'push-pull'(w) {
      const b = board(w);
      let pull = false;
      let v = 0;
      let manual = false;
      const draw = (): void => {
        b.put(
          comp('dev', -16, -8, K.client, 'développeur'),
          comp('git', -9, -8, COL.purple, 'Git', { label: 'état voulu' }),
          comp(
            'ci',
            -9,
            0,
            COL.yellow,
            'CI',
            pull ? {} : { badge: 'admin du cluster', badgeFill: COL.pink },
          ),
          pull ? comp('agent', 2, -11, FLUX, 'agent', { fs: 9, label: 'dans le cluster' }) : null,
          card(
            'git-log',
            -19,
            3,
            'git log',
            [
              ['deploy web v' + String(v + 1)],
              manual
                ? [['(kubectl edit : absent de Git)', COL.red]]
                : [['tout est tracé', COL.greenD]],
            ],
            { w: 200 },
          ),
        );
        if (!pull) b.del('agent');
        cluster(b, 'prod', 1, -6, 'cluster prod', manual ? 2 : 3, v);
        b.unwire('ci>prod', 'agent>git', 'agent>prod');
        b.wire(
          wire('dev', 'git'),
          wire('git', 'ci'),
          pull ? wire('agent', 'git') : wire('ci', 'prod'),
          pull ? wire('agent', 'prod') : null,
        ).draw();
      };
      draw();
      b.draw(true);
      w.every(
        5200,
        () => {
          commit(w, 'commit', () => {
            w.fly('git', 'ci', { kind: 'msg', color: COL.yellow, text: 'build', dur: 0.6 });
          });
          if (pull) {
            w.after(1800, () => {
              w.fly('agent', 'git', { kind: 'req', color: FLUX, text: 'quoi de neuf ?', dur: 0.7 });
            });
            w.after(2600, () => {
              w.fly('git', 'agent', { kind: 'msg', color: COL.purple, dur: 0.7 });
            });
            w.after(3400, () => {
              w.fly('agent', 'prod', {
                kind: 'req',
                color: FLUX,
                text: 'réconcilie',
                dur: 0.7,
                onArrive: () => {
                  v++;
                  manual = false;
                  draw();
                },
              });
            });
          } else {
            w.after(2000, () => {
              w.fly('ci', 'prod', {
                kind: 'req',
                color: COL.red,
                text: 'kubectl apply',
                dur: 0.9,
                onArrive: () => {
                  v++;
                  draw();
                },
              });
            });
          }
        },
        700,
      );
      w.controls([
        {
          label: 'Push (CI)',
          on: () => !pull,
          fn: () => {
            pull = false;
            draw();
          },
        },
        {
          label: 'Pull (GitOps)',
          on: () => pull,
          fn: () => {
            pull = true;
            draw();
          },
        },
        {
          label: 'kubectl edit en urgence',
          danger: true,
          fn: () => {
            manual = true;
            w.flash('prod', 'replicas modifié à la main', COL.pink, { ms: 1500 });
            draw();
          },
        },
      ]);
    },

    flux(w) {
      const b = board(w);
      const draw = (sourceRevision: number, appliedRevision: number): void => {
        b.put(
          comp('dev', -18, -10, K.client, 'développeur'),
          comp('git', -11, -10, COL.purple, 'Git'),
          comp('src', -4, -12, FLUX, 'source', { fs: 9, label: 'source-controller' }),
          comp('kust', 3, -12, FLUX, 'kustomize', { fs: 9, label: 'kustomize-controller' }),
          comp('helm', 3, -4, FLUX, 'helm', { fs: 9, label: 'helm-controller', dim: true }),
          manifest(
            'gr',
            -18,
            -3,
            'GitRepository apps',
            `interval: 1m\nref: { branch: main }\nrevision: main@${['a1b2c3', 'd4e5f6', '0718ab'][sourceRevision % 3] ?? ''}`,
            { w: 210 },
          ),
          manifest(
            'ks',
            -9,
            2,
            'Kustomization web-prod',
            'sourceRef: apps\npath: ./web/overlays/prod\nprune: true',
            { w: 220 },
          ),
        ).wire(
          wire('dev', 'git'),
          wire('src', 'git'),
          wire('src', 'kust'),
          wire('src', 'helm', { color: '#c9c3b6' }),
          wire('kust', 'prod'),
        );
        cluster(b, 'prod', 9, -9, 'namespace prod', 3, appliedRevision, {
          tag: 'v' + String(appliedRevision + 1),
        });
        b.draw();
      };
      /** La prochaine vérification vient-elle d'un clic sur `flux reconcile` ? */
      let manual = false;
      const actor = createActor(
        fluxMachine.provide({
          actions: {
            animateCommit: ({ self }) => {
              commit(w, 'commit', () => self.send({ type: 'COMMIT_RECEIVED' }));
            },
            showCommitReceived: () => w.pulse('git'),
            checkGit: ({ self }) => {
              // la vérification de Git : sur demande (doré) ou à l'intervalle
              w.fly('src', 'git', {
                kind: 'req',
                color: manual ? COL.gold : FLUX,
                text: manual ? 'git fetch · flux reconcile' : 'git fetch · interval',
                dur: 0.7,
                pop: false,
              });
              manual = false;
              w.after(700, () => self.send({ type: 'GIT_CHECK_FINISHED' }));
            },
            showNoChanges: () => w.flash('src', 'rien de neuf', '#fff', { ms: 800 }),
            fetchAndApply: ({ context, self }) => {
              draw(context.sourceRevision, context.appliedRevision);
              w.fly('git', 'src', {
                kind: 'msg',
                color: COL.purple,
                text: 'nouvelle révision',
                dur: 0.7,
              });
              script(w, [
                [
                  900,
                  () =>
                    w.fly('src', 'kust', { kind: 'msg', color: FLUX, text: 'artefact', dur: 0.6 }),
                ],
                [
                  800,
                  () =>
                    w.fly('kust', 'prod', {
                      kind: 'req',
                      color: FLUX,
                      text: 'apply + wait',
                      dur: 0.8,
                      onArrive: () => self.send({ type: 'APPLY_FINISHED' }),
                    }),
                ],
              ]);
            },
            showAppliedRevision: ({ context }) => {
              draw(context.sourceRevision, context.appliedRevision);
              w.flash('kust', 'Ready : Applied revision', COL.green, { ms: 1400 });
            },
          },
        }),
      ).start();
      w.onReset(() => actor.stop());
      const { sourceRevision, appliedRevision } = actor.getSnapshot().context;
      draw(sourceRevision, appliedRevision);
      b.draw(true);

      /** `flux reconcile` : on demande à Flux d'aller voir Git tout de suite, sans attendre l'intervalle. */
      const reconcile = (): void => {
        if (!actor.getSnapshot().matches('idle')) {
          w.flash('src', 'déjà en cours', '#fff', { ms: 900 });
          return;
        }
        manual = true;
        w.flash('src', 'flux reconcile', COL.gold, { ms: 900 });
        actor.send({ type: 'RECONCILE_REQUESTED' });
      };
      const tick = (): void => {
        actor.send({ type: 'RECONCILE_REQUESTED' });
      };
      const push = (): void => actor.send({ type: 'COMMIT_REQUESTED' });
      w.every(7000, tick, 1200);
      w.after(2200, push);
      w.controls([
        { label: 'Nouveau commit', fn: push },
        { label: 'flux reconcile', fn: reconcile },
      ]);
    },

    derive(w) {
      const b = board(w);
      let replicas = 3;
      let cm = true;
      let cmInGit = true;
      let suspended = false;
      const draw = (): void => {
        b.put(
          comp('dev', -20, -12, K.client, 'développeur'),
          comp('git', -14, -8, COL.purple, 'Git'),
          comp('kust', -6, -12, FLUX, 'kustomize', {
            fs: 9,
            label: 'toutes les 10 min · prune: true',
          }),
          card(
            'repo',
            -16,
            -1,
            'Git · overlays/prod',
            [
              [['deployment.yaml ', MUTED], '→ 3 pods web'],
              cmInGit
                ? [['configmap.yaml  ', MUTED], '→ ConfigMap web-config']
                : [['configmap.yaml  supprimé du dépôt', COL.red]],
            ],
            { w: 270 },
          ),
          cm
            ? comp('cm', 6.2, -5.4, K.cfg, 'ConfigMap', {
                fs: 9,
                label: cmInGit ? 'web-config' : 'web-config · orpheline',
                ...(cmInGit ? {} : { labelFill: COL.pink }),
              })
            : null,
        );
        if (!cm) b.del('cm').unwire('kust>cm');
        b.wire(wire('dev', 'git'), wire('kust', 'git'), wire('kust', 'prod'));
        cluster(b, 'prod', 0, -6, suspended ? 'prod (suspendu)' : 'namespace prod', replicas, 0, {
          max: 3,
          w: 9.6,
        });
        b.draw();
      };
      draw();
      b.draw(true);
      w.every(
        3500,
        () => {
          if (suspended) return;
          w.fly('kust', 'prod', {
            kind: 'req',
            color: FLUX,
            text: replicas !== 3 ? 'apply : replicas 3' : null,
            dur: 0.6,
            pop: false,
            onArrive: () => {
              if (replicas === 3) return;
              replicas = 3;
              w.flash('prod', 'dérive corrigée : replicas 3', COL.yellow, { ms: 1600 });
              draw();
            },
          });
          // prune: true : ce qui n'est plus dans Git est retiré du cluster
          if (cm && !cmInGit)
            w.fly('kust', 'cm', {
              kind: 'req',
              color: COL.red,
              text: 'prune',
              dur: 0.7,
              pop: false,
              onArrive: () => {
                w.burst('cm', 'fail');
                cm = false;
                w.flash('kust', 'prune : ConfigMap supprimée du cluster', COL.yellow, { ms: 1800 });
                draw();
              },
            });
        },
        1500,
      );
      w.controls([
        {
          label: 'kubectl edit replicas: 1',
          danger: true,
          fn: () => {
            replicas = 1;
            w.flash('prod', 'modifié à la main', COL.pink, { ms: 1200 });
            draw();
          },
        },
        {
          label: 'git rm configmap.yaml',
          fn: () => {
            if (!cmInGit) return;
            w.fly('dev', 'git', {
              kind: 'msg',
              color: K.cfg,
              text: 'git rm configmap.yaml + push',
              dur: 0.7,
              onArrive: () => {
                cmInGit = false;
                w.pulse('git');
                draw();
              },
            });
          },
        },
        {
          label: 'flux suspend',
          on: () => suspended,
          fn: () => {
            suspended = !suspended;
            draw();
          },
        },
        {
          label: 'Rejouer',
          fn: () => {
            cm = true;
            cmInGit = true;
            replicas = 3;
            suspended = false;
            draw();
          },
        },
      ]);
      w.watch([
        [
          'etat',
          'État',
          () =>
            replicas !== 3
              ? ['dérive : replicas', 'bad']
              : cm && !cmInGit
                ? ['ConfigMap orpheline', 'bad']
                : ['conforme à Git', 'good'],
        ],
      ]);
    },

    promotion(w) {
      const b = board(w);
      const draw = (recette: number, prod: number): void => {
        b.put(
          comp('reg', -18, -12, K.client, 'registre', { label: 'web:1.5.0 publié' }),
          comp('img', -11, -12, FLUX, 'image', { fs: 9, label: 'automatisation' }),
          comp('git', -11, -4, COL.purple, 'Git'),
          comp('dev', -18, -4, K.client, 'revue PR'),
          card(
            'tree',
            -20,
            2,
            'apps/web/overlays/',
            [
              [
                ['recette/  ', MUTED],
                ['tag ' + ['1.4.2', '1.5.0'][recette], recette ? COL.greenD : MUTED, true],
              ],
              [
                ['prod/     ', MUTED],
                ['tag ' + ['1.4.2', '1.5.0'][prod], prod ? COL.greenD : MUTED, true],
              ],
            ],
            { w: 220 },
          ),
          comp('fr', 1, -11, FLUX, 'Flux', { fs: 9, label: 'dans la recette' }),
          comp('fp', 1, -3, FLUX, 'Flux', { fs: 9, label: 'dans la prod' }),
        ).wire(
          wire('img', 'reg'),
          wire('img', 'git'),
          wire('dev', 'git'),
          wire('fr', 'git'),
          wire('fp', 'git'),
          wire('fr', 'rec'),
          wire('fp', 'prod'),
        );
        cluster(b, 'rec', 6, -13, 'cluster recette', 2, recette, {
          tag: ['1.4.2', '1.5.0'][recette] ?? '',
        });
        cluster(b, 'prod', 6, -5, 'cluster prod', 4, prod, { tag: ['1.4.2', '1.5.0'][prod] ?? '' });
        b.draw();
      };
      type PromotionEvent =
        | { type: 'PUBLISH' | 'PROMOTE' | 'REPLAY' }
        | { type: 'STAGING_UPDATE' | 'STAGING_READY' | 'PROD_UPDATE' | 'PROD_READY'; run: number };
      const promotion = setup<{ run: number; recette: number; prod: number }, PromotionEvent>(
        {},
      ).extend({
        guards: {
          currentRun: ({ context, event }) => 'run' in event && event.run === context.run,
        },
      });
      const machine = promotion.createMachine({
        context: { run: 0, recette: 0, prod: 0 },
        initial: 'waitingForImage',
        on: {
          REPLAY: {
            target: '.waitingForImage',
            reenter: true,
            actions: promotion.assign(({ context }) => ({
              run: context.run + 1,
              recette: 0,
              prod: 0,
            })),
          },
        },
        states: {
          waitingForImage: {
            entry: ({ context, self }) => {
              w.after(context.run === 0 ? 1200 : 800, () => {
                if (self.getSnapshot().context.run === context.run) self.send({ type: 'PUBLISH' });
              });
            },
            on: { PUBLISH: 'publishingToStaging' },
          },
          publishingToStaging: {
            entry: ({ context, self }) => {
              w.fly('img', 'reg', { kind: 'req', color: FLUX, text: 'semver >=1.4', dur: 0.7 });
              w.after(900, () => {
                if (self.getSnapshot().context.run !== context.run) return;
                w.fly('img', 'git', {
                  kind: 'msg',
                  color: COL.purple,
                  text: 'commit tag 1.5.0',
                  dur: 0.8,
                });
              });
              w.after(1900, () => self.send({ type: 'STAGING_UPDATE', run: context.run }));
            },
            on: {
              STAGING_UPDATE: {
                target: 'deployingToStaging',
                guard: 'currentRun',
                actions: promotion.assign({ recette: 1 }),
              },
            },
          },
          deployingToStaging: {
            entry: ({ context, self }) => {
              w.fly('git', 'fr', {
                kind: 'msg',
                color: FLUX,
                dur: 0.7,
                onArrive: () => {
                  if (self.getSnapshot().context.run === context.run)
                    w.fly('fr', 'rec', { kind: 'req', color: FLUX, dur: 0.6 });
                },
              });
              w.after(1600, () => self.send({ type: 'STAGING_READY', run: context.run }));
            },
            on: {
              STAGING_READY: {
                target: 'readyToPromote',
                guard: 'currentRun',
                actions: () => w.flash('rec', 'recette en 1.5.0', COL.green, { ms: 1400 }),
              },
            },
          },
          readyToPromote: { on: { PROMOTE: 'mergingProductionChange' } },
          mergingProductionChange: {
            entry: ({ context, self }) => {
              w.fly('dev', 'git', {
                kind: 'msg',
                color: COL.purple,
                text: 'PR approuvée et fusionnée',
                dur: 0.9,
              });
              w.after(1000, () => self.send({ type: 'PROD_UPDATE', run: context.run }));
            },
            on: {
              PROD_UPDATE: {
                target: 'deployingToProduction',
                guard: 'currentRun',
                actions: promotion.assign({ prod: 1 }),
              },
            },
          },
          deployingToProduction: {
            entry: ({ context, self }) => {
              w.fly('git', 'fp', {
                kind: 'msg',
                color: FLUX,
                dur: 0.7,
                onArrive: () => {
                  if (self.getSnapshot().context.run === context.run)
                    w.fly('fp', 'prod', { kind: 'req', color: FLUX, dur: 0.6 });
                },
              });
              w.after(1600, () => self.send({ type: 'PROD_READY', run: context.run }));
            },
            on: {
              PROD_READY: {
                target: 'promoted',
                guard: 'currentRun',
                actions: () => w.flash('prod', 'prod en 1.5.0', COL.green, { ms: 1400 }),
              },
            },
          },
          promoted: {},
        },
      });
      const actor = createActor(machine);
      actor.subscribe(({ context }) => draw(context.recette, context.prod));
      actor.start();
      w.onReset(() => actor.stop());
      b.draw(true);
      w.controls([
        { label: 'Promouvoir en prod (PR)', fn: () => actor.send({ type: 'PROMOTE' }) },
        { label: 'Rejouer', fn: () => actor.send({ type: 'REPLAY' }) },
      ]);
    },

    argocd(w) {
      const b = board(w);
      const clusters = ['dev', 'recette', 'prod'] as const;
      /** Version dans Git, version connue d'Argo CD, version appliquée sur chaque cluster. */
      let gitV = 0;
      let seenV = 0;
      const applied = [0, 0, 0];
      let webhook = false;
      const name = (n: number): string => 'v' + String(n + 1);
      const draw = (): void => {
        b.put(
          comp('dev', -18, -8, K.client, 'développeur'),
          comp('git', -11, -8, COL.purple, 'Git', { label: 'main : ' + name(gitV) }),
          comp('argo', -3, -8, ARGO, 'Argo CD', {
            label: webhook ? 'webhook + interrogation (3 min)' : 'interroge Git toutes les 3 min',
          }),
          card(
            'ui',
            -14,
            0,
            'interface Argo CD',
            [
              [
                ['dernier commit vu : ', MUTED],
                [name(seenV), '#1d1b18', true],
              ],
              ...clusters.map((c, i): RichLine => [
                [('web-' + c).padEnd(13), MUTED],
                applied[i] === seenV ? ['Synced', COL.greenD, true] : ['OutOfSync', COL.red, true],
                '  Healthy',
              ]),
            ],
            { w: 250 },
          ),
        ).wire(wire('dev', 'git'), wire('argo', 'git'));
        clusters.forEach((c, i) => {
          cluster(b, 'c-' + c, 5 + i * 0.5, -15 + i * 6, c, 2, applied[i] ?? 0);
          b.wire(wire('argo', 'c-' + c));
        });
        b.draw();
      };
      /** Argo CD apprend le nouveau commit : les applications passent OutOfSync, puis il synchronise. */
      const detect = (): void => {
        if (gitV === seenV) return;
        seenV = gitV;
        w.flash('argo', 'nouveau commit ' + name(seenV) + ' : OutOfSync', COL.pink, { ms: 1400 });
        draw();
        clusters.forEach((c, i) => {
          w.after(900 + i * 700, () => {
            w.fly('argo', 'c-' + c, {
              kind: 'req',
              color: ARGO,
              text: 'sync ' + name(seenV),
              dur: 0.7,
              onArrive: () => {
                applied[i] = seenV;
                draw();
              },
            });
          });
        });
      };
      /** Interrogation périodique (3 min en vrai, quelques secondes ici). */
      const poll = (): void => {
        w.fly('argo', 'git', {
          kind: 'req',
          color: ARGO,
          text: 'quoi de neuf sur main ?',
          dur: 0.7,
          pop: false,
          onArrive: () => {
            if (gitV === seenV) {
              w.flash('git', 'rien de neuf', '#fff', { ms: 700 });
              return;
            }
            w.fly('git', 'argo', {
              kind: 'ack',
              color: COL.purple,
              text: name(gitV),
              dur: 0.6,
              pop: false,
              onArrive: detect,
            });
          },
        });
      };
      const push = (): void => {
        commit(w, 'commit ' + name(gitV + 1), () => {
          gitV++;
          w.pulse('git');
          draw();
          if (webhook)
            w.fly('git', 'argo', {
              kind: 'req',
              color: COL.purple,
              text: 'webhook : push sur main',
              dur: 0.6,
              pop: false,
              onArrive: detect,
            });
        });
      };
      draw();
      b.draw(true);
      w.every(
        4500,
        () => {
          poll();
        },
        2500,
      );
      w.every(9000, push, 1200);
      w.controls([
        { label: 'Nouveau commit', fn: push },
        {
          label: 'Webhook Git',
          on: () => webhook,
          fn: () => {
            webhook = !webhook;
            draw();
          },
        },
      ]);
      w.watch([
        [
          'retard',
          'Argo CD connaît',
          () =>
            gitV === seenV
              ? ['le dernier commit', 'good']
              : [`${name(seenV)} (Git : ${name(gitV)})`, 'bad'],
        ],
      ]);
    },
  },
});
