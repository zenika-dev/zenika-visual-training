/*
 * Simulation d'un petit cluster Kubernetes, partagée par les scènes :
 * un control plane (api-server, etcd, scheduler, controller-manager), trois nœuds avec leur kubelet,
 * et des pods qui passent par Pending → Scheduled → ContainerCreating → Running.
 *
 * Tout passe par l'api-server, comme dans un vrai cluster : les autres composants ne se parlent pas.
 */
import { COL, KEYS } from '@en-mouvement/engine/iso';
import type { Loop, World } from '@en-mouvement/engine/world';
import type { CardSpec, LinkSpec, RichLine, Spec } from '@en-mouvement/engine/types';

export type NodeId = 'n1' | 'n2' | 'n3';
export const NODES: readonly NodeId[] = ['n1', 'n2', 'n3'];
export const nodeName = (n: NodeId): string => 'node-' + n.slice(1);

export type Phase = 'Pending' | 'Scheduled' | 'ContainerCreating' | 'Running' | 'Lost';
export interface Pod {
  id: string;
  name: string;
  color: string;
  node: NodeId | null;
  slot: number;
  phase: Phase;
}

export const MUTED = '#6c665a';
export const COMP = {
  api: COL.blue,
  etcd: COL.green,
  scheduler: COL.purple,
  cm: COL.yellow,
  kubelet: COL.orange,
  kubectl: '#ffffff',
} as const;

/** Couleur d'un pod selon sa position dans la palette des messages. */
export const podColor = (i: number): string => KEYS[i % KEYS.length] ?? COL.orange;

const SLOTS = 4;
const NODE_STEP = 7.2;
const NODE_WIDTH = 5.6;
const nodeX = (n: NodeId): number => -9 + NODES.indexOf(n) * NODE_STEP;
const slotXY = (n: NodeId, slot: number): { x: number; y: number } => ({
  x: nodeX(n) + 2.55 + (slot % 2) * 1.4,
  y: 0.75 + Math.floor(slot / 2) * 1.5,
});
/** Pods en attente : alignés devant le scheduler, sur le control plane. */
const pendingXY = (i: number): { x: number; y: number } => ({ x: -7.6 + i * 1.25, y: -6.9 });

export interface ClusterOptions {
  /** Afficher le control plane (api-server, etcd, scheduler, controller-manager). */
  controlPlane?: boolean;
  /** Afficher le poste de l'utilisateur avec kubectl. */
  kubectl?: boolean;
  /** Afficher les kubelets et leurs liens avec l'api-server. */
  nodeComponents?: boolean;
  /** Libellé d'un nœud (« machine » quand il n'y a pas encore de Kubernetes). */
  nodeLabel?: (n: NodeId) => string;
  /** Afficher la carte d'état des pods. */
  statusCard?: boolean;
}

export interface Cluster {
  pods: Pod[];
  down: Set<NodeId>;
  notReady: Set<NodeId>;
  draw(fit?: boolean): void;
  ready(n: NodeId): boolean;
  running(): number;
  /** Pose un pod directement sur un nœud, déjà Running (état initial d'une étape). */
  place(name: string, color: string, n: NodeId): Pod | null;
  /** Crée un pod Pending, sans nœud. */
  addPending(name: string, color: string): Pod;
  /** Le nœud Ready le moins chargé qui a encore une place, ou null. */
  pickNode(): NodeId | null;
  /** Le scheduler place le pod : api-server → scheduler → api-server (binding). */
  schedule(pod: Pod, then?: () => void): void;
  /** Le kubelet du nœud démarre le pod et remonte son état. */
  start(pod: Pod, then?: () => void): void;
  /** Création complète : écriture dans etcd, placement, démarrage. */
  create(name: string, color: string, then?: () => void): Pod;
  killNode(n: NodeId): void;
  /**
   * Remet le nœud en service. Par défaut il revient vide (ses pods ont été remplacés ailleurs) ;
   * avec `relaunch`, ses conteneurs repartent sur place, comme quand un humain les relance.
   */
  restartNode(n: NodeId, relaunch?: boolean): void;
  /** Les kubelets envoient régulièrement un battement de cœur à l'api-server. */
  heartbeats(ms?: number): Loop;
}

export function cluster(w: World, o: ClusterOptions = {}): Cluster {
  const cp = o.controlPlane ?? true;
  const nodeComponents = o.nodeComponents ?? cp;
  const label = o.nodeLabel ?? nodeName;
  let seq = 0;

  const st: Cluster = {
    pods: [],
    down: new Set(),
    notReady: new Set(),
    draw,
    ready: (n) => !st.down.has(n) && !st.notReady.has(n),
    running: () => st.pods.filter((p) => p.phase === 'Running').length,
    place,
    addPending,
    pickNode,
    schedule,
    start,
    create,
    killNode,
    restartNode,
    heartbeats,
  };

  function freeSlot(n: NodeId): number | null {
    const used = new Set(st.pods.filter((p) => p.node === n).map((p) => p.slot));
    for (let s = 0; s < SLOTS; s++) if (!used.has(s)) return s;
    return null;
  }

  function podSpec(p: Pod, i: number): Spec {
    const at = p.node && p.phase !== 'Pending' ? slotXY(p.node, p.slot) : pendingXY(i);
    const lost = p.phase === 'Lost';
    return {
      id: p.id,
      type: 'block',
      x: at.x,
      y: at.y,
      w: 1,
      d: 1,
      h: p.phase === 'Running' || lost ? 0.85 : 0.5,
      color: p.color,
      down: lost || (p.node !== null && st.down.has(p.node)),
      dim: p.phase === 'Pending' || p.phase === 'Scheduled',
      depth: 1,
    };
  }

  function nodeSpecs(n: NodeId): Spec[] {
    const x = nodeX(n),
      down = st.down.has(n),
      notReady = st.notReady.has(n);
    const pad: Spec = {
      id: 'pad-' + n,
      type: 'pad',
      x,
      y: 0,
      w: NODE_WIDTH,
      d: 4,
      color: down ? '#e4e4e8' : '#f1f1f4',
      dashed: down,
      label: label(n),
      labelAt: 'front',
      badge: nodeComponents ? (notReady ? 'NotReady' : down ? null : 'Ready') : null,
      badgeFill: notReady ? COL.pink : COL.green,
    };
    if (!nodeComponents) return [pad];
    return [
      pad,
      {
        id: 'kl-' + n,
        type: 'block',
        x: x + 0.35,
        y: 0.6,
        w: 1.7,
        d: 2.8,
        h: 0.9,
        color: COMP.kubelet,
        name: 'kubelet',
        icon: 'cpu',
        fs: 9,
        down,
      },
    ];
  }

  function cpSpecs(): Spec[] {
    if (!cp) return [];
    return [
      {
        id: 'pad-cp',
        type: 'pad',
        x: -9,
        y: -12.2,
        w: 2 * NODE_STEP + NODE_WIDTH,
        d: 6.3,
        color: '#eceaf6',
        label: 'control plane',
        labelAt: 'front',
      },
      {
        id: 'sched',
        type: 'block',
        x: -8.2,
        y: -11.4,
        w: 2.6,
        d: 2,
        h: 1.1,
        color: COMP.scheduler,
        name: 'scheduler',
        icon: 'grid',
        fs: 9,
      },
      {
        id: 'api',
        type: 'server',
        x: -1.6,
        y: -11.6,
        color: COMP.api,
        label: 'kube-apiserver',
      },
      {
        id: 'etcd',
        type: 'cyl',
        x: 4.6,
        y: -10.6,
        r: 1.05,
        h: 1.5,
        bands: 2,
        color: COMP.etcd,
        name: 'etcd',
        icon: 'database',
        fs: 10,
      },
      {
        id: 'cm',
        type: 'block',
        x: 8,
        y: -11.4,
        w: 2.6,
        d: 2,
        h: 1.1,
        color: COMP.cm,
        icon: 'sync',
        label: 'controller-manager',
      },
    ];
  }

  function statusCard(): CardSpec | null {
    if (!(o.statusCard ?? false)) return null;
    const tone = (p: Pod): string =>
      p.phase === 'Running' ? COL.greenD : p.phase === 'Lost' ? COL.red : MUTED;
    const lines: RichLine[] = st.pods.length
      ? st.pods.slice(-7).map((p): RichLine => [
          [p.name.padEnd(8), p.color === '#fff' ? MUTED : '#1d1b18', true],
          [p.phase.padEnd(18), tone(p), true],
          [p.node && p.phase !== 'Pending' ? nodeName(p.node) : '—', MUTED],
        ])
      : [[['aucun pod', MUTED]]];
    return {
      id: 'status',
      type: 'card',
      x: 14.4,
      y: 2,
      dx: 30,
      dy: -40,
      w: 300,
      h: 34 + lines.length * 17,
      title: 'kubectl get pods',
      lines,
      lh: 17,
      fs: 11,
    };
  }

  function links(): LinkSpec[] {
    const out: LinkSpec[] = [];
    if (!cp) return out;
    out.push(
      { id: 'l-sched', from: 'sched', to: 'api', via: 'direct' },
      { id: 'l-etcd', from: 'api', to: 'etcd', via: 'direct' },
      { id: 'l-cm', from: 'api', to: 'cm', via: 'direct' },
    );
    if (o.kubectl ?? false)
      out.push({ id: 'l-kubectl', from: 'kubectl', to: 'api', via: 'direct' });
    if (nodeComponents)
      for (const n of NODES)
        out.push({ id: 'l-' + n, from: 'api', to: 'kl-' + n, via: 'direct', cut: st.down.has(n) });
    return out;
  }

  function draw(fit = false): void {
    const pending = st.pods.filter((p) => p.phase === 'Pending');
    w.scene(
      [
        ...cpSpecs(),
        (o.kubectl ?? false) && {
          id: 'kubectl',
          type: 'block',
          x: -15.5,
          y: -4.5,
          w: 2.2,
          d: 1.6,
          h: 1,
          color: COMP.kubectl,
          icon: 'terminal',
          label: 'kubectl',
        },
        ...NODES.flatMap(nodeSpecs),
        ...st.pods.map((p) => podSpec(p, pending.indexOf(p))),
        statusCard(),
      ],
      links(),
      { fit },
    );
  }

  function place(name: string, color: string, n: NodeId): Pod | null {
    const slot = freeSlot(n);
    if (slot === null) return null;
    const pod: Pod = { id: 'pod-' + seq++, name, color, node: n, slot, phase: 'Running' };
    st.pods.push(pod);
    return pod;
  }

  function addPending(name: string, color: string): Pod {
    const pod: Pod = { id: 'pod-' + seq++, name, color, node: null, slot: 0, phase: 'Pending' };
    st.pods.push(pod);
    draw();
    return pod;
  }

  function pickNode(): NodeId | null {
    const load = (n: NodeId): number => st.pods.filter((p) => p.node === n).length;
    const candidates = NODES.filter((n) => st.ready(n) && freeSlot(n) !== null);
    return [...candidates].sort((a, b) => load(a) - load(b))[0] ?? null;
  }

  function schedule(pod: Pod, then?: () => void): void {
    w.fly('api', 'sched', {
      kind: 'req',
      color: pod.color,
      text: pod.name + ' à placer',
      dur: 0.7,
      lift: 30,
    });
    w.after(900, () => {
      const n = pickNode();
      if (!n) {
        w.flash('sched', 'aucun nœud disponible : le pod reste Pending', COL.pink, { ms: 2200 });
        return;
      }
      const slot = freeSlot(n);
      if (slot === null) return;
      // la place est réservée dès la décision, pour que deux pods simultanés ne la prennent pas
      pod.node = n;
      pod.slot = slot;
      w.pulse('sched');
      w.fly('sched', 'api', {
        kind: 'req',
        color: COMP.scheduler,
        text: 'binding → ' + nodeName(n),
        dur: 0.7,
        lift: 30,
        onArrive: () => {
          pod.phase = 'Scheduled';
          draw();
          then?.();
        },
      });
    });
  }

  function start(pod: Pod, then?: () => void): void {
    const n = pod.node;
    if (!n) return;
    w.fly('api', 'kl-' + n, {
      kind: 'req',
      color: pod.color,
      text: 'lance ' + pod.name,
      dur: 0.9,
      onArrive: () => {
        if (st.down.has(n)) return;
        pod.phase = 'ContainerCreating';
        draw();
        w.pulse('kl-' + n);
        w.after(900, () => {
          if (st.down.has(n) || pod.phase !== 'ContainerCreating') return;
          pod.phase = 'Running';
          draw();
          w.burst(pod.id, 'ok', COL.green);
          w.fly('kl-' + n, 'api', {
            kind: 'ack',
            color: COL.green,
            text: pod.name + ' Running',
            dur: 0.9,
            onArrive: () => then?.(),
          });
        });
      },
    });
  }

  function create(name: string, color: string, then?: () => void): Pod {
    const pod = addPending(name, color);
    w.fly('api', 'etcd', {
      kind: 'req',
      color,
      text: 'enregistre ' + name,
      dur: 0.6,
      onArrive: () => {
        w.pulse('etcd');
        schedule(pod, () => {
          start(pod, then);
        });
      },
    });
    return pod;
  }

  function killNode(n: NodeId): void {
    if (st.down.has(n)) return;
    st.down.add(n);
    for (const p of st.pods) if (p.node === n && p.phase !== 'Lost') p.phase = 'Lost';
    w.burst('pad-' + n, 'fail');
    w.flash('pad-' + n, nodeName(n) + ' ne répond plus', COL.pink, { ms: 2200 });
    draw();
  }

  function restartNode(n: NodeId, relaunch = false): void {
    if (!st.down.has(n)) return;
    st.down.delete(n);
    st.notReady.delete(n);
    const lost = (p: Pod): boolean => p.node === n && p.phase === 'Lost';
    if (relaunch) {
      for (const p of st.pods) if (lost(p)) p.phase = 'Running';
    } else {
      // le nœud revient vide : ses anciens pods ont été remplacés ailleurs
      st.pods = st.pods.filter((p) => !lost(p));
    }
    w.flash('pad-' + n, nodeName(n) + ' de nouveau Ready', COL.green, { ms: 2000 });
    draw();
  }

  function heartbeats(ms = 2200): Loop {
    return w.every(
      ms,
      () => {
        NODES.forEach((n, i) => {
          w.after(i * 160, () => {
            if (st.down.has(n))
              w.fly('kl-' + n, 'api', {
                kind: 'req',
                color: '#d9d2c3',
                failAt: 0.25,
                dur: 0.8,
                pop: false,
              });
            else w.fly('kl-' + n, 'api', { kind: 'req', color: '#d9d2c3', dur: 0.8, pop: false });
          });
        });
      },
      600,
    );
  }

  return st;
}
