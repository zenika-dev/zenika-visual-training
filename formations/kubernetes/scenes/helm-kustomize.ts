/*
 * Scène « Helm et Kustomize » : copier-coller, chart et values, base et overlays, choix.
 * Une fonction par étape de cours/17-helm-kustomize.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { board, card, comp, K, manifest, MUTED, pad, pod, wire, type Board } from './lib/board';

const ENVS = [
  { id: 'dev', replicas: 1, tag: '1.5.0-rc', color: '#eef4ff' },
  { id: 'recette', replicas: 2, tag: '1.4.2', color: '#fff7e6' },
  { id: 'prod', replicas: 4, tag: '1.4.2', color: '#fff0f2' },
] as const;

/** Trois namespaces cibles, avec leurs pods. */
function targets(b: Board, versions: readonly string[]): void {
  ENVS.forEach((e, i) => {
    const x = 6 + i * 0.5;
    const y = -9 + i * 6;
    b.put(pad('ns-' + e.id, x, y, 7, 4, e.id, { color: e.color }));
    for (let k = 0; k < 4; k++) {
      if (k < e.replicas)
        b.put(
          pod(`${e.id}-${k}`, x + 0.8 + k * 1.5, y + 1.4, versions[i] === 'bug' ? K.v3 : K.v1, {
            workload: 'web',
            badge: k === 0 ? (versions[i] ?? '') : null,
            badgeFill: versions[i] === 'bug' ? COL.pink : '#fff',
          }),
        );
      else b.del(`${e.id}-${k}`);
    }
  });
}

/** Un rendu vole de la source vers chaque environnement. */
function render(w: World, from: string, labels: readonly string[], then?: () => void): void {
  ENVS.forEach((e, i) => {
    w.after(i * 500, () => {
      w.fly(from, 'ns-' + e.id, {
        kind: 'msg',
        color: K.req,
        text: labels[i] ?? null,
        dur: 0.9,
        ...(i === ENVS.length - 1 && then ? { onArrive: then } : {}),
      });
    });
  });
}

export default defineScene({
  legend: [
    [K.v1, 'pods à jour'],
    [K.v3, 'pods avec le bug'],
  ],
  steps: {
    probleme(w) {
      const b = board(w);
      const versions = ['corrigé', 'corrigé', 'bug'];
      ENVS.forEach((e, i) =>
        b.put(
          card(
            'copy-' + e.id,
            -14,
            -10 + i * 6,
            `${e.id}/deployment.yaml`,
            [
              [['replicas: ', MUTED], String(e.replicas)],
              [['image: ', MUTED], 'web:' + e.tag],
              i === 2
                ? [['# correctif oublié ici', COL.red]]
                : [['# correctif appliqué', COL.greenD]],
            ],
            { w: 200 },
          ),
        ),
      );
      targets(b, versions);
      b.draw(true);
      w.every(
        4500,
        () => {
          ENVS.forEach((e, i) => {
            w.after(i * 400, () => {
              w.fly('copy-' + e.id, 'ns-' + e.id, {
                kind: 'msg',
                color: i === 2 ? COL.red : K.req,
                dur: 0.9,
              });
            });
          });
          w.after(1600, () => {
            w.flash('ns-prod', 'la prod a divergé', COL.pink, { ms: 1600 });
          });
        },
        800,
      );
    },

    helm(w) {
      const b = board(w);
      b.put(
        manifest(
          'tpl',
          -16,
          -12,
          'templates/deployment.yaml',
          'replicas: {{ .Values.replicas }}\nimage: web:{{ .Values.tag }}',
          { w: 250 },
        ),
        comp('helm', -8, -3, COL.purple, 'helm', { label: 'helm upgrade --install' }),
        card(
          'values',
          -16,
          2,
          'values-<env>.yaml',
          ENVS.map(
            (e) => [[e.id.padEnd(8), MUTED], `replicas: ${e.replicas}  tag: ${e.tag}`] as const,
          ),
          { w: 260 },
        ),
        card(
          'hist',
          -6,
          8,
          'helm history web -n prod',
          [[['REV  STATUS', MUTED]], '1    superseded', [['2    deployed', COL.greenD, true]]],
          { w: 200 },
        ),
      ).wire(wire('helm', 'ns-dev'), wire('helm', 'ns-recette'), wire('helm', 'ns-prod'));
      targets(
        b,
        ENVS.map((e) => e.tag),
      );
      b.draw(true);
      w.every(
        5000,
        () =>
          render(
            w,
            'helm',
            ENVS.map((e) => `release web · ${e.id}`),
          ),
        800,
      );
    },

    kustomize(w) {
      const b = board(w);
      b.put(
        manifest('base', -16, -12, 'base/', 'deployment.yaml\nservice.yaml\nkustomization.yaml', {
          w: 180,
        }),
        card(
          'ov',
          -16,
          0,
          'overlays/',
          ENVS.map(
            (e) =>
              [[e.id.padEnd(8), '#4a55c9', true], `replicas ${e.replicas} · tag ${e.tag}`] as const,
          ),
          { w: 250 },
        ),
        comp('k', -8, -3, COL.green, 'kustomize', { fs: 9, label: 'kubectl apply -k' }),
      ).wire(wire('k', 'ns-dev'), wire('k', 'ns-recette'), wire('k', 'ns-prod'));
      targets(
        b,
        ENVS.map((e) => e.tag),
      );
      b.draw(true);
      w.every(
        5000,
        () => {
          w.fly('base', 'k', { kind: 'msg', color: K.cfg, text: 'base', dur: 0.6 });
          w.after(500, () => {
            w.fly('ov', 'k', { kind: 'msg', color: COL.yellow, text: '+ patchs', dur: 0.6 });
          });
          w.after(1200, () =>
            render(
              w,
              'k',
              ENVS.map((e) => 'overlays/' + e.id),
            ),
          );
        },
        600,
      );
    },

    choisir(w) {
      const b = board(w);
      /** Trois besoins concrets ; chacun montre l'outil qui y répond et ce qui circule. */
      const CASES = [
        {
          label: 'Installer cert-manager',
          tool: 'helm',
          why: [
            [['Helm', '#6a55c9', true], ' : le chart est écrit et maintenu par l’éditeur'],
            [['→ ', MUTED], 'on ne règle que quelques values'],
            [['→ ', MUTED], 'helm upgrade / helm rollback intégrés'],
          ],
        },
        {
          label: 'Mon appli sur 3 environnements',
          tool: 'kust',
          why: [
            [['Kustomize', COL.greenD, true], ' : du YAML pur, une base + des patchs'],
            [['→ ', MUTED], 'quelques différences par environnement'],
            [['→ ', MUTED], 'on lit exactement ce qui sera déployé'],
          ],
        },
        {
          label: 'Chart tiers + patch maison',
          tool: 'both',
          why: [
            [['Les deux', COL.greenD, true], ' : Kustomize rend le chart (helmCharts:)'],
            [['→ ', MUTED], 'puis applique le patch maison par-dessus'],
            [['→ ', MUTED], 'pratique pour imposer les règles de la plateforme'],
          ],
        },
      ] as const;
      let sc = 0;
      let manual = false;
      const draw = (): void => {
        const c = CASES[sc] ?? CASES[0];
        const helmOn = c.tool !== 'kust',
          kustOn = c.tool !== 'helm';
        b.put(
          comp('repo', -13, -12, K.client, 'charts', { label: 'dépôt : jetstack, bitnami…' }),
          comp('git', -13, -1, K.client, 'Git', { label: 'ton appli' }),
          comp('helm', -5, -12, COL.purple, 'Helm', {
            label: 'chart + values',
            dim: c.tool !== 'helm',
          }),
          comp('kust', -5, -1, COL.green, 'Kustomize', {
            label: c.tool === 'both' ? 'helmCharts: + patchs' : 'base + overlays',
            dim: c.tool === 'helm',
          }),
          pad('ns-cm', 5, -15, 7, 4, 'cert-manager', { color: '#f4f0ff' }),
          pod('cm-0', 5.8, -13.6, c.tool === 'kust' ? '#d9dce3' : COL.purple, {
            dim: c.tool === 'kust',
          }),
          card('why', -10, 12, c.label, [...c.why], { w: 330 }),
        ).wire(
          wire('repo', 'helm', { hidden: !helmOn || c.tool === 'both' }),
          wire('repo', 'kust', { hidden: c.tool !== 'both' }),
          wire('git', 'kust', { hidden: !kustOn }),
          wire('helm', 'ns-cm', { hidden: c.tool !== 'helm' }),
          wire('kust', 'ns-cm', { hidden: c.tool !== 'both' }),
          ...ENVS.map((e) => wire('kust', 'ns-' + e.id, { hidden: c.tool !== 'kust' })),
        );
        targets(
          b,
          ENVS.map((e) => e.tag),
        );
        b.draw();
      };
      const msg = (
        from: string,
        to: string,
        text: string,
        color: string,
        then?: () => void,
      ): void => {
        w.fly(from, to, {
          kind: 'msg',
          color,
          text,
          dur: 0.9,
          ...(then ? { onArrive: then } : {}),
        });
      };
      const play = (): void => {
        const c = CASES[sc] ?? CASES[0];
        if (c.tool === 'helm')
          msg('repo', 'helm', 'chart jetstack/cert-manager', COL.purple, () => {
            w.pulse('helm');
            msg('helm', 'ns-cm', 'helm install · release 1', COL.purple, () => {
              w.flash('ns-cm', 'installé, sans écrire un seul template', COL.green, { ms: 1600 });
            });
          });
        else if (c.tool === 'kust')
          msg('git', 'kust', 'base/ + overlays/', COL.green, () => {
            w.pulse('kust');
            render(
              w,
              'kust',
              ENVS.map(
                (e) => `overlays/${e.id} · ${e.replicas} réplique${e.replicas > 1 ? 's' : ''}`,
              ),
            );
          });
        else {
          msg('repo', 'kust', 'chart cert-manager', COL.purple);
          w.after(400, () => {
            msg('git', 'kust', 'patch : tolérances', COL.yellow, () => {
              w.pulse('kust');
              msg('kust', 'ns-cm', 'chart rendu + patché', COL.green, () => {
                w.flash('ns-cm', 'chart de l’éditeur, règles de la maison', COL.green, {
                  ms: 1600,
                });
              });
            });
          });
        }
      };
      const choose = (i: number): void => {
        sc = i;
        draw();
        play();
      };
      draw();
      b.draw(true);
      w.legend([
        [COL.purple, 'chart Helm'],
        [COL.green, 'manifestes Kustomize'],
        [COL.yellow, 'patch maison'],
      ]);
      w.after(700, play);
      w.every(
        6500,
        () => {
          if (!manual) choose((sc + 1) % CASES.length);
        },
        6500,
      );
      w.controls(
        CASES.map((c, i) => ({
          label: c.label,
          on: () => sc === i,
          fn: () => {
            manual = true;
            choose(i);
          },
        })),
      );
    },
  },
});
