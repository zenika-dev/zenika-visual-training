/*
 * Scène « Services et réseau » : ClusterIP, DNS, readiness, NodePort/LoadBalancer, Ingress, Gateway API.
 * Une fonction par étape de cours/09-services.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene, type RichLine } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import {
  board,
  card,
  comp,
  K,
  MUTED,
  pad,
  pod,
  successRate,
  traffic,
  wire,
  type Board,
} from './lib/board';

const ipOf = (n: number): string => `10.244.${(n % 3) + 1}.${(n * 7) % 250}`;

/** Un groupe de pods derrière un Service, en colonne. */
function group(
  b: Board,
  prefix: string,
  x: number,
  y: number,
  n: number,
  color: string,
  o: { ready?: (i: number) => boolean; labels?: (i: number) => string } = {},
): string[] {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const id = `${prefix}-${i}`;
    ids.push(id);
    b.put(
      pod(id, x + i * 1.6, y + i * 1.6, color, {
        label: o.labels?.(i) ?? `${prefix}-${i + 1}`,
        dim: !(o.ready?.(i) ?? true),
      }),
    );
  }
  return ids;
}

/** Va-et-vient d'une requête qui passe par une suite d'étapes. */
function chain(
  w: World,
  hops: readonly string[],
  color: string,
  text: string | null,
  done?: () => void,
): void {
  const go = (i: number): void => {
    const from = hops[i];
    const to = hops[i + 1];
    if (!from || !to) {
      done?.();
      return;
    }
    w.fly(from, to, {
      kind: 'req',
      color,
      text: i === 0 ? text : null,
      dur: 0.55,
      pop: i === hops.length - 2,
      onArrive: () => go(i + 1),
    });
  };
  go(0);
}

export default defineScene({
  legend: [
    [K.svc, 'Service'],
    [K.pod, 'pod'],
    [K.req, 'requête', 'signal'],
  ],
  steps: {
    clusterip(w) {
      const b = board(w);
      let gen = 3;
      const ips = [0, 1, 2];
      const draw = (): void => {
        b.put(
          pad('node', -12, -6, 26, 12, 'cluster', { color: '#f7f6f9' }),
          comp('client', -11, -2, K.client, 'front', { label: 'appelle web:80' }),
          comp('svc', -5, -2, K.svc, 'Service web', { fs: 9, label: 'ClusterIP 10.96.0.10' }),
          card(
            'ep',
            6,
            -8,
            'endpoints',
            ips.map((n): RichLine => [[ipOf(n) + ':8080', '#1d1b18', true]]),
            { w: 170 },
          ),
        );
        ips.forEach((n, i) =>
          b.put(pod('web-' + i, 2 + i * 1.8, -1 + i * 1.8, K.pod, { label: ipOf(n) })),
        );
        b.wire(wire('client', 'svc')).draw();
      };
      draw();
      b.draw(true);
      traffic(w, 'client', () => ips.map((_, i) => 'web-' + i), { via: 'svc', ms: 700 });
      w.every(
        4500,
        () => {
          const i = gen % 3;
          w.burst('web-' + i, 'fail');
          ips[i] = gen++;
          w.flash('ep', 'pod remplacé : nouvelle IP', COL.yellow, { ms: 1400 });
          draw();
        },
        3500,
      );
    },

    dns(w) {
      const b = board(w);
      b.put(
        pad('node', -12, -6, 26, 12, 'cluster', { color: '#f7f6f9' }),
        comp('client', -11, -2, K.client, 'front'),
        comp('dns', -11, -8, COL.green, 'CoreDNS', { fs: 9 }),
        // kube-proxy n'est pas sur le chemin : il écrit des règles que le noyau applique
        comp('proxy', -4, -9, COL.orange, 'kube-proxy', {
          fs: 8.5,
          label: 'écrit les règles du nœud',
        }),
        card(
          'res',
          3,
          -11,
          'résolution',
          [[['web.prod.svc.cluster.local', '#4a55c9', true]], '→ 10.96.0.10'],
          { w: 220 },
        ),
      )
        .wire(
          wire('client', 'dns'),
          wire('proxy', 'client', { label: 'iptables / eBPF' }),
          wire('client', 'web-0', { hidden: true }),
        )
        .draw();
      const pods = group(b, 'web', 3, -1, 3, K.pod);
      b.draw(true);
      let i = 0;
      w.every(
        3000,
        () => {
          const to = pods[i++ % pods.length] ?? 'web-0';
          chain(w, ['client', 'dns'], COL.green, 'web.prod ?', () => {
            w.fly('dns', 'client', {
              kind: 'ack',
              color: COL.green,
              text: '10.96.0.10',
              dur: 0.55,
              onArrive: () => {
                // le noyau du nœud traduit 10.96.0.10 en IP de pod, sans détour
                w.flash('client', `10.96.0.10 → ${to}`, '#fff', { ms: 900 });
                chain(w, ['client', to], K.req, '→ 10.96.0.10');
              },
            });
          });
        },
        600,
      );
    },

    readiness(w) {
      const b = board(w);
      const ready = [true, true, true];
      const draw = (): void => {
        b.put(
          comp('client', -11, -2, K.client, 'clients'),
          comp('svc', -5, -2, K.svc, 'Service web', { fs: 9 }),
        );
        ready.forEach((r, i) =>
          b.put(
            pod('web-' + i, 2 + i * 1.8, -1 + i * 1.8, K.pod, {
              label: 'web-' + (i + 1),
              dim: !r,
              badge: r ? 'Ready' : '0/1 Ready',
              badgeFill: r ? COL.green : COL.yellow,
            }),
          ),
        );
        b.put(
          card(
            'ep',
            6,
            -8,
            'endpoints',
            ready.map((r, i): RichLine =>
              r ? [['web-' + (i + 1), '#1d1b18', true]] : [['web-' + (i + 1) + ' (retiré)', MUTED]],
            ),
            { w: 170 },
          ),
        );
        b.wire(wire('client', 'svc')).draw();
      };
      draw();
      b.draw(true);
      const t = traffic(w, 'client', () => ready.flatMap((r, i) => (r ? ['web-' + i] : [])), {
        via: 'svc',
        ms: 450,
      });
      const overload = (): void => {
        ready[1] = false;
        w.flash('web-1', 'readiness KO : retiré, pas redémarré', COL.yellow, { ms: 1800 });
        draw();
        w.after(5000, () => {
          ready[1] = true;
          w.flash('web-1', 'readiness OK : de retour', COL.green, { ms: 1400 });
          draw();
        });
      };
      w.after(2500, overload);
      w.controls([{ label: 'Surcharger web-2', fn: overload }]);
      w.watch([
        ['ep', 'Endpoints', () => ready.filter(Boolean).length],
        ['ok', 'Requêtes réussies', () => successRate(t)],
      ]);
    },

    exposition(w) {
      const b = board(w);
      b.put(
        comp('user', -16, -4, K.client, 'internet'),
        comp('lb', -10, -4, COL.yellow, 'load balancer du cloud', {
          fs: 8,
          label: 'IP publique',
        }),
        // le Service n'est pas une machine : c'est une règle, appliquée par kube-proxy sur chaque nœud
        card(
          'svc',
          6,
          -10,
          'Service web · type: LoadBalancer',
          [
            [
              ['1. ', MUTED],
              ['le cloud crée le load balancer', '#1d1b18'],
            ],
            [
              ['2. ', MUTED],
              ['chaque nœud ouvre le port 30080', '#1d1b18'],
            ],
            [
              ['3. ', MUTED],
              ['kube-proxy renvoie vers un pod', '#1d1b18'],
            ],
          ],
          { w: 260 },
        ),
      );
      const nodes = ['n1', 'n2', 'n3'];
      nodes.forEach((n, i) => {
        b.put(
          pad(n, -4 + i * 6, -2 + i * 1.8, 4, 3.4, `node-${i + 1} · :30080 → Service`),
          pod('web-' + i, -2.6 + i * 6, -0.8 + i * 1.8, K.pod, { label: `web-${i + 1}` }),
        );
        b.wire(wire('lb', n));
      });
      b.wire(wire('user', 'lb')).draw(true);
      let i = 0;
      w.every(
        1300,
        () => {
          const n = nodes[i % 3] ?? 'n1';
          const k = (i + 1) % 3;
          i++;
          // le nœud qui reçoit n'est pas forcément celui du pod choisi
          chain(w, ['user', 'lb', n, 'web-' + k], K.req, null);
          w.after(1100, () => w.flash(n, `kube-proxy → web-${k + 1}`, '#fff', { ms: 700 }));
        },
        500,
      );
    },

    ingress(w) {
      const b = board(w);
      b.put(
        comp('user', -16, -3, K.client, 'internet'),
        comp('lb', -10, -3, COL.yellow, 'load balancer', { fs: 8.5 }),
        comp('ing', -4, -3, COL.purple, 'ingress', { label: 'Ingress controller' }),
        comp('shop', 3, -7, K.svc, 'Service shop', { fs: 8.5 }),
        comp('api', 3, 1, K.svc, 'Service api', { fs: 8.5 }),
        card(
          'rules',
          -4,
          -12,
          'Ingress boutique',
          [
            'shop.example.com /     → shop',
            'shop.example.com /api  → api',
            [['TLS : secret shop-tls', MUTED]],
          ],
          { w: 250 },
        ),
      ).wire(
        wire('user', 'lb'),
        wire('lb', 'ing'),
        wire('ing', 'shop', { label: '/' }),
        wire('ing', 'api', { label: '/api' }),
      );
      const shop = group(b, 'shop', 9, -7, 2, K.v1);
      const api = group(b, 'api', 9, 1, 2, K.v2);
      b.draw(true);
      let i = 0;
      w.every(
        1400,
        () => {
          const toApi = i % 3 === 2;
          const svc = toApi ? 'api' : 'shop';
          const pods = toApi ? api : shop;
          chain(
            w,
            ['user', 'lb', 'ing', svc, pods[i % 2] ?? svc],
            toApi ? K.v2 : K.v1,
            toApi ? 'GET /api/panier' : 'GET /',
          );
          i++;
        },
        500,
      );
    },

    gateway(w) {
      const b = board(w);
      let weight = 10;
      const draw = (): void => {
        b.put(
          comp('user', -16, -3, K.client, 'internet'),
          comp('gw', -8, -3, COL.purple, 'Gateway public', { fs: 8.5, label: 'équipe plateforme' }),
          comp('route', -1, -3, COL.yellow, 'HTTPRoute shop', { fs: 8.5, label: 'équipe produit' }),
          comp('v1', 6, -7, K.v1, 'shop-v1', {
            fs: 9,
            badge: `poids ${100 - weight}`,
            badgeFill: '#fff',
          }),
          comp('v2', 6, 1, K.v2, 'shop-v2', { fs: 9, badge: `poids ${weight}`, badgeFill: '#fff' }),
        )
          .wire(wire('user', 'gw'), wire('gw', 'route'), wire('route', 'v1'), wire('route', 'v2'))
          .draw();
      };
      draw();
      b.draw(true);
      const hits = { v1: 0, v2: 0 };
      w.every(
        500,
        () => {
          const v2 = Math.random() * 100 < weight;
          chain(w, ['user', 'gw', 'route', v2 ? 'v2' : 'v1'], v2 ? K.v2 : K.v1, null, () => {
            if (v2) hits.v2++;
            else hits.v1++;
          });
        },
        300,
      );
      const set = (n: number) => (): void => {
        weight = n;
        hits.v1 = 0;
        hits.v2 = 0;
        draw();
      };
      w.controls([
        { label: '90 / 10', on: () => weight === 10, fn: set(10) },
        { label: '50 / 50', on: () => weight === 50, fn: set(50) },
        { label: '0 / 100', on: () => weight === 100, fn: set(100) },
      ]);
      w.watch([
        [
          'v2',
          'Trafic vers v2',
          () => {
            const t = hits.v1 + hits.v2;
            return t ? Math.round((hits.v2 / t) * 100) + ' %' : '—';
          },
        ],
      ]);
    },
  },
});
