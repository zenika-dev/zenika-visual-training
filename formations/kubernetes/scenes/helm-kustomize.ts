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
      b.put(
        comp('helm', -10, -6, COL.purple, 'Helm', { label: 'modèles + valeurs' }),
        comp('kust', -10, 2, COL.green, 'Kustomize', { label: 'base + patchs' }),
        comp('git', -18, -2, K.client, 'Git'),
        comp('flux', -2, -2, COL.yellow, 'Flux / Argo CD', { fs: 8.5 }),
      ).wire(
        wire('git', 'helm'),
        wire('git', 'kust'),
        wire('helm', 'flux'),
        wire('kust', 'flux'),
        wire('flux', 'ns-prod'),
      );
      targets(
        b,
        ENVS.map((e) => e.tag),
      );
      b.draw(true);
      w.every(
        3000,
        () => {
          const viaHelm = Math.random() < 0.5;
          w.fly('git', viaHelm ? 'helm' : 'kust', {
            kind: 'msg',
            color: K.req,
            dur: 0.6,
            onArrive: () => {
              w.fly(viaHelm ? 'helm' : 'kust', 'flux', {
                kind: 'msg',
                color: K.req,
                dur: 0.6,
                onArrive: () => {
                  w.fly('flux', 'ns-prod', { kind: 'msg', color: K.req, dur: 0.7 });
                },
              });
            },
          });
        },
        600,
      );
    },
  },
});
