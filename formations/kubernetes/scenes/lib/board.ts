/*
 * Boîte à outils des scènes Kubernetes :
 * - des constructeurs d'entités (pod, bloc, plateforme, carte, manifeste YAML…) ;
 * - un « plateau » qui garde la liste des entités et des liens d'une étape et la redessine ;
 * - des nœuds avec des emplacements de pods, pour toutes les scènes qui placent des pods ;
 * - du trafic : des requêtes qui passent par un Service et sont réparties sur des pods.
 */
import { COL, KEYS } from '@zenika-visual-training/engine/iso';
import type { Loop, World } from '@zenika-visual-training/engine/world';
import type {
  BlockShape,
  BlockSpec,
  CardSpec,
  CylSpec,
  IconName,
  LinkSpec,
  LogSpec,
  PadSpec,
  RichLine,
  ServerSpec,
  Spec,
  SpecPatch,
} from '@zenika-visual-training/engine/types';

export const INKC = '#1d1b18';
export const MUTED = '#6c665a';
/** Couleurs des objets Kubernetes, les mêmes dans toutes les scènes. */
export const K = {
  pod: COL.orange,
  svc: COL.blue,
  ctrl: COL.yellow,
  api: COL.blue,
  store: COL.green,
  cfg: COL.purple,
  secret: COL.pink,
  node: '#f1f1f4',
  client: '#ffffff',
  v1: '#7c86e9',
  v2: '#6fcf7f',
  v3: '#eb8581',
  ok: COL.greenD,
  bad: COL.red,
  req: '#f2b153',
  probe: '#d9d2c3',
} as const;

/** Couleur d'un pod selon son rang. */
export const tint = (i: number): string => KEYS[i % KEYS.length] ?? COL.orange;

type Opt<T> = Partial<Omit<T, 'id' | 'type' | 'x' | 'y'>>;

/* ---------- entités ---------- */
/*
 * Pictogramme d'un composant d'après son nom : « api-server » → serveur, « Secret » → clé…
 * Le premier motif qui correspond l'emporte ; une scène peut toujours imposer le sien (`icon`).
 */
const GUESS: readonly (readonly [RegExp, IconName])[] = [
  [/\$_/, 'terminal'],
  [/attaqu|pirate|danger/, 'alert'],
  [/attend|init/, 'hourglass'],
  [/upload/, 'bucket'],
  [/loki|r[ée]plique|replica/, 'database'],
  [/shipper/, 'bolt'],
  [/\bcsi\b/, 'disk'],
  [/\beso\b/, 'gear'],
  [/binding|\brole\b/, 'lock'],
  [/authent/, 'shield'],
  [/regist/, 'box'],
  [/[ée]quipe/, 'users'],
  [/^dev$/, 'user'],
  [/producer|producteur|shop/, 'app'],
  [/internet|monde/, 'cloud'],
  [/migration/, 'layers'],
  [/cron/, 'clock'],
  [/s3|bucket|objet/, 'bucket'],
  [/etcd|\bdb\b|base|postgres|\bpg\b|mysql|redis/, 'database'],
  [/pvc|\bpv\b|volume|disque|stockage|storage/, 'disk'],
  [/secret/, 'key'],
  [/config/, 'file'],
  [/rbac|policy|kyverno|quota|security|admission|authz|authn|valid|mutation|sch[ée]ma/, 'shield'],
  [/serviceaccount|token/, 'lock'],
  [/ingress|gateway|\blb\b|load ?balancer|route/, 'route'],
  [/service|svc|dns|proxy|-rw|-ro|bootstrap/, 'globe'],
  [/api/, 'server'],
  [/scheduler/, 'grid'],
  [/kubelet|n[œo]e?ud|node/, 'cpu'],
  [/kubectl|terminal|apply/, 'terminal'],
  [/helm/, 'helm'],
  [/\bgit\b/, 'git'],
  [/hpa|vpa|autoscal|keda|scal/, 'scale'],
  [/metric|prometheus|recommender/, 'chart'],
  [/kafka|topic|broker|queue|file de/, 'queue'],
  [/op[ée]rat|cruise|entity/, 'gear'],
  [/\bci\b|pipeline|event|trigger|updater|image/, 'bolt'],
  [/cloud|fournisseur/, 'cloud'],
  [/utilisateurs|users|consumers|clients/, 'users'],
  [/client|utilisateur|user|d[ée]veloppeur|revue|alice/, 'user'],
  [
    /contr[ôo]l|replicaset|deployment|daemonset|statefulset|\bjob\b|flux|argo|kustomize|agent|source|sync/,
    'sync',
  ],
  [/pod|conteneur|container|sidecar/, 'box'],
  [/app|web|front|api|application|connect/, 'app'],
];
export function guessIcon(name: string): IconName | undefined {
  const n = name.toLowerCase();
  return GUESS.find(([re]) => re.test(n))?.[1];
}

/** Un bloc ; s'il porte un nom, il reçoit le pictogramme qui lui correspond (voir `guessIcon`). */
export const block = (id: string, x: number, y: number, o: Opt<BlockSpec> = {}): BlockSpec => {
  const icon = o.icon ?? (o.name ? guessIcon(o.name) : undefined);
  return { id, type: 'block', x, y, ...(icon ? { icon } : {}), ...o };
};
/** Silhouettes des workloads, à l'échelle d'un emplacement de pod. */
export const WORKLOAD = {
  web: { icon: 'app', w: 1.28, d: 0.9, h: 0.65, color: K.v1 },
  api: { shape: 'hexagon', icon: 'code', w: 0.95, d: 0.95, h: 1.25, color: K.v2 },
  worker: { shape: 'octagon', icon: 'gear', w: 1.05, d: 1.24, h: 1, color: COL.gold },
  cache: { shape: 'capsule', icon: 'memory', w: 1.28, d: 1.05, h: 0.45, color: COL.purple },
  db: { shape: 'cylinder', icon: 'database', w: 1.18, d: 1.18, h: 0.95, color: K.v3 },
  app: { icon: 'box', w: 1.16, d: 1, h: 0.85, color: K.pod },
  proxy: { icon: 'route', w: 0.95, d: 1.24, h: 0.7, color: COL.purple },
  logs: { icon: 'send', w: 1.1, d: 0.95, h: 0.95, color: COL.purple },
  wait: { icon: 'hourglass', w: 0.9, d: 0.9, h: 1.15, color: COL.yellow },
  migration: { icon: 'layers', w: 1.24, d: 1, h: 0.65, color: COL.yellow },
  broker: { icon: 'queue', w: 1.12, d: 1.12, h: 1.1, color: COL.blue },
  dns: { icon: 'globe', w: 1, d: 1, h: 0.9, color: COL.green },
} as const satisfies Record<
  string,
  { icon: IconName; w: number; d: number; h: number; color: string; shape?: BlockShape }
>;

type Workload = keyof typeof WORKLOAD;

const WORKLOAD_NAMES: readonly (readonly [RegExp, Workload])[] = [
  [/\b(?:log-shipper|fluent-bit)\b/, 'logs'],
  [/\b(?:attend-db|wait-for)\b/, 'wait'],
  [/\bmigrations?\b/, 'migration'],
  [/\b(?:proxy|envoy)\b/, 'proxy'],
  [/\b(?:dns|coredns)\b/, 'dns'],
  [/\b(?:web|front|frontend|nginx|shop|boutique)\b/, 'web'],
  [/\b(?:api|back|backend)\b/, 'api'],
  [/\b(?:worker|consumer|consommateur|batch|import|backup|job)\b/, 'worker'],
  [/\b(?:cache|redis|memcached)\b/, 'cache'],
  [/\b(?:db|pg|postgres|postgresql|mysql)\b/, 'db'],
  [/\b(?:broker|kafka)\b/, 'broker'],
  [/\b(?:app|application)\b/, 'app'],
];
function workloadOf(name: string | null | undefined): Workload | undefined {
  const normalized = name?.toLowerCase();
  return normalized ? WORKLOAD_NAMES.find(([pattern]) => pattern.test(normalized))?.[1] : undefined;
}

type PodOptions = Opt<BlockSpec> & { workload?: Workload; scale?: number };

/** Un pod garde le pictogramme de son workload, même quand sa couleur code une version ou un état. */
export const pod = (
  id: string,
  x: number,
  y: number,
  color: string,
  { workload, scale = 1, ...options }: PodOptions = {},
): BlockSpec => {
  const role = workload ?? workloadOf(options.name) ?? workloadOf(options.label) ?? workloadOf(id);
  const look = role ? WORKLOAD[role] : { w: 1, d: 1, h: 0.85 };
  return block(id, x, y, {
    w: look.w * scale,
    d: look.d * scale,
    h: look.h * scale,
    ...('shape' in look ? { shape: look.shape } : {}),
    ...(role ? { icon: WORKLOAD[role].icon, iconFill: WORKLOAD[role].color } : {}),
    color,
    ...options,
  });
};

/** Un conteneur visible à l'intérieur d'un pod, avec une plaque pour son nom. */
export const container = (
  id: string,
  x: number,
  y: number,
  color: string,
  name: string,
  options: PodOptions = {},
): BlockSpec => pod(id, x, y, color, { name, scale: 1.8, ...options });

/** Un composant (contrôleur, Service, client…) : bloc plat et large, avec pictogramme et nom. */
export const comp = (
  id: string,
  x: number,
  y: number,
  color: string,
  name: string,
  o: Opt<BlockSpec> = {},
): BlockSpec => block(id, x, y, { w: 2.4, d: 1.8, h: 0.9, color, name, fs: 9.5, ...o });
export const pad = (
  id: string,
  x: number,
  y: number,
  w: number,
  d: number,
  label: string | null,
  o: Opt<PadSpec> = {},
): PadSpec => ({ id, type: 'pad', x, y, w, d, label, labelAt: 'front', ...o });
export const cyl = (id: string, x: number, y: number, o: Opt<CylSpec> = {}): CylSpec => {
  const icon = o.icon ?? (o.name ? guessIcon(o.name) : undefined) ?? 'database';
  return { id, type: 'cyl', x, y, r: 0.9, h: 1.2, bands: 2, color: K.store, icon, ...o };
};
export const server = (id: string, x: number, y: number, o: Opt<ServerSpec> = {}): ServerSpec => ({
  id,
  type: 'server',
  x,
  y,
  ...o,
});
export const log = (
  id: string,
  x: number,
  y: number,
  cells: number,
  o: Opt<LogSpec> = {},
): LogSpec => ({
  id,
  type: 'log',
  x,
  y,
  cells,
  ...o,
});
/** Carte de texte ; sa hauteur suit le nombre de lignes. */
export const card = (
  id: string,
  x: number,
  y: number,
  title: string,
  lines: readonly RichLine[],
  o: Opt<CardSpec> = {},
): CardSpec => {
  const lh = o.lh ?? 16;
  return {
    id,
    type: 'card',
    x,
    y,
    w: 250,
    h: 30 + (title ? 14 : 0) + lines.length * lh,
    title,
    lines,
    fs: 11,
    lh,
    ...o,
  };
};

/** Colore un extrait YAML : clés en bleu, commentaires en gris. */
export function yaml(src: string): RichLine[] {
  return src
    .replace(/^\n/, '')
    .trimEnd()
    .split('\n')
    .map((line): RichLine => {
      if (/^\s*#/.test(line)) return [[line, MUTED]];
      const m = /^(\s*(?:- )?)([\w./-]+:)(.*)$/.exec(line);
      if (!m) return line;
      return [m[1] ?? '', [m[2] ?? '', '#4a55c9', true], m[3] ?? ''];
    });
}
/** Carte « manifeste » : un extrait YAML titré. */
export const manifest = (
  id: string,
  x: number,
  y: number,
  title: string,
  src: string,
  o: Opt<CardSpec> = {},
): CardSpec => card(id, x, y, title, yaml(src), { w: 230, fs: 10.5, lh: 15, ...o });

/* ---------- plateau ---------- */
export interface Board {
  /** Ajoute ou remplace des entités (sans redessiner). */
  put(...specs: readonly (Spec | null | false | undefined)[]): Board;
  /** Retire des entités. */
  del(...ids: readonly string[]): Board;
  /** Modifie une entité. */
  patch(id: string, p: SpecPatch): Board;
  has(id: string): boolean;
  /** Ajoute ou remplace des liens. */
  wire(...links: readonly (LinkSpec | null | false | undefined)[]): Board;
  unwire(...ids: readonly string[]): Board;
  /** Redessine tout (avec cadrage si `fit`). */
  draw(fit?: boolean): void;
}

/**
 * Entités produites par `Fleet.specs()`. Chaque appel en donne l'état complet : le plateau
 * retire alors celles qui n'y figurent plus (pod supprimé, nœud retiré), sinon elles restent
 * affichées après leur disparition.
 */
const fleetSpecs = new WeakSet<Spec>();

export function board(w: World): Board {
  const specs = new Map<string, Spec>();
  const links = new Map<string, LinkSpec>();
  const b: Board = {
    put(...list) {
      const incoming = list.filter((s): s is Spec => !!s);
      if (incoming.some((s) => fleetSpecs.has(s))) {
        const ids = new Set(incoming.map((s) => s.id));
        for (const [id, s] of specs) if (fleetSpecs.has(s) && !ids.has(id)) specs.delete(id);
      }
      for (const s of incoming) specs.set(s.id, s);
      return b;
    },
    del(...ids) {
      for (const id of ids) specs.delete(id);
      return b;
    },
    patch(id, p) {
      const s = specs.get(id);
      if (s) {
        const next = Object.assign({}, s, p);
        if (fleetSpecs.has(s)) fleetSpecs.add(next);
        specs.set(id, next);
      }
      return b;
    },
    has: (id) => specs.has(id),
    wire(...list) {
      for (const l of list) if (l) links.set(l.id, l);
      return b;
    },
    unwire(...ids) {
      for (const id of ids) links.delete(id);
      return b;
    },
    draw(fit = false) {
      w.scene([...specs.values()], [...links.values()], { fit });
    },
  };
  return b;
}

/** Lien direct entre deux entités. */
export const wire = (
  from: string,
  to: string,
  o: Partial<Omit<LinkSpec, 'from' | 'to'>> = {},
): LinkSpec => ({
  id: `${from}>${to}`,
  from,
  to,
  via: 'direct',
  ...o,
});

/* ---------- nœuds et emplacements ---------- */
export interface NodeLayout {
  id: string;
  name: string;
  x: number;
  y: number;
  /** Nombre d'emplacements de pods. */
  slots: number;
}
/** Une rangée de nœuds, de gauche à droite à l'écran (axe x). */
export function nodeRow(
  names: readonly string[],
  o: { x?: number; y?: number; gap?: number; slots?: number } = {},
): NodeLayout[] {
  const slots = o.slots ?? 4;
  return names.map((name, i) => ({
    id: 'node-' + i,
    name,
    x: (o.x ?? 0) + i * (o.gap ?? 6.4),
    y: o.y ?? 0,
    slots,
  }));
}
/** Largeur d'un nœud selon son nombre d'emplacements (2 par rangée). */
const nodeW = 4.6;
export const nodeDepth = (n: NodeLayout): number => 1.2 + Math.ceil(n.slots / 2) * 1.5;
export const nodePad = (n: NodeLayout, o: Opt<PadSpec> = {}): PadSpec =>
  pad(n.id, n.x, n.y, nodeW, nodeDepth(n), n.name, { color: K.node, ...o });
/** Position du pod dans l'emplacement `slot` d'un nœud. */
export const slotAt = (n: NodeLayout, slot: number): { x: number; y: number } => ({
  x: n.x + 0.9 + (slot % 2) * 1.6,
  y: n.y + 0.6 + Math.floor(slot / 2) * 1.5,
});

/* ---------- pods posés sur des nœuds ---------- */
export interface PodState {
  id: string;
  name: string;
  color: string;
  node: string | null;
  slot: number;
  /** Texte de pastille (version, classe QoS…). */
  badge?: string | null;
  badgeFill?: string;
  ready: boolean;
  down?: boolean;
  /** Données propres à une scène. */
  tag?: string;
}

export interface Fleet {
  nodes: NodeLayout[];
  pods: PodState[];
  /** Nœuds arrêtés ou cordonnés (indisponibles pour de nouveaux pods). */
  off: Set<string>;
  freeSlot(node: string): number | null;
  /** Pose un pod sur un nœud (ou sur le premier qui a de la place). */
  add(name: string, color: string, node?: string | null, o?: Partial<PodState>): PodState | null;
  remove(id: string): void;
  find(id: string): PodState | undefined;
  byNode(node: string): PodState[];
  /** Le nœud disponible le moins chargé. */
  leastLoaded(filter?: (n: NodeLayout) => boolean): NodeLayout | null;
  /** Les entités à dessiner : plateformes des nœuds et pods. */
  specs(o?: {
    nodePatch?: (n: NodeLayout) => Opt<PadSpec>;
    podPatch?: (p: PodState) => Opt<BlockSpec>;
  }): Spec[];
}

let fleetSeq = 0;
export function fleet(nodes: NodeLayout[]): Fleet {
  const f: Fleet = {
    nodes,
    pods: [],
    off: new Set(),
    freeSlot(node) {
      const n = nodes.find((x) => x.id === node);
      if (!n) return null;
      const used = new Set(f.pods.filter((p) => p.node === node).map((p) => p.slot));
      for (let s = 0; s < n.slots; s++) if (!used.has(s)) return s;
      return null;
    },
    add(name, color, node, o = {}) {
      const target = node === undefined ? (f.leastLoaded()?.id ?? null) : node;
      const slot = target ? f.freeSlot(target) : 0;
      if (target && slot === null) return null;
      const p: PodState = {
        id: 'p' + fleetSeq++,
        name,
        color,
        node: target,
        slot: slot ?? 0,
        ready: true,
        ...o,
      };
      f.pods.push(p);
      return p;
    },
    remove(id) {
      f.pods = f.pods.filter((p) => p.id !== id);
    },
    find: (id) => f.pods.find((p) => p.id === id),
    byNode: (node) => f.pods.filter((p) => p.node === node),
    leastLoaded(filter) {
      const free = nodes.filter(
        (n) => !f.off.has(n.id) && f.freeSlot(n.id) !== null && (filter?.(n) ?? true),
      );
      return [...free].sort((a, b) => f.byNode(a.id).length - f.byNode(b.id).length)[0] ?? null;
    },
    specs(o = {}) {
      const out: Spec[] = nodes.map((n) =>
        nodePad(n, {
          dashed: f.off.has(n.id),
          ...o.nodePatch?.(n),
        }),
      );
      for (const p of f.pods) {
        const n = nodes.find((x) => x.id === p.node);
        if (!n) continue;
        const at = slotAt(n, p.slot);
        const workload = workloadOf(p.tag) ?? workloadOf(p.name);
        out.push(
          pod(p.id, at.x, at.y, p.color, {
            ...(workload ? { workload } : {}),
            badge: p.badge ?? null,
            badgeFill: p.badgeFill ?? '#fff',
            down: p.down ?? false,
            dim: !p.ready,
            ...o.podPatch?.(p),
          }),
        );
      }
      for (const s of out) fleetSpecs.add(s);
      return out;
    },
  };
  return f;
}

/* ---------- trafic ---------- */
export interface TrafficOptions {
  /** Intervalle entre deux requêtes, en ms. */
  ms?: number;
  color?: string;
  /** Passage par un Service (ou un Ingress) avant les pods. */
  via?: string;
  /** Appelé à chaque requête arrivée sur un pod ; renvoie false si le pod échoue. */
  onHit?: (target: string) => boolean | void;
  /** Appelé quand aucune cible n'est disponible. */
  onMiss?: () => void;
  dur?: number;
}
export interface Traffic {
  loop: Loop;
  ok: number;
  ko: number;
}
/** Des requêtes régulières de `from` vers les cibles, réparties tour à tour. */
export function traffic(
  w: World,
  from: string,
  targets: () => readonly string[],
  o: TrafficOptions = {},
): Traffic {
  let i = 0;
  const t: Traffic = { loop: w.every(o.ms ?? 900, tick, 400), ok: 0, ko: 0 };
  const dur = o.dur ?? 0.7;
  const color = o.color ?? K.req;
  function hit(to: string): void {
    w.fly(o.via ?? from, to, {
      kind: 'req',
      color,
      dur,
      pop: false,
      onArrive: () => {
        if (o.onHit?.(to) === false) {
          t.ko++;
          w.burst(to, 'fail');
        } else t.ok++;
      },
    });
  }
  function tick(): void {
    const list = targets();
    const to = list.length ? list[i++ % list.length] : undefined;
    if (o.via) {
      w.fly(from, o.via, {
        kind: 'req',
        color,
        dur,
        pop: false,
        onArrive: () => {
          if (to && w.has(to)) hit(to);
          else {
            t.ko++;
            w.burst(o.via ?? from, 'fail');
            o.onMiss?.();
          }
        },
      });
    } else if (to) hit(to);
    else {
      t.ko++;
      o.onMiss?.();
    }
  }
  return t;
}

/** Pourcentage de réussite d'un trafic, avec un ton. */
export const successRate = (t: Traffic): readonly [string, '' | 'good' | 'warn' | 'bad'] => {
  const total = t.ok + t.ko;
  if (!total) return ['—', ''];
  const r = Math.round((t.ok / total) * 100);
  return [r + ' %', r >= 99 ? 'good' : r >= 90 ? 'warn' : 'bad'];
};

/** Une séquence d'actions espacées dans le temps : [délai depuis l'action précédente, action]. */
export function script(w: World, steps: readonly (readonly [number, () => void])[]): void {
  let t = 0;
  for (const [dt, fn] of steps) {
    t += dt;
    w.after(t, fn);
  }
}
