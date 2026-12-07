/*
 * Outils partagés par les scènes : clés et couleurs, murmur2, encodages (JSON, Avro),
 * et la simulation de groupe de consumers (leçons consommation et protocole de groupe).
 */
import { COL, INK } from '@zenika-visual-training/engine/iso';
import type { LinkSpec, Seg, Spec, Target } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';

/* ---------- clés de message ---------- */
export const KEYC = {
  alice: '#f2a65a',
  bob: '#e6c14f',
  chloe: '#7cc46b',
  dan: '#c98a6b',
  emma: '#5cc2b5',
  farid: '#a3b35a',
  gina: '#a78bdb',
  hugo: '#6aa9e9',
  nora: '#ef8fa6',
} as const;
export type Key = keyof typeof KEYC;
export const NULLC = '#cfc8b8';
export const keyColor = (k: string | null | undefined): string =>
  typeof k === 'string' && k in KEYC ? KEYC[k as Key] : NULLC;
/** Élément au hasard d'une liste non vide. */
export function pick<T>(a: readonly T[]): T {
  const v = a[Math.floor(Math.random() * a.length)];
  if (v === undefined) throw new Error('pick : liste vide');
  return v;
}
/** Élément d'indice i, en bouclant (liste non vide). */
export function cycle<T>(a: readonly T[], i: number): T {
  const v = a[((i % a.length) + a.length) % a.length];
  if (v === undefined) throw new Error('cycle : liste vide');
  return v;
}
export const MUTED = '#6c665a';
export const PURPLE_D = '#6b4fb8';
export const ORANGE_D = '#c46a1c';

/* ---------- octets ---------- */
export type Bytes = readonly number[] | Uint8Array;
export const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
export const hex = (b: Bytes): string[] => Array.from(b, (x) => x.toString(16).padStart(2, '0'));
export const pad20 = (n: number): string => String(n).padStart(20, '0');

/** murmur2 identique à org.apache.kafka.common.utils.Utils.murmur2 */
export function murmur2(b: Bytes): number {
  const at = (i: number): number => (b[i] ?? 0) & 255;
  const len = b.length,
    m = 0x5bd1e995,
    l4 = len >> 2;
  let h = 0x9747b28c ^ len;
  for (let i = 0; i < l4; i++) {
    const j = i * 4;
    let k = at(j) | (at(j + 1) << 8) | (at(j + 2) << 16) | (at(j + 3) << 24);
    k = Math.imul(k, m);
    k ^= k >>> 24;
    k = Math.imul(k, m);
    h = Math.imul(h, m);
    h ^= k;
  }
  const x = l4 << 2,
    rest = len - x;
  if (rest >= 3) h ^= at(x + 2) << 16;
  if (rest >= 2) h ^= at(x + 1) << 8;
  if (rest >= 1) {
    h ^= at(x);
    h = Math.imul(h, m);
  }
  h ^= h >>> 13;
  h = Math.imul(h, m);
  h ^= h >>> 15;
  return h | 0;
}
/** Partition choisie par le partitioner par défaut pour une clé. */
export const partOf = (key: string, n: number): number => (murmur2(enc(key)) & 0x7fffffff) % n;

/* Avro binaire : zigzag + varint */
export const zz = (n: number): number => ((n << 1) ^ (n >> 31)) >>> 0;
export function varint(n: number): number[] {
  const o: number[] = [];
  let v = n >>> 0;
  while (v > 0x7f) {
    o.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  o.push(v);
  return o;
}
export const avroStr = (s: string): number[] => {
  const b = enc(s);
  return [...varint(zz(b.length)), ...b];
};
export function avroDouble(d: number): number[] {
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, d, true);
  return Array.from({ length: 8 }, (_, i) => dv.getUint8(i));
}
export interface Order {
  id: number;
  client: string;
  total: number;
}
export const avroOrder = (o: Order, id = 7): number[] => [
  0,
  0,
  0,
  0,
  id,
  ...varint(zz(o.id)),
  ...avroStr(o.client),
  ...avroDouble(o.total),
];
export const jsonOrder = (o: Order): number[] =>
  Array.from(enc(JSON.stringify({ id: o.id, client: o.client, total: o.total })));
const PRICES = [19.9, 42.5, 7.25, 120, 64.9] as const;
export const orderFor = (key: string | null, off: number): Order => ({
  id: 40 + off,
  client: key ?? 'anonyme',
  total: cycle(PRICES, off),
});

/** Octets en lignes de texte riche ; avec avro, magic byte en rouge et id de schéma en violet. */
export function hexLines(
  bytes: Bytes,
  per: number,
  o: { avro?: boolean; max?: number } = {},
): Seg[][] {
  const h = hex(bytes),
    lines: Seg[][] = [];
  for (let i = 0; i < h.length && lines.length < (o.max ?? 99); i += per) {
    lines.push(
      h.slice(i, i + per).map((x, j): Seg => {
        const idx = i + j;
        const col = o.avro ? (idx === 0 ? COL.red : idx < 5 ? PURPLE_D : INK) : INK;
        return [x + ' ', col, Boolean(o.avro) && idx < 5];
      }),
    );
  }
  if (o.max && h.length > o.max * per) lines.at(-1)?.push(['…', MUTED]);
  return lines;
}

/* ======================================================================
   Groupe de consumers
   ====================================================================== */
export type Protocol = 'simple' | 'eager' | 'coop' | 'consumer';

export interface GroupConfig {
  id: string;
  name: string;
  consumers: number;
  /** Préfixe du nom des membres (consumer-1, instance-1…). */
  cname?: string;
  /** Offset de départ de chaque partition. */
  startAt?: number;
  /** Centre du groupe en y (par défaut : aligné sur le topic). */
  cy?: number;
  /** Temps de traitement propre à ce groupe, en ms. */
  proc?: number;
}
export interface GroupSimConfig {
  groups: readonly GroupConfig[];
  parts?: number;
  keys?: readonly Key[];
  protocol?: Protocol;
  /** Intervalle de production, en ms (0 : pas de production). */
  rate?: number;
  /** Temps de traitement d’un poll, en ms, éventuellement lu à chaque lot. */
  proc?: number | (() => number);
  maxPoll?: number;
  showFetch?: boolean;
  commit?: boolean;
  commitEvery?: number;
  heartbeats?: boolean;
  hbEvery?: number;
  sessionTimeout?: number;
  maxPollInterval?: number;
  /** Nombre maximum de consumers par groupe. */
  max?: number;
  prefill?: number;
  /** Affiche le coordinateur même en mode simple. */
  coord?: boolean;
  isStatic?: () => boolean;
}
export interface Consumer {
  id: string;
  name: string;
  alive: boolean;
  parts: number[];
  busy: boolean;
  processed: number;
  /** Tourniquet sur les partitions assignées. */
  rr: number;
  excluded?: boolean;
  slow?: boolean;
  inSlow?: boolean;
  downText?: string | null;
}
export interface Group {
  readonly id: string;
  readonly name: string;
  readonly cname: string;
  readonly short: string;
  readonly color: string;
  readonly fill: string;
  readonly pad: string;
  readonly cy: number;
  readonly proc: number | undefined;
  cons: Consumer[];
  /** Position de lecture, offset committé, dernier offset déjà traité, fetch en cours : par partition. */
  pos: number[];
  com: number[];
  seen: number[];
  inflight: boolean[];
  reproc: number;
  n: number;
  epoch: number;
  rb: boolean;
  rbCount: number;
  consumed: number;
  leader: string | null;
  again: string | null;
}
export interface GroupSim {
  readonly proto: Protocol;
  readonly groups: readonly Group[];
  readonly produced: number;
  produce(key: Key): void;
  /** Groupe d'indice i (le premier par défaut). */
  group(i?: number): Group;
  add(gid?: string): void;
  remove(gid?: string): void;
  crash(gid?: string): void;
  restart(gid?: string): void;
  slow(gid?: string): void;
  lag(g: Group): number;
  lagAt(g: Group, partition: number): number;
  members(g: Group): Consumer[];
  draw(fit?: boolean): void;
}

type Plan = Map<Consumer, number[]>;
const PY = (p: number): number => p * 2.1;
const GROUP_COLORS = [
  [COL.greenD, COL.green, '#e2efd8'],
  ['#4f86d6', COL.blue, '#dde8f5'],
] as const;
const at = (a: readonly number[], i: number): number => a[i] ?? 0;

export function groupSim(w: World, cfg: GroupSimConfig): GroupSim {
  const N = cfg.parts ?? 4,
    lid = (p: number): string => 'p' + p;
  const keys: readonly Key[] = cfg.keys ?? ['nora', 'alice', 'bob', 'hugo', 'chloe'];
  const proto = cfg.protocol ?? 'simple';
  const showCoord = Boolean(cfg.coord) || proto !== 'simple' || Boolean(cfg.commit);
  const topicMid = PY(N - 1) / 2 + 0.55;
  const groups: Group[] = [];
  let produced = 0;
  let CID = 0;

  /* ---- décor ---- */
  const members = (g: Group): Consumer[] => g.cons.filter((c) => c.alive && !c.excluded);
  const consY = (g: Group, i: number): number => {
    const sp = groups.length > 1 ? 1.9 : 2.05,
      n = g.cons.length;
    return g.cy - ((n - 1) * sp) / 2 - 0.75 + i * sp;
  };
  const stateOf = (g: Group, c: Consumer): string => {
    if (!c.alive) return c.downText ?? 'arrêté';
    if (c.excluded) return 'exclu du groupe';
    if (!c.parts.length) return g.rb && proto === 'eager' ? 'attend le plan…' : 'inactif';
    return c.parts.map((p) => 'P' + p).join(' ');
  };
  const lagOf = (g: Group, p: number): number => w.end(lid(p)) - at(g.pos, p);
  const logLabel = (p: number): string => {
    const g = groups[0];
    return groups.length === 1 && g ? `P${p} · lag ${lagOf(g, p)}` : 'P' + p;
  };
  const entities = (): Spec[] => {
    const E: Spec[] = [];
    E.push({
      id: 'prod',
      type: 'block',
      icon: 'send',
      x: -4.6,
      y: topicMid - 1,
      color: COL.orange,
      label: 'producer',
      dot: COL.orange,
    });
    E.push({
      id: 'pad-topic',
      type: 'pad',
      x: -0.6,
      y: -0.8,
      w: 9.9,
      d: PY(N - 1) + 2.7,
      label: `topic commandes · ${N} partitions`,
      labelAt: 'back',
    });
    for (let p = 0; p < N; p++)
      E.push({
        id: lid(p),
        type: 'log',
        x: 0,
        y: PY(p),
        cells: 9,
        label: logLabel(p),
        delay: p * 0.06,
      });
    if (showCoord)
      E.push({
        // le coordinateur n'est pas une machine à part : c'est un rôle tenu par un broker
        id: 'coord',
        type: 'server',
        x: 11.7,
        y: -5.2,
        name: 'B2',
        color: COL.yellow,
        label: 'broker 2 · coordinateur du groupe',
      });
    for (const g of groups) {
      const n = Math.max(1, g.cons.length),
        y0 = consY(g, 0) - 0.7,
        y1 = consY(g, n - 1) + 1.5 + 0.7;
      E.push({
        id: 'pad-' + g.id,
        type: 'pad',
        x: 10.8,
        y: y0,
        w: 4.1,
        d: y1 - y0,
        color: g.pad,
        label: 'group.id = ' + g.name,
        labelAt: 'back',
      });
      g.cons.forEach((c, i) => {
        const lead = g.leader === c.id && (proto === 'eager' || proto === 'coop');
        const active = c.alive && !c.excluded && c.parts.length > 0;
        E.push({
          id: c.id,
          type: 'block',
          icon: 'inbox',
          x: 11.5,
          y: consY(g, i),
          w: 2.4,
          d: 1.5,
          h: 1.1,
          color: active ? g.fill : COL.grey,
          down: !c.alive,
          label: `${c.name} · ${stateOf(g, c)}`,
          labelAt: 'right',
          dot: active ? g.color : null,
          badge: lead ? 'leader' : null,
          badgeFill: COL.yellow,
          labelFill: c.excluded || !c.alive ? COL.pink : '#fff',
        });
      });
    }
    return E;
  };
  const links = (): LinkSpec[] => {
    const K: LinkSpec[] = [];
    for (const g of groups)
      for (const c of g.cons)
        if (c.alive && !c.excluded)
          for (const p of c.parts)
            K.push({
              id: `e_${g.id}_${p}`,
              from: lid(p),
              fromAt: 'e',
              to: c.id,
              toAt: [0, 0.75],
              via: 'direct',
              flow: true,
              color: g.color,
            });
    return K;
  };
  const showLag = (p: number): void => {
    w.set(lid(p), { label: logLabel(p) });
  };
  const draw = (fit = false): void => {
    w.scene(entities(), links(), { fit });
  };
  const markers = (p: number): void => {
    groups.forEach((g, gi) => {
      if (cfg.commit)
        w.cursor(lid(p), g.id + '_c', { off: at(g.com, p), color: g.color, hollow: true, row: gi });
      w.cursor(lid(p), g.id, {
        off: at(g.pos, p),
        color: g.color,
        row: gi,
        label: groups.length > 1 ? g.short : null,
        lcolor: g.color,
      });
    });
  };
  const markersAll = (): void => {
    for (let p = 0; p < N; p++) markers(p);
  };
  const refresh = (fit = false): void => {
    draw(fit);
    markersAll();
  };

  /* ---- assignations ---- */
  const emptyPlan = (m: Consumer[]): Plan => new Map(m.map((c) => [c, []]));
  function planRange(g: Group): Plan {
    const m = members(g),
      plan = emptyPlan(m);
    if (!m.length) return plan;
    const per = Math.floor(N / m.length),
      extra = N % m.length;
    let p = 0;
    m.forEach((c, i) => {
      const k = per + (i < extra ? 1 : 0);
      for (let j = 0; j < k; j++) plan.get(c)?.push(p++);
    });
    return plan;
  }
  function planSticky(g: Group): Plan {
    const m = members(g),
      plan = emptyPlan(m);
    if (!m.length) return plan;
    const base = Math.floor(N / m.length),
      extra = N % m.length;
    const sorted = [...m].sort((a, b) => b.parts.length - a.parts.length);
    const quota = new Map<Consumer, number>(sorted.map((c, i) => [c, base + (i < extra ? 1 : 0)]));
    const room = (c: Consumer): boolean => (plan.get(c)?.length ?? 0) < (quota.get(c) ?? 0);
    const owned = new Set<number>();
    for (const c of sorted)
      for (const p of c.parts)
        if (room(c)) {
          plan.get(c)?.push(p);
          owned.add(p);
        }
    for (let p = 0; p < N; p++)
      if (!owned.has(p)) {
        const c = m.find(room) ?? m[0];
        if (c) plan.get(c)?.push(p);
      }
    plan.forEach((v) => v.sort((a, b) => a - b));
    return plan;
  }
  const applyPlan = (g: Group, plan: Plan): void => {
    const before = new Map<number, Consumer>();
    for (const c of g.cons) for (const p of c.parts) before.set(p, c);
    for (const c of g.cons) c.parts = [];
    plan.forEach((ps, c) => {
      c.parts = [...ps];
    });
    g.epoch++;
    if (cfg.commit)
      for (let p = 0; p < N; p++) {
        const owner = g.cons.find((c) => c.parts.includes(p));
        if (!owner || before.get(p) !== owner || proto === 'eager') g.pos[p] = at(g.com, p);
      }
  };

  /* ---- rebalance ---- */
  function rebalance(g: Group, why: string): void {
    if (proto === 'simple') {
      applyPlan(g, planRange(g));
      refresh(true);
      return;
    }
    if (g.rb) {
      g.again = why;
      return;
    }
    g.rb = true;
    g.rbCount++;
    if (proto === 'consumer') {
      rebalanceKip848(g, why);
      return;
    }
    const coop = proto === 'coop';
    w.flash('coord', (coop ? 'rebalance coopératif : ' : 'rebalance : ') + why, COL.pink, {
      ms: 2400,
    });
    const target = coop ? planSticky(g) : planRange(g);
    for (const c of g.cons) {
      if (coop) {
        const keep = target.get(c) ?? [];
        c.parts = c.parts.filter((p) => keep.includes(p));
      } else c.parts = [];
    }
    refresh(true);
    members(g).forEach((c, i) => {
      w.after(i * 90, () => {
        w.fly(c.id, 'coord', { kind: 'req', text: 'join', color: g.fill, dur: 0.65, pop: false });
      });
    });
    w.after(1050, () => {
      const ms = members(g);
      const first = ms[0];
      if (!first) {
        finish(g);
        return;
      }
      if (!ms.some((c) => c.id === g.leader)) g.leader = first.id;
      const leader = g.leader ?? first.id;
      draw();
      w.fly('coord', leader, {
        text: 'membres',
        color: '#fff',
        dur: 0.65,
        onDrop: () => {
          finish(g);
        },
        onArrive: () => {
          w.flash(
            leader,
            'calcule le plan (' + (coop ? 'CooperativeSticky' : 'Range') + ')',
            COL.yellow,
            { ms: 1200 },
          );
          w.after(900, () => {
            w.fly(leader, 'coord', {
              text: 'plan',
              color: COL.yellow,
              dur: 0.65,
              onDrop: () => {
                finish(g);
              },
              onArrive: () => {
                const plan = coop ? planSticky(g) : planRange(g);
                const ms2 = members(g);
                let n = ms2.length;
                if (!n) {
                  finish(g);
                  return;
                }
                const one = (): void => {
                  if (--n === 0) {
                    applyPlan(g, plan);
                    finish(g);
                  }
                };
                for (const c of ms2)
                  w.fly('coord', c.id, {
                    text: 'sync',
                    color: COL.yellow,
                    dur: 0.6,
                    onDrop: one,
                    onArrive: one,
                  });
              },
            });
          });
        },
      });
    });
  }
  function rebalanceKip848(g: Group, why: string): void {
    w.flash('coord', 'heartbeat : ' + why, COL.pink, { ms: 2000 });
    w.after(700, () => {
      const plan = planSticky(g);
      w.flash('coord', "le coordinateur calcule l'assignation", COL.yellow, { ms: 1700, dy: 80 });
      const revoke: [Consumer, number][] = [],
        assign: [Consumer, number][] = [];
      for (const c of g.cons) {
        const nw = plan.get(c) ?? [];
        for (const p of c.parts) if (!nw.includes(p)) revoke.push([c, p]);
      }
      plan.forEach((ps, c) => {
        for (const p of ps) if (!c.parts.includes(p)) assign.push([c, p]);
      });
      let pending = revoke.length;
      const doAssign = (): void => {
        let left = assign.length;
        if (!left) {
          finish(g);
          return;
        }
        const one = (): void => {
          if (--left === 0) finish(g);
        };
        assign.forEach(([c, p], i) => {
          w.after(i * 120, () => {
            w.fly('coord', c.id, {
              text: '+P' + p,
              color: COL.green,
              dur: 0.65,
              onDrop: one,
              onArrive: () => {
                if (c.alive && !c.excluded && !c.parts.includes(p)) {
                  c.parts.push(p);
                  c.parts.sort((a, b) => a - b);
                  if (cfg.commit) g.pos[p] = at(g.com, p);
                }
                refresh();
                one();
              },
            });
          });
        });
      };
      const revoked = (): void => {
        if (--pending === 0) doAssign();
      };
      w.after(500, () => {
        if (!pending) {
          doAssign();
          return;
        }
        for (const [c, p] of revoke) {
          if (!c.alive || c.excluded) {
            c.parts = c.parts.filter((x) => x !== p);
            refresh();
            revoked();
            continue;
          }
          w.fly('coord', c.id, {
            text: '−P' + p,
            color: COL.pink,
            dur: 0.65,
            onDrop: revoked,
            onArrive: () => {
              c.parts = c.parts.filter((x) => x !== p);
              refresh();
              w.fly(c.id, 'coord', {
                kind: 'req',
                color: '#d9d2c3',
                dur: 0.5,
                pop: false,
                onDrop: revoked,
                onArrive: revoked,
              });
            },
          });
        }
      });
    });
  }
  function finish(g: Group): void {
    g.rb = false;
    g.epoch++;
    refresh(true);
    const why = g.again;
    if (why) {
      g.again = null;
      w.after(300, () => {
        rebalance(g, why);
      });
    }
  }

  /* ---- membres ---- */
  const newCons = (g: Group): Consumer => {
    const n = ++g.n;
    return {
      id: `${g.id}_c${++CID}`,
      name: `${g.cname}-${n}`,
      alive: true,
      parts: [],
      busy: false,
      processed: 0,
      rr: 0,
    };
  };
  cfg.groups.forEach((gc, gi) => {
    const [color, fill, pad] = gi % 2 ? GROUP_COLORS[1] : GROUP_COLORS[0];
    const start = gc.startAt ?? 2;
    const g: Group = {
      id: gc.id,
      name: gc.name,
      cname: gc.cname ?? 'consumer',
      short: gc.name.charAt(0).toUpperCase(),
      color,
      fill,
      pad,
      cy: gc.cy ?? (cfg.groups.length > 1 ? topicMid + (gi ? 3.4 : -3.4) : topicMid),
      proc: gc.proc,
      cons: [],
      pos: Array<number>(N).fill(start),
      com: Array<number>(N).fill(start),
      seen: Array<number>(N).fill(start),
      inflight: Array<boolean>(N).fill(false),
      reproc: 0,
      n: 0,
      epoch: 0,
      rb: false,
      rbCount: 0,
      consumed: 0,
      leader: null,
      again: null,
    };
    groups.push(g);
    for (let i = 0; i < gc.consumers; i++) g.cons.push(newCons(g));
    g.leader = g.cons[0]?.id ?? null;
  });

  /* historique déjà présent dans les partitions */
  draw(true);
  for (let p = 0; p < N; p++) {
    const ks = keys.filter((k) => partOf(k, N) === p);
    if (!ks.length) ks.push(cycle(keys, p));
    w.fill(
      lid(p),
      Array.from({ length: cfg.prefill ?? 4 }, (_, i) => {
        const k = cycle(ks, i);
        return { color: keyColor(k), key: k };
      }),
    );
  }
  for (const g of groups)
    applyPlan(g, proto === 'eager' || proto === 'simple' ? planRange(g) : planSticky(g));
  refresh(true);

  const group = (i = 0): Group => {
    const g = groups[i];
    if (!g) throw new Error(`groupSim : pas de groupe d'indice ${i}`);
    return g;
  };
  const G = (gid?: string): Group => groups.find((g) => g.id === gid) ?? group(0);

  const sim: GroupSim = {
    proto,
    groups,
    get produced() {
      return produced;
    },
    produce(key) {
      const p = partOf(key, N);
      const color = keyColor(key);
      const target: Target = { log: lid(p) };
      w.pulse('prod');
      w.fly('prod', target, {
        color,
        dur: 0.6,
        onArrive: () => {
          w.append(lid(p), { color, key });
          produced++;
          markers(p);
          showLag(p);
        },
      });
    },
    group,
    add(gid) {
      const g = G(gid);
      if (g.cons.length >= (cfg.max ?? 6)) {
        w.flash('prod', 'maximum atteint pour la démo', '#fff');
        return;
      }
      const c = newCons(g);
      g.cons.push(c);
      refresh(true);
      w.flash(c.id, 'nouveau membre', COL.green, { ms: 1400 });
      rebalance(g, c.name + ' rejoint');
    },
    remove(gid) {
      const g = G(gid),
        c = [...g.cons].reverse().find((x) => x.alive);
      if (!c || members(g).length <= 1) return;
      g.cons = g.cons.filter((x) => x !== c);
      refresh(true);
      rebalance(g, c.name + ' quitte le groupe');
    },
    crash(gid) {
      const g = G(gid),
        c = g.cons.find((x) => x.alive && x.parts.length);
      if (!c) return;
      c.alive = false;
      c.busy = false;
      c.downText = 'crash';
      draw();
      w.burst(c.id, 'fail');
      w.flash(c.id, 'crash !', COL.pink);
      w.after(cfg.sessionTimeout ?? 2600, () => {
        if (c.alive) return;
        w.flash('coord', `session.timeout.ms : ${c.name} exclu`, COL.pink, { ms: 2200 });
        g.cons = g.cons.filter((x) => x !== c);
        refresh(true);
        rebalance(g, c.name + ' absent');
      });
    },
    restart(gid) {
      const g = G(gid),
        c = g.cons.find((x) => x.alive && x.parts.length);
      if (!c) return;
      if (cfg.isStatic?.()) {
        c.alive = false;
        c.busy = false;
        c.downText = 'redémarre…';
        draw();
        w.flash(c.id, 'redémarrage (même group.instance.id)', COL.yellow);
        w.after(2000, () => {
          c.alive = true;
          c.downText = null;
          draw();
          w.flash(c.id, 'de retour : mêmes partitions, pas de rebalance', COL.green, { ms: 2600 });
        });
        return;
      }
      w.flash(c.id, 'arrêt propre : LeaveGroup', COL.yellow);
      const idx = g.cons.indexOf(c);
      g.cons = g.cons.filter((x) => x !== c);
      refresh(true);
      rebalance(g, c.name + ' quitte');
      w.after(2800, () => {
        const nc = newCons(g);
        nc.name = c.name;
        g.n--;
        g.cons.splice(idx, 0, nc);
        refresh(true);
        rebalance(g, nc.name + ' revient');
      });
    },
    slow(gid) {
      const g = G(gid),
        c = g.cons.find((x) => x.alive && x.parts.length && !x.excluded);
      if (!c) return;
      c.slow = true;
      w.flash(c.id, 'traitement très long…', COL.yellow, { ms: 2000 });
    },
    lagAt: lagOf,
    lag(g) {
      let lag = 0;
      for (let p = 0; p < N; p++) lag += lagOf(g, p);
      return lag;
    },
    members,
    draw,
  };

  /* ---- production ---- */
  if (cfg.rate) w.every(cfg.rate, () => sim.produce(pick(keys)), 300);

  /* ---- consommation ---- */
  function fetch(g: Group, c: Consumer, p: number): void {
    const from = at(g.pos, p),
      n = Math.min(cfg.maxPoll ?? 2, w.end(lid(p)) - from),
      rec = w.rec(lid(p), from);
    if (!rec || n <= 0) return;
    c.busy = true;
    g.inflight[p] = true;
    const ep = g.epoch,
      link = `e_${g.id}_${p}`;
    const done = (): void => {
      g.inflight[p] = false;
      c.busy = false;
    };
    const resp = (): void => {
      w.send(link, {
        back: false,
        color: rec.color ?? COL.orange,
        text: n > 1 ? '×' + n : null,
        dur: 0.55,
        onDrop: done,
        onArrive: () => {
          g.inflight[p] = false;
          if (!c.alive || c.excluded || (ep !== g.epoch && proto === 'eager')) {
            c.busy = false;
            return;
          }
          g.pos[p] = Math.max(at(g.pos, p), from + n);
          const seenUpTo = at(g.seen, p);
          if (from < seenUpTo) {
            const r = Math.min(n, seenUpTo - from),
              s = r > 1 ? 's' : '';
            g.reproc += r;
            w.flash(c.id, `retraite ${r} message${s} déjà traité${s}`, COL.pink, { ms: 1400 });
          }
          g.seen[p] = Math.max(seenUpTo, from + n);
          c.processed += n;
          g.consumed += n;
          markers(p);
          showLag(p);
          w.pulse(c.id);
          const proc = g.proc ?? cfg.proc ?? 800;
          const procMs = c.slow
            ? (cfg.maxPollInterval ?? 3000) + 2500
            : typeof proc === 'function'
              ? proc()
              : proc;
          if (c.slow) {
            c.slow = false;
            c.inSlow = true;
            w.after(cfg.maxPollInterval ?? 3000, () => {
              if (!c.alive || !c.inSlow) return;
              w.flash('coord', `max.poll.interval.ms dépassé : ${c.name} exclu`, COL.pink, {
                ms: 2400,
              });
              c.excluded = true;
              draw();
              rebalance(g, c.name + ' trop lent');
            });
          }
          w.after(procMs, () => {
            c.busy = false;
            if (!c.inSlow) return;
            c.inSlow = false;
            if (c.excluded) {
              w.flash(c.id, 'poll() à nouveau : rejoint le groupe', COL.green, { ms: 2000 });
              c.excluded = false;
              c.parts = [];
              draw();
              rebalance(g, c.name + ' revient');
            }
          });
        },
      });
    };
    if (cfg.showFetch)
      w.send(link, {
        back: true,
        kind: 'req',
        color: '#fff',
        text: `fetch P${p} @${from}`,
        fs: 9,
        dur: 0.55,
        pop: false,
        onDrop: done,
        onArrive: resp,
      });
    else resp();
  }
  w.every(
    100,
    () => {
      for (const g of groups) {
        if (g.rb && proto === 'eager') continue;
        for (const c of g.cons) {
          if (!c.alive || c.busy || c.excluded || !c.parts.length) continue;
          for (let k = 0; k < c.parts.length; k++) {
            const p = cycle(c.parts, c.rr + k);
            if (g.inflight[p] || at(g.pos, p) >= w.end(lid(p))) continue;
            c.rr = (c.rr + k + 1) % c.parts.length;
            fetch(g, c, p);
            break;
          }
        }
      }
    },
    0,
  );

  /* ---- commit des offsets ---- */
  if (cfg.commit)
    w.every(
      cfg.commitEvery ?? 1800,
      () => {
        for (const g of groups)
          for (const c of g.cons) {
            if (!c.alive || c.excluded || !c.parts.length) continue;
            const snap = c.parts.map((p) => [p, at(g.pos, p)] as const),
              ep = g.epoch;
            w.fly(c.id, 'coord', {
              color: COL.gold,
              text: 'commit',
              dur: 0.7,
              onArrive: () => {
                if (ep !== g.epoch) {
                  w.flash('coord', 'commit refusé : génération périmée', COL.pink, { ms: 1400 });
                  return;
                }
                for (const [p, o] of snap) g.com[p] = Math.max(at(g.com, p), o);
                markersAll();
              },
            });
          }
      },
      900,
    );

  /* ---- heartbeats ---- */
  if (cfg.heartbeats)
    w.every(
      cfg.hbEvery ?? 1100,
      () => {
        for (const g of groups)
          g.cons.forEach((c, i) => {
            if (c.alive)
              w.after(i * 90, () => {
                w.fly(c.id, 'coord', {
                  kind: 'req',
                  color: '#d9d2c3',
                  dur: 0.6,
                  pop: false,
                  lift: 30,
                });
              });
          });
      },
      400,
    );

  return sim;
}
