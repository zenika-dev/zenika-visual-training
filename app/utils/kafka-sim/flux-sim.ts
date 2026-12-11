/*
 * Simulation « Flux » animée par le moteur des scènes : producers, topic, consumer groups.
 * Même décor et mêmes gestes que la leçon sur les groupes (groupSim dans kit.ts) : bulles lancées
 * en arc, log qui avance à chaque arrivée, curseurs de position et de commit, coordinateur.
 * Les réglages sont relus en direct dans la configuration ; `sync()` applique les changements
 * de topologie (partitions, groupes, consumers, producers) pendant que la simulation tourne.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import type { LinkSpec, NewRec, Spec } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import {
  NULLC,
  cycle,
  enc,
  murmur2,
  partOf,
  pick,
  type Key,
} from '~~/formations/kafka/scenes/lib/kit';
import type { AssignmentStrategy, FluxConfig, FluxGroupConfig, SimLogger } from './types';

const KEY_NAMES: readonly Key[] = [
  'alice',
  'bob',
  'chloe',
  'dan',
  'emma',
  'farid',
  'gina',
  'hugo',
  'nora',
];
const HOT_KEY: Key = 'nora';
const CELLS = 12;
const MAX_POLL = 3;
const COORD = 'coord';
const GROUP_COLORS = [
  [COL.greenD, COL.green, '#e2efd8'],
  ['#4f86d6', COL.blue, '#dde8f5'],
  ['#7a5bd0', COL.purple, '#ebe5fb'],
] as const;

type Mode = 'eager' | 'coop' | 'consumer';
type Health = 'ok' | 'slow' | 'frozen';
type Plan = Map<Member, number[]>;

interface Member {
  readonly id: string;
  name: string;
  alive: boolean;
  /** Membre du groupe aux yeux du coordinateur (faux après exclusion ou session expirée). */
  inGroup: boolean;
  excluded: boolean;
  health: Health;
  parts: number[];
  busy: boolean;
  rr: number;
  lastPoll: number;
  crashedAt: number | null;
}

interface Group {
  readonly id: string;
  readonly conf: FluxGroupConfig;
  readonly color: string;
  readonly fill: string;
  readonly pad: string;
  members: Member[];
  /** Position de lecture, offset committé, déjà livré, déjà traité, fetch en cours : par partition. */
  pos: number[];
  com: number[];
  seen: number[];
  done: number[];
  inflight: boolean[];
  epoch: number;
  rb: boolean;
  again: string | null;
  leader: string | null;
  n: number;
  mode: string;
  removed: boolean;
}

interface Pending {
  readonly messageId: number;
  readonly key: string | null;
  readonly color: string;
}

interface Producer {
  readonly id: string;
  readonly name: string;
  /** Lots en cours de remplissage, par partition, et date de leur premier message. */
  acc: Map<number, Pending[]>;
  first: Map<number, number>;
  inflight: number;
  sticky: number;
  rr: number;
  seq: number;
  /** Dernier numéro de lot posé, par partition (pour repérer les réordonnancements). */
  landed: Map<number, number>;
  /** Numéros de lots déjà écrits (pour repérer les doublons). */
  written: Set<number>;
  /** Partitions bloquées en attendant un renvoi idempotent. */
  blocked: Set<number>;
  removed: boolean;
}

export interface FluxStats {
  produced: number;
  consumed: number;
  duplicated: number;
  lost: number;
  reordered: number;
  rebalances: number;
  expired: number;
  compacted: number;
}

export interface FluxSim {
  readonly stats: FluxStats;
  /** Applique les changements de topologie de la configuration (partitions, groupes, consumers…). */
  sync(): void;
  /** Envoie un message, avec une clé choisie (null : sans clé) ou au hasard (undefined). */
  sendOne(key?: string | null): void;
  /** Consumer visé par les incidents : son nom, ou null s'il n'y en a pas. */
  selectedName(): string | null;
}

const at = (a: readonly number[], i: number): number => a[i] ?? 0;
const lid = (p: number): string => 'p' + p;

/** Couleur stable calculée sur toute la clé, indépendante de sa partition. */
export function colorOfKey(key: string | null): string {
  if (key === null) return NULLC;
  const hash = murmur2(enc(key)) >>> 0;
  const hue = (hash % 3600) / 10;
  const saturation = 0.55 + ((hash >>> 12) % 21) / 100;
  const lightness = 0.62 + ((hash >>> 20) % 13) / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const channel = (n: number): string => {
    const k = (n + hue / 30) % 12;
    const value = lightness - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * value)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

export function fluxSim(w: World, cfg: FluxConfig, log: SimLogger): FluxSim {
  const stats: FluxStats = {
    produced: 0,
    consumed: 0,
    duplicated: 0,
    lost: 0,
    reordered: 0,
    rebalances: 0,
    expired: 0,
    compacted: 0,
  };
  const groups: Group[] = [];
  const prods: Producer[] = [];
  /** Date d'écriture de chaque message, pour la rétention. */
  const born = new Map<string, number>();
  let N = 0;
  let CID = 0;
  let messageId = 0;
  let selected: Member | null = null;
  let idempotenceWarned = false;

  const say: SimLogger = log;

  /* ---------- décor ---------- */
  const rowGap = (): number => (groups.length <= 1 ? 2.2 : 1.8 + 0.4 * groups.length);
  const PY = (p: number): number => p * rowGap();
  const topicMid = (): number => PY(Math.max(0, N - 1)) / 2 + 0.55;
  const members = (g: Group): Member[] => g.members.filter((m) => m.inGroup && m.alive);
  const lagOf = (g: Group, p: number): number => Math.max(0, w.end(lid(p)) - at(g.pos, p));
  const groupLag = (g: Group): number => {
    let lag = 0;
    for (let p = 0; p < N; p++) lag += lagOf(g, p);
    return lag;
  };
  const SP = 1.9;
  const groupHeight = (g: Group): number => Math.max(1, g.members.length) * SP + 0.9;
  const groupTops = (): number[] => {
    const total = groups.reduce((s, g) => s + groupHeight(g), 0) + (groups.length - 1) * 1.1;
    let y = topicMid() - total / 2;
    return groups.map((g) => {
      const top = y;
      y += groupHeight(g) + 1.1;
      return top;
    });
  };
  const stateOf = (g: Group, m: Member): string => {
    if (!m.alive) return m.inGroup ? 'crash · garde ses partitions' : 'crash';
    if (m.excluded) return 'exclu du groupe';
    const tail = m.health === 'slow' ? ' · lent' : m.health === 'frozen' ? ' · bloqué' : '';
    if (!m.parts.length)
      return (g.rb && modeOf(g) === 'eager' ? 'attend le plan…' : 'inactif') + tail;
    return m.parts.map((p) => 'P' + p).join(' ') + tail;
  };
  const prodNote = (pr: Producer): string | null => {
    const queued = [...pr.acc.values()].reduce((s, l) => s + l.length, 0);
    const parts: string[] = [];
    if (queued) parts.push(`accumulateur : ${queued}`);
    if (pr.inflight) parts.push(`en vol : ${pr.inflight}/${cfg.producer.maxInFlight}`);
    return parts.length ? parts.join(' · ') : null;
  };
  const logLabel = (p: number): string => {
    const g = groups[0];
    return groups.length === 1 && g ? `P${p} · lag ${lagOf(g, p)}` : 'P' + p;
  };

  const entities = (): Spec[] => {
    const E: Spec[] = [];
    const mid = topicMid();
    prods.forEach((pr, i) => {
      E.push({
        id: pr.id,
        type: 'block',
        icon: 'send',
        x: -5.2,
        y: mid - 1 + (i - (prods.length - 1) / 2) * 2.8,
        color: COL.orange,
        label: `${pr.name} · acks=${cfg.producer.acks}`,
        dot: COL.orange,
        badge: cfg.producer.burstActive ? 'pic ×5' : null,
        badgeFill: COL.pink,
        note: prodNote(pr),
      });
    });
    E.push({
      id: 'pad-topic',
      type: 'pad',
      x: -0.6,
      y: -0.8,
      w: CELLS * 0.9 + 1.2,
      d: PY(Math.max(0, N - 1)) + 2.7,
      label: `topic commandes · ${N} partition${N > 1 ? 's' : ''} · ${cfg.topic.cleanupPolicy}`,
      labelAt: 'back',
    });
    for (let p = 0; p < N; p++)
      E.push({
        id: lid(p),
        type: 'log',
        x: 0,
        y: PY(p),
        cells: CELLS,
        keepFirst: true,
        seg: cfg.topic.segmentBytes,
        label: logLabel(p),
        delay: p * 0.05,
      });
    const tops = groupTops();
    const top = Math.min(...tops, mid - 2);
    E.push({
      id: COORD,
      type: 'server',
      x: 14.2,
      y: top - 4.4,
      name: 'B2',
      color: COL.yellow,
      label: 'broker 2 · coordinateur de groupe',
    });
    groups.forEach((g, gi) => {
      const y0 = tops[gi] ?? 0;
      E.push({
        id: 'pad-' + g.id,
        type: 'pad',
        x: 13.4,
        y: y0,
        w: 4.1,
        d: groupHeight(g),
        color: g.pad,
        label: `group.id = ${g.conf.id} · lag ${groupLag(g)}`,
        labelAt: 'back',
      });
      g.members.forEach((m, i) => {
        const mode = modeOf(g);
        const lead = g.leader === m.id && (mode === 'eager' || mode === 'coop');
        const active = m.alive && m.inGroup && m.parts.length > 0;
        const target = selected === m;
        E.push({
          id: m.id,
          type: 'block',
          icon: 'inbox',
          x: 14.1,
          y: y0 + 0.45 + i * SP,
          w: 2.4,
          d: 1.5,
          h: 1.1,
          color: active ? (m.health === 'ok' ? g.fill : COL.yellow) : COL.grey,
          down: !m.alive,
          label: `${m.name} · ${stateOf(g, m)}`,
          labelAt: 'right',
          dot: active ? g.color : null,
          badge: target ? '◎ ciblé' : lead ? 'leader' : null,
          badgeFill: target ? '#fff' : COL.yellow,
          labelFill: m.excluded || !m.alive ? COL.pink : '#fff',
        });
      });
    });
    return E;
  };
  const links = (): LinkSpec[] => {
    const K: LinkSpec[] = [];
    for (const g of groups)
      for (const m of g.members)
        if (m.alive && m.inGroup)
          for (const p of m.parts)
            K.push({
              id: `e_${g.id}_${p}`,
              from: lid(p),
              fromAt: 'e',
              to: m.id,
              toAt: [0, 0.75],
              via: 'direct',
              flow: true,
              color: g.color,
            });
    return K;
  };
  const draw = (fit = false): void => {
    w.scene(entities(), links(), { fit });
    w.onPick(
      [...prods.map((p) => p.id), ...groups.flatMap((g) => g.members.map((m) => m.id))],
      onPick,
    );
  };
  const markers = (p: number): void => {
    groups.forEach((g, gi) => {
      // à plusieurs groupes, les rappels « hors champ » complets se chevaucheraient
      const compact = groups.length > 1;
      w.cursor(lid(p), g.id + '_c', {
        off: at(g.com, p),
        color: g.color,
        hollow: true,
        row: gi,
        compact,
      });
      w.cursor(lid(p), g.id, {
        off: at(g.pos, p),
        color: g.color,
        row: gi,
        compact,
        label: groups.length > 1 ? g.conf.id.charAt(0).toUpperCase() : null,
        lcolor: g.color,
      });
    });
  };
  const markersAll = (): void => {
    for (let p = 0; p < N; p++) markers(p);
  };
  const showLag = (p: number): void => {
    w.set(lid(p), { label: logLabel(p) });
    for (const g of groups)
      w.set('pad-' + g.id, { label: `group.id = ${g.conf.id} · lag ${groupLag(g)}` });
  };
  const showProd = (pr: Producer): void => {
    w.set(pr.id, { note: prodNote(pr) });
  };
  const refresh = (fit = false): void => {
    draw(fit);
    markersAll();
  };

  /* ---------- assignations ---------- */
  function modeOf(g: Group): Mode {
    if (g.conf.protocol === 'consumer') return 'consumer';
    return g.conf.assignmentStrategy === 'cooperative-sticky' ? 'coop' : 'eager';
  }
  const emptyPlan = (m: readonly Member[]): Plan => new Map(m.map((c) => [c, []]));
  function planRange(m: readonly Member[]): Plan {
    const plan = emptyPlan(m);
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
  function planRoundRobin(m: readonly Member[]): Plan {
    const plan = emptyPlan(m);
    if (!m.length) return plan;
    for (let p = 0; p < N; p++) plan.get(cycle(m, p))?.push(p);
    return plan;
  }
  function planSticky(m: readonly Member[]): Plan {
    const plan = emptyPlan(m);
    if (!m.length) return plan;
    const base = Math.floor(N / m.length),
      extra = N % m.length;
    const sorted = [...m].sort((a, b) => b.parts.length - a.parts.length);
    const quota = new Map<Member, number>(sorted.map((c, i) => [c, base + (i < extra ? 1 : 0)]));
    const room = (c: Member): boolean => (plan.get(c)?.length ?? 0) < (quota.get(c) ?? 0);
    const owned = new Set<number>();
    for (const c of sorted)
      for (const p of c.parts)
        if (p < N && room(c) && !owned.has(p)) {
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
  const STRATEGY_NAME: Record<AssignmentStrategy, string> = {
    range: 'Range',
    'round-robin': 'RoundRobin',
    sticky: 'Sticky',
    'cooperative-sticky': 'CooperativeSticky',
  };
  function planFor(g: Group): Plan {
    const m = members(g);
    if (modeOf(g) === 'consumer') return planSticky(m);
    switch (g.conf.assignmentStrategy) {
      case 'range':
        return planRange(m);
      case 'round-robin':
        return planRoundRobin(m);
      default:
        return planSticky(m);
    }
  }
  const applyPlan = (g: Group, plan: Plan): void => {
    const before = new Map<number, Member>();
    for (const c of g.members) for (const p of c.parts) before.set(p, c);
    for (const c of g.members) c.parts = [];
    plan.forEach((ps, c) => {
      c.parts = [...ps];
    });
    g.epoch++;
    for (let p = 0; p < N; p++) {
      const owner = g.members.find((c) => c.parts.includes(p));
      // une partition qui change de main repart du dernier offset committé
      if (!owner || before.get(p) !== owner || modeOf(g) === 'eager') g.pos[p] = at(g.com, p);
    }
  };

  /* ---------- rebalance (mêmes échanges que la leçon sur les groupes) ---------- */
  function rebalance(g: Group, why: string): void {
    if (g.removed) return;
    if (g.rb) {
      g.again = why;
      return;
    }
    // les membres morts sortent au prochain plan
    for (const m of g.members) if (!m.alive && m.inGroup) m.inGroup = false;
    g.rb = true;
    stats.rebalances++;
    const mode = modeOf(g);
    if (mode === 'consumer') {
      say(
        'info',
        `Réassignation incrémentale · ${g.conf.id}`,
        `${why}. Protocole consumer (KIP-848) : le coordinateur calcule le plan, seules les partitions déplacées s'arrêtent.`,
      );
      rebalanceKip848(g, why);
      return;
    }
    const coop = mode === 'coop';
    say(
      coop ? 'info' : 'warn',
      coop ? `Rebalance coopératif · ${g.conf.id}` : `Rebalance stop-the-world · ${g.conf.id}`,
      `${why}. ${coop ? 'CooperativeSticky : les membres gardent les partitions qui ne bougent pas.' : `${STRATEGY_NAME[g.conf.assignmentStrategy]} (eager) : tout le groupe rend ses partitions et attend le nouveau plan.`}`,
    );
    w.flash(COORD, (coop ? 'rebalance coopératif : ' : 'rebalance : ') + why, COL.pink, {
      ms: 2400,
    });
    const target = planFor(g);
    for (const c of g.members) {
      if (coop) {
        const keep = target.get(c) ?? [];
        c.parts = c.parts.filter((p) => keep.includes(p));
      } else c.parts = [];
    }
    refresh();
    members(g).forEach((c, i) => {
      w.after(i * 90, () => {
        w.fly(c.id, COORD, { kind: 'req', text: 'join', color: g.fill, dur: 0.65, pop: false });
      });
    });
    w.after(1050, () => {
      const ms = members(g);
      const first = ms[0];
      if (!first || g.removed) {
        finish(g);
        return;
      }
      if (!ms.some((c) => c.id === g.leader)) g.leader = first.id;
      const leader = g.leader ?? first.id;
      draw();
      w.fly(COORD, leader, {
        text: 'membres',
        color: '#fff',
        dur: 0.65,
        onDrop: () => {
          finish(g);
        },
        onArrive: () => {
          w.flash(
            leader,
            `calcule le plan (${STRATEGY_NAME[g.conf.assignmentStrategy]})`,
            COL.yellow,
            {
              ms: 1200,
            },
          );
          w.after(900, () => {
            w.fly(leader, COORD, {
              text: 'plan',
              color: COL.yellow,
              dur: 0.65,
              onDrop: () => {
                finish(g);
              },
              onArrive: () => {
                const plan = planFor(g);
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
                  w.fly(COORD, c.id, {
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
    w.flash(COORD, 'heartbeat : ' + why, COL.pink, { ms: 2000 });
    w.after(700, () => {
      if (g.removed) return;
      const plan = planFor(g);
      w.flash(COORD, "le coordinateur calcule l'assignation", COL.yellow, { ms: 1700, dy: 80 });
      const revoke: [Member, number][] = [],
        assign: [Member, number][] = [];
      for (const c of g.members) {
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
            w.fly(COORD, c.id, {
              text: '+P' + p,
              color: COL.green,
              dur: 0.65,
              onDrop: one,
              onArrive: () => {
                if (c.alive && c.inGroup && p < N && !c.parts.includes(p)) {
                  c.parts.push(p);
                  c.parts.sort((a, b) => a - b);
                  g.pos[p] = at(g.com, p);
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
          if (!c.alive || !c.inGroup) {
            c.parts = c.parts.filter((x) => x !== p);
            refresh();
            revoked();
            continue;
          }
          w.fly(COORD, c.id, {
            text: '−P' + p,
            color: COL.pink,
            dur: 0.65,
            onDrop: revoked,
            onArrive: () => {
              c.parts = c.parts.filter((x) => x !== p);
              refresh();
              w.fly(c.id, COORD, {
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
    refresh();
    const why = g.again;
    if (why) {
      g.again = null;
      w.after(300, () => {
        rebalance(g, why);
      });
    }
  }

  /* ---------- groupes et membres ---------- */
  const logStart = (p: number): number => w.recs(lid(p))[0]?.off ?? w.end(lid(p));
  const startOffset = (conf: FluxGroupConfig, p: number): number =>
    conf.autoOffsetReset === 'latest' ? w.end(lid(p)) : logStart(p);
  const newMember = (g: Group): Member => ({
    id: `${g.id}_c${++CID}`,
    name: `${g.conf.id.slice(0, 14)}-${++g.n}`,
    alive: true,
    inGroup: true,
    excluded: false,
    health: 'ok',
    parts: [],
    busy: false,
    rr: 0,
    lastPoll: w.now(),
    crashedAt: null,
  });
  const usedSlot = (): number => {
    for (let s = 0; s < GROUP_COLORS.length; s++)
      if (!groups.some((g) => g.color === GROUP_COLORS[s]?.[0])) return s;
    return groups.length % GROUP_COLORS.length;
  };
  function createGroup(conf: FluxGroupConfig): Group {
    const [color, fill, pad] = GROUP_COLORS[usedSlot()] ?? GROUP_COLORS[0];
    const g: Group = {
      id: `g${++CID}`,
      conf,
      color,
      fill,
      pad,
      members: [],
      pos: [],
      com: [],
      seen: [],
      done: [],
      inflight: [],
      epoch: 0,
      rb: false,
      again: null,
      leader: null,
      n: 0,
      mode: modeKey(conf),
      removed: false,
    };
    for (let p = 0; p < N; p++) {
      const s = startOffset(conf, p);
      g.pos[p] = g.com[p] = g.seen[p] = g.done[p] = s;
      g.inflight[p] = false;
    }
    for (let i = 0; i < conf.consumerCount; i++) g.members.push(newMember(g));
    g.leader = g.members[0]?.id ?? null;
    startGroupLoops(g);
    return g;
  }
  function modeKey(conf: FluxGroupConfig): string {
    return `${conf.protocol}/${conf.assignmentStrategy}`;
  }
  const findMember = (id: string): { g: Group; m: Member } | null => {
    for (const g of groups) {
      const m = g.members.find((x) => x.id === id);
      if (m) return { g, m };
    }
    return null;
  };
  const target = (): { g: Group; m: Member } | null => {
    if (selected) {
      const found = findMember(selected.id);
      if (found) return found;
    }
    for (const g of groups) {
      const m = g.members.find((x) => x.alive && x.inGroup && x.parts.length) ?? g.members[0];
      if (m) {
        selected = m;
        return { g, m };
      }
    }
    return null;
  };

  /* ---------- incidents sur un consumer ---------- */
  function crash(g: Group, m: Member, why = 'crash !'): void {
    if (!m.alive) return;
    m.alive = false;
    m.busy = false;
    m.crashedAt = w.now();
    draw();
    w.burst(m.id, 'fail');
    w.flash(m.id, why, COL.pink);
    const since = m.crashedAt;
    const timeout = g.conf.sessionTimeoutMs;
    say(
      'bad',
      `${m.name} crashe`,
      g.conf.staticMembership
        ? `Static membership : ses partitions l'attendent jusqu'à session.timeout.ms (${timeout} ms).`
        : `Plus de heartbeat : le coordinateur l'exclura après session.timeout.ms (${timeout} ms).`,
    );
    w.after(timeout, () => {
      if (m.alive || m.crashedAt !== since || !m.inGroup || g.removed) return;
      w.flash(COORD, `session.timeout.ms : ${m.name} exclu`, COL.pink, { ms: 2200 });
      m.inGroup = false;
      m.parts = [];
      refresh();
      rebalance(g, `${m.name} absent depuis ${timeout} ms`);
    });
  }
  function restart(g: Group, m: Member): void {
    if (m.alive) return;
    m.alive = true;
    m.health = 'ok';
    m.excluded = false;
    m.crashedAt = null;
    m.lastPoll = w.now();
    if (m.inGroup && g.conf.staticMembership) {
      // même group.instance.id : il reprend ses partitions depuis le dernier commit
      for (const p of m.parts) g.pos[p] = at(g.com, p);
      refresh();
      w.flash(m.id, 'même group.instance.id : pas de rebalance', COL.green, { ms: 2600 });
      say(
        'good',
        `${m.name} revient à temps`,
        'Static membership : il reprend ses partitions au dernier offset committé, sans rebalance.',
      );
      return;
    }
    m.inGroup = true;
    m.parts = [];
    refresh();
    w.flash(m.id, 'redémarre : nouveau membre', COL.yellow);
    rebalance(g, `${m.name} rejoint le groupe`);
  }
  function exclude(g: Group, m: Member): void {
    m.inGroup = false;
    m.excluded = true;
    m.parts = [];
    w.flash(COORD, `max.poll.interval.ms dépassé : ${m.name} exclu`, COL.pink, { ms: 2400 });
    say(
      'bad',
      `${m.name} exclu du groupe`,
      `Aucun poll() depuis plus de max.poll.interval.ms (${g.conf.maxPollIntervalMs} ms) : ses partitions sont confiées aux autres.`,
    );
    refresh();
    rebalance(g, `${m.name} trop lent`);
  }

  /* ---------- consommation ---------- */
  function fetch(g: Group, m: Member, p: number): void {
    const from = at(g.pos, p);
    const recs = w
      .recs(lid(p))
      .filter((r) => r.off >= from)
      .slice(0, MAX_POLL);
    const last = recs.at(-1);
    if (!last) return;
    const upTo = last.off + 1,
      n = recs.length;
    m.busy = true;
    m.lastPoll = w.now();
    g.inflight[p] = true;
    const ep = g.epoch,
      link = `e_${g.id}_${p}`;
    w.send(link, {
      color: recs[0]?.color ?? COL.orange,
      text: n > 1 ? '×' + n : null,
      dur: 0.55,
      onDrop: () => {
        g.inflight[p] = false;
        m.busy = false;
      },
      onArrive: () => {
        g.inflight[p] = false;
        if (!m.alive || !m.inGroup || (ep !== g.epoch && modeOf(g) === 'eager')) {
          m.busy = false;
          return;
        }
        g.pos[p] = Math.max(at(g.pos, p), upTo);
        const seenUpTo = at(g.seen, p);
        if (from < seenUpTo) {
          const r = recs.filter((x) => x.off < seenUpTo).length;
          if (r) {
            stats.duplicated += r;
            const s = r > 1 ? 's' : '';
            w.flash(m.id, `retraite ${r} message${s} déjà traité${s}`, COL.pink, { ms: 1400 });
          }
        }
        g.seen[p] = Math.max(seenUpTo, upTo);
        stats.consumed += n;
        markers(p);
        showLag(p);
        w.pulse(m.id);
        const unit = 1000 / Math.max(0.1, g.conf.processingRate);
        const end = (): void => {
          if (!m.alive) return;
          if (m.health === 'frozen') {
            w.after(200, end);
            return;
          }
          m.busy = false;
          g.done[p] = Math.max(at(g.done, p), upTo);
          if (m.excluded) {
            m.excluded = false;
            m.inGroup = true;
            m.parts = [];
            w.flash(m.id, 'poll() à nouveau : rejoint le groupe', COL.green, { ms: 2000 });
            refresh();
            rebalance(g, `${m.name} revient`);
            return;
          }
          if (!g.conf.enableAutoCommit) commit(g, m, [[p, upTo]]);
        };
        w.after(n * unit * (m.health === 'slow' ? 4 : 1), end);
      },
    });
  }
  function commit(g: Group, m: Member, snap: readonly (readonly [number, number])[]): void {
    const ep = g.epoch;
    w.fly(m.id, COORD, {
      color: COL.gold,
      text: 'commit',
      dur: 0.7,
      onArrive: () => {
        if (ep !== g.epoch || !m.inGroup) {
          w.flash(COORD, 'commit refusé : génération périmée', COL.pink, { ms: 1400 });
          return;
        }
        for (const [p, o] of snap) g.com[p] = Math.max(at(g.com, p), o);
        markersAll();
      },
    });
  }
  function startGroupLoops(g: Group): void {
    // auto-commit : la position déjà traitée part au coordinateur
    w.every(
      () => g.conf.autoCommitIntervalMs,
      () => {
        if (g.removed || !g.conf.enableAutoCommit) return;
        for (const m of members(g)) {
          if (!m.parts.length) continue;
          const snap = m.parts
            .map((p) => [p, at(g.done, p)] as const)
            .filter(([p, o]) => o > at(g.com, p));
          if (snap.length) commit(g, m, snap);
        }
      },
      900,
    );
    // heartbeats vers le coordinateur
    w.every(
      () => g.conf.heartbeatIntervalMs,
      () => {
        if (g.removed) return;
        g.members.forEach((m, i) => {
          if (m.alive)
            w.after(i * 70, () => {
              w.fly(m.id, COORD, { kind: 'req', color: '#d9d2c3', dur: 0.6, pop: false, lift: 30 });
            });
        });
      },
      400,
    );
  }
  w.every(
    100,
    () => {
      const now = w.now();
      for (const g of groups) {
        for (const m of g.members)
          if (m.alive && m.inGroup && m.busy && now - m.lastPoll > g.conf.maxPollIntervalMs)
            exclude(g, m);
        if (g.rb && modeOf(g) === 'eager') continue;
        for (const m of g.members) {
          if (!m.alive || m.busy || !m.inGroup || !m.parts.length) continue;
          m.lastPoll = now;
          for (let k = 0; k < m.parts.length; k++) {
            const p = cycle(m.parts, m.rr + k);
            if (g.inflight[p] || at(g.pos, p) >= w.end(lid(p))) continue;
            m.rr = (m.rr + k + 1) % m.parts.length;
            fetch(g, m, p);
            break;
          }
        }
      }
    },
    0,
  );

  /* ---------- production ---------- */
  const idempotent = (): boolean => cfg.producer.enableIdempotence && cfg.producer.acks === 'all';
  function nextKey(): string | null {
    switch (cfg.producer.keyMode) {
      case 'none':
        return null;
      case 'hotkey':
        return Math.random() < 0.8 ? HOT_KEY : pick(KEY_NAMES);
      default:
        return pick(KEY_NAMES);
    }
  }
  function partitionFor(pr: Producer, key: string | null): number {
    if (N <= 1) return 0;
    if (key !== null && cfg.producer.partitioner === 'key-hash') return partOf(key, N);
    if (cfg.producer.partitioner === 'round-robin') return pr.rr++ % N;
    return pr.sticky % N;
  }
  function produce(pr: Producer, key: string | null): void {
    const p = partitionFor(pr, key);
    const list = pr.acc.get(p) ?? [];
    list.push({ messageId: ++messageId, key, color: colorOfKey(key) });
    pr.acc.set(p, list);
    if (!pr.first.has(p)) pr.first.set(p, w.now());
    w.pulse(pr.id);
    showProd(pr);
    tryFlush(pr, p);
  }
  function tryFlush(pr: Producer, p: number): void {
    const list = pr.acc.get(p);
    const t0 = pr.first.get(p);
    if (!list?.length || t0 === undefined) return;
    const full = list.length >= cfg.producer.batchSize;
    const ripe = w.now() - t0 >= cfg.producer.lingerMs;
    if (!full && !ripe) return;
    const limited = cfg.producer.acks !== '0' && pr.inflight >= cfg.producer.maxInFlight;
    if (limited || pr.blocked.has(p)) return;
    const batch = list.splice(0, cfg.producer.batchSize);
    if (list.length) pr.first.set(p, w.now());
    else {
      pr.acc.delete(p);
      pr.first.delete(p);
    }
    // le sticky partitioner change de partition à chaque lot envoyé
    if (N > 1 && p === pr.sticky % N) pr.sticky = (p + 1 + Math.floor(Math.random() * (N - 1))) % N;
    if (cfg.producer.acks !== '0') pr.inflight++;
    send(pr, p, batch, ++pr.seq, false);
  }
  function release(pr: Producer): void {
    if (cfg.producer.acks !== '0') pr.inflight = Math.max(0, pr.inflight - 1);
    showProd(pr);
  }
  function land(
    pr: Producer,
    p: number,
    batch: readonly Pending[],
    seq: number,
    dup: boolean,
  ): void {
    // avec l'idempotence, le broker refuse les lots hors séquence : l'ordre est préservé
    const late = !idempotent() && (pr.landed.get(p) ?? 0) > seq;
    pr.written.add(seq);
    for (const r of batch) {
      const rec: NewRec = { messageId: r.messageId, color: r.color, key: r.key };
      if (late) rec.label = '↯';
      if (dup) rec.dup = true;
      const off = w.append(lid(p), rec);
      born.set(`${p}:${off}`, w.now());
    }
    pr.landed.set(p, Math.max(pr.landed.get(p) ?? 0, seq));
    stats.produced += batch.length;
    if (late) {
      stats.reordered += batch.length;
      w.flash(lid(p), 'renvoi arrivé après un lot plus récent : ordre cassé', COL.pink, {
        ms: 1800,
      });
      say(
        'warn',
        `Réordonnancement sur P${p}`,
        'Sans idempotence et avec plusieurs requêtes en vol, un lot renvoyé passe derrière un lot plus récent.',
      );
    }
    markers(p);
    showLag(p);
  }
  function ack(pr: Producer, p: number, ok: () => void, lost?: () => void): void {
    const delay = cfg.producer.acks === 'all' ? 320 : 0;
    w.after(delay, () => {
      w.fly({ log: lid(p) }, pr.id, {
        kind: 'ack',
        pop: false,
        dur: 0.5 + cfg.producer.networkLatencyMs / 2000,
        ...(lost ? { failAt: 0.55, onFail: lost } : { onArrive: ok }),
        onDrop: ok,
      });
    });
  }
  function send(
    pr: Producer,
    p: number,
    batch: readonly Pending[],
    seq: number,
    retry: boolean,
  ): void {
    if (pr.removed) return;
    const n = batch.length;
    const color = batch[0]?.color ?? COL.orange;
    const codec = cfg.producer.compressionType;
    const lat = cfg.producer.networkLatencyMs;
    const failRate = lat > 0 ? Math.min(0.35, 0.08 + lat / 4000) : 0;
    const acks = cfg.producer.acks;
    // Incident pédagogique identique dans les deux modes : un ack perdu tous les trois lots.
    // Le renvoi ne redéclenche pas cet incident, afin de laisser la livraison se terminer.
    const demoAckLost = acks !== '0' && !retry && seq % 3 === 0;
    const fail = demoAckLost
      ? 'ack'
      : Math.random() < failRate
        ? Math.random() < 0.5
          ? 'request'
          : 'ack'
        : null;
    if (cfg.producer.enableIdempotence && acks !== 'all' && !idempotenceWarned) {
      idempotenceWarned = true;
      say(
        'warn',
        'enable.idempotence exige acks=all',
        "Le vrai client refuse cette configuration (ConfigException) : l'idempotence est ignorée ici.",
      );
    }
    const retryLater = (): void => {
      if (acks === '0') return;
      if (idempotent()) pr.blocked.add(p);
      w.after(300, () => {
        send(pr, p, batch, seq, true);
      });
    };
    w.pulse(pr.id);
    w.fly(
      pr.id,
      { log: lid(p) },
      {
        kind: n > 1 ? 'batch' : 'msg',
        color,
        text: n > 1 ? `×${n}${codec !== 'none' ? ' ' + codec : ''}` : null,
        dur: 0.6 + lat / 1000,
        ...(fail === 'request'
          ? {
              failAt: 0.65,
              onFail: () => {
                if (acks === '0') {
                  stats.lost += n;
                  w.flash(pr.id, `acks=0 : ${n} message(s) perdu(s) sans le savoir`, COL.pink, {
                    ms: 1800,
                  });
                  say(
                    'bad',
                    `Perte silencieuse de ${n} message(s)`,
                    'acks=0 : le producer ne sait pas que la requête est perdue, il ne renvoie rien.',
                  );
                  return;
                }
                w.flash(pr.id, 'timeout : renvoi du lot', COL.yellow, { ms: 1200 });
                retryLater();
              },
            }
          : {}),
        onDrop: () => {
          release(pr);
        },
        onArrive: () => {
          if (p >= N) {
            release(pr);
            return;
          }
          const again = retry && pr.written.has(seq);
          if (again && idempotent()) {
            // le broker connaît déjà ce numéro de séquence
            w.flash(
              lid(p),
              `m${batch[0]?.messageId ?? ''} : doublon écarté (idempotence)`,
              COL.green,
              { ms: 1400 },
            );
          } else {
            if (again) {
              stats.duplicated += n;
              w.flash(lid(p), `renvoi : ${n} doublon(s) écrit(s)`, COL.pink, { ms: 1600 });
              say(
                'warn',
                `Doublon sur P${p}`,
                "L'ack s'est perdu, le producer renvoie : sans idempotence, le broker écrit le lot une seconde fois.",
              );
            }
            land(pr, p, batch, seq, again);
          }
          pr.blocked.delete(p);
          if (acks === '0') {
            showProd(pr);
            return;
          }
          if (fail === 'ack')
            ack(
              pr,
              p,
              () => {
                release(pr);
              },
              () => {
                w.flash(pr.id, 'ack perdu : renvoi', COL.yellow, { ms: 1200 });
                retryLater();
              },
            );
          else
            ack(pr, p, () => {
              release(pr);
            });
        },
      },
    );
  }
  const newProducer = (i: number): Producer => ({
    id: `prod${++CID}`,
    name: `producer-${i + 1}`,
    acc: new Map(),
    first: new Map(),
    inflight: 0,
    sticky: Math.floor(Math.random() * Math.max(1, N)),
    rr: i,
    seq: 0,
    landed: new Map(),
    written: new Set(),
    blocked: new Set(),
    removed: false,
  });
  const interval = (): number => {
    const r = cfg.producer.ratePerSec * (cfg.producer.burstActive ? 5 : 1);
    return r > 0 ? 1000 / r : 400;
  };
  function startProducer(pr: Producer): void {
    w.every(
      interval,
      () => {
        if (pr.removed || cfg.producer.ratePerSec <= 0) return;
        produce(pr, nextKey());
      },
      300 + Math.random() * 400,
    );
  }
  // linger.ms : âge du lot le plus ancien, et lots bloqués par max.in.flight
  w.every(
    80,
    () => {
      for (const pr of prods) for (const p of pr.acc.keys()) tryFlush(pr, p);
    },
    0,
  );

  /* ---------- rétention et compaction ---------- */
  function closedBase(p: number): number {
    const s = Math.max(1, cfg.topic.segmentBytes);
    return Math.floor(w.end(lid(p)) / s) * s;
  }
  w.every(
    1000,
    () => {
      if (cfg.topic.cleanupPolicy !== 'delete') return;
      const s = Math.max(1, cfg.topic.segmentBytes);
      for (let p = 0; p < N; p++) {
        const active = closedBase(p);
        let cut = -1;
        for (let b = Math.floor(logStart(p) / s) * s; b < active; b += s) {
          const t = born.get(`${p}:${b + s - 1}`) ?? 0;
          if (w.now() - t > cfg.topic.retentionMs) cut = b + s;
          else break;
        }
        if (cut < 0) continue;
        const gone = w.recs(lid(p)).filter((r) => r.off < cut).length;
        if (!gone) continue;
        w.dropBefore(lid(p), cut);
        stats.expired += gone;
        w.flash(lid(p), `retention.ms : segment supprimé (−${gone})`, COL.yellow, { ms: 1600 });
        outOfRange(p);
      }
    },
    1000,
  );
  w.every(
    2600,
    () => {
      if (cfg.topic.cleanupPolicy !== 'compact') return;
      for (let p = 0; p < N; p++) {
        const recs = w.recs(lid(p));
        const lastBy = new Map<string, number>();
        for (const r of recs) if (typeof r.key === 'string') lastBy.set(r.key, r.off);
        const active = closedBase(p);
        let gone = 0;
        w.updateRecs(lid(p), (r) => {
          const keep = r.off >= active || typeof r.key !== 'string' || lastBy.get(r.key) === r.off;
          if (!keep) gone++;
          return keep ? { ...r } : null;
        });
        if (!gone) continue;
        stats.compacted += gone;
        w.flash(lid(p), `compaction : −${gone} ancienne(s) valeur(s)`, COL.purple, { ms: 1600 });
      }
    },
    2600,
  );
  /** Un groupe dont la position a été supprimée repart selon auto.offset.reset. */
  function outOfRange(p: number): void {
    const start = logStart(p);
    for (const g of groups) {
      if (at(g.pos, p) >= start) continue;
      const skipped = start - at(g.pos, p);
      const to = g.conf.autoOffsetReset === 'latest' ? w.end(lid(p)) : start;
      g.pos[p] = to;
      g.com[p] = Math.max(at(g.com, p), to);
      stats.lost += skipped;
      say(
        'bad',
        `${g.conf.id} : offset hors du log sur P${p}`,
        `${skipped} message(s) supprimé(s) par la rétention avant d'être lus ; reprise selon auto.offset.reset=${g.conf.autoOffsetReset}.`,
      );
    }
    markers(p);
  }

  /* ---------- topologie ---------- */
  function addPartition(): void {
    const p = N++;
    for (const g of groups) {
      g.pos[p] = g.com[p] = g.seen[p] = g.done[p] = 0;
      g.inflight[p] = false;
    }
  }
  function removePartition(): void {
    const p = --N;
    for (const pr of prods) {
      pr.acc.delete(p);
      pr.first.delete(p);
      pr.blocked.delete(p);
    }
    for (const g of groups) {
      for (const m of g.members) m.parts = m.parts.filter((x) => x !== p);
      g.pos.length = g.com.length = g.seen.length = g.done.length = g.inflight.length = N;
    }
    for (const k of born.keys()) if (k.startsWith(`${p}:`)) born.delete(k);
  }
  function syncPartitions(): boolean {
    const want = Math.max(1, Math.min(8, cfg.topic.partitions));
    if (want === N) return false;
    const before = N;
    while (N < want) addPartition();
    while (N > want) removePartition();
    if (want > before) {
      say(
        'info',
        `Topic : ${before} → ${want} partitions`,
        'Les consumers le découvrent au prochain rafraîchissement des métadonnées. Attention : hash(clé) % partitions change, une même clé peut changer de partition.',
      );
      w.after(200, () => {
        w.flash('pad-topic', 'nouvelles partitions : les clés changent de place', COL.yellow, {
          ms: 2400,
        });
      });
    } else {
      say(
        'warn',
        `Topic : ${before} → ${want} partitions (démo)`,
        "Kafka ne sait pas réduire le nombre de partitions : il faudrait recréer le topic. Le simulateur l'autorise pour la démonstration ; les messages des partitions retirées disparaissent.",
      );
      w.after(200, () => {
        w.flash('pad-topic', 'impossible en vrai : il faudrait recréer le topic', COL.pink, {
          ms: 2600,
        });
      });
    }
    return true;
  }
  function syncProducers(): void {
    const want = Math.max(1, Math.min(3, cfg.producer.count));
    while (prods.length < want) {
      const pr = newProducer(prods.length);
      prods.push(pr);
      startProducer(pr);
    }
    while (prods.length > want) {
      const pr = prods.pop();
      if (pr) pr.removed = true;
    }
  }
  function syncGroups(partitionsChanged: boolean): void {
    const confs = cfg.groups;
    for (const g of groups)
      if (!confs.includes(g.conf)) {
        g.removed = true;
        for (let p = 0; p < N; p++) {
          w.cursor(lid(p), g.id, null);
          w.cursor(lid(p), g.id + '_c', null);
        }
        if (selected && g.members.includes(selected)) selected = null;
        say(
          'info',
          `Groupe ${g.conf.id} supprimé`,
          'Ses offsets committés resteraient dans __consumer_offsets jusqu’à expiration.',
        );
      }
    const next: Group[] = [];
    const fresh: Group[] = [];
    for (const conf of confs) {
      const g = groups.find((x) => x.conf === conf && !x.removed);
      if (g) next.push(g);
      else {
        const ng = createGroup(conf);
        next.push(ng);
        fresh.push(ng);
      }
    }
    groups.splice(0, groups.length, ...next);
    for (const g of fresh) {
      applyPlan(g, planFor(g));
      say(
        'info',
        `Nouveau groupe ${g.conf.id}`,
        `Il lit tout le topic de son côté, à partir de auto.offset.reset=${g.conf.autoOffsetReset}.`,
      );
    }
    for (const g of groups) {
      if (fresh.includes(g)) continue;
      const want = Math.max(0, Math.min(8, g.conf.consumerCount));
      let why: string | null = partitionsChanged ? 'le nombre de partitions a changé' : null;
      while (g.members.length < want) {
        const m = newMember(g);
        g.members.push(m);
        why = `${m.name} rejoint`;
        w.after(150, () => {
          w.flash(m.id, 'nouveau membre', COL.green, { ms: 1400 });
        });
      }
      while (g.members.length > want) {
        const m = g.members.pop();
        if (!m) break;
        if (selected === m) selected = null;
        why = `${m.name} quitte le groupe (LeaveGroup)`;
      }
      const mk = modeKey(g.conf);
      if (mk !== g.mode) {
        g.mode = mk;
        why ??= `nouvelle stratégie : ${g.conf.protocol === 'consumer' ? 'protocole consumer (KIP-848)' : STRATEGY_NAME[g.conf.assignmentStrategy]}`;
      }
      if (why) rebalance(g, why);
    }
  }
  function sync(fit = false): void {
    const changed = syncPartitions();
    syncProducers();
    syncGroups(changed);
    refresh(fit);
    for (let p = 0; p < N; p++) showLag(p);
  }

  /* ---------- clics dans la scène ---------- */
  function onPick(id: string): void {
    const pr = prods.find((x) => x.id === id);
    if (pr) {
      produce(pr, nextKey());
      return;
    }
    const found = findMember(id);
    if (!found) return;
    const { g, m } = found;
    if (selected !== m) {
      selected = m;
      draw();
      w.flash(m.id, 'ciblé par les incidents', '#fff', { ms: 1000 });
      return;
    }
    if (m.alive) crash(g, m);
    else restart(g, m);
  }

  /* ---------- démarrage ---------- */
  N = Math.max(1, Math.min(8, cfg.topic.partitions));
  draw(true);
  for (let p = 0; p < N; p++) {
    const ks = KEY_NAMES.filter((k) => partOf(k, N) === p);
    if (!ks.length) ks.push(cycle(KEY_NAMES, p));
    w.fill(
      lid(p),
      Array.from({ length: 4 }, (_, i) => {
        const k = cycle(ks, i);
        return { messageId: ++messageId, color: colorOfKey(k), key: k };
      }),
    );
    for (let off = 0; off < 4; off++) born.set(`${p}:${off}`, w.now());
  }
  syncProducers();
  for (const conf of cfg.groups) {
    const g = createGroup(conf);
    groups.push(g);
  }
  for (const g of groups) applyPlan(g, planFor(g));
  refresh(true);
  say(
    'info',
    'Simulation prête',
    `${N} partitions, ${prods.length} producer(s), ${groups.length} groupe(s). Cliquez sur un consumer pour le cibler, une seconde fois pour le crasher.`,
  );

  /* ---------- indicateurs et contrôles, comme dans les leçons ---------- */
  w.watch([
    ['prod', 'Produits', () => stats.produced],
    [
      'debit',
      'Débit',
      () => {
        const r = cfg.producer.ratePerSec * prods.length * (cfg.producer.burstActive ? 5 : 1);
        return [
          `${Math.round(r * 10) / 10} msg/s`,
          cfg.producer.burstActive ? 'warn' : '',
        ] as const;
      },
    ],
    [
      'lag',
      'Lag total',
      () => {
        const l = groups.reduce((s, g) => s + groupLag(g), 0);
        return [l, l > 20 * Math.max(1, groups.length) ? 'bad' : l > 8 ? 'warn' : 'good'] as const;
      },
    ],
    [
      'act',
      'Consumers actifs',
      () => {
        const all = groups.reduce((s, g) => s + g.members.length, 0);
        const act = groups.reduce((s, g) => s + members(g).filter((m) => m.parts.length).length, 0);
        return [`${act} / ${all}`, act < all ? 'warn' : 'good'] as const;
      },
    ],
    ['rb', 'Rebalances', () => [stats.rebalances, groups.some((g) => g.rb) ? 'warn' : ''] as const],
    ['dup', 'Doublons', () => [stats.duplicated, stats.duplicated ? 'warn' : 'good'] as const],
    ['lost', 'Perdus', () => [stats.lost, stats.lost ? 'bad' : 'good'] as const],
    ['ord', 'Réordonnés', () => [stats.reordered, stats.reordered ? 'warn' : 'good'] as const],
  ]);
  const withTarget = (fn: (g: Group, m: Member) => void) => (): void => {
    const t = target();
    if (t) fn(t.g, t.m);
  };
  w.controls([
    {
      label: '+1 message',
      fn: () => {
        const pr = prods[0];
        if (pr) produce(pr, nextKey());
      },
    },
    {
      label: 'Pic de charge ×5',
      on: () => cfg.producer.burstActive,
      fn: () => {
        cfg.producer.burstActive = !cfg.producer.burstActive;
        say(
          cfg.producer.burstActive ? 'warn' : 'good',
          cfg.producer.burstActive ? 'Pic de charge : débit ×5' : 'Fin du pic de charge',
        );
        draw();
      },
    },
    {
      label: 'Latence réseau',
      on: () => cfg.producer.networkLatencyMs > 0,
      fn: () => {
        cfg.producer.networkLatencyMs = cfg.producer.networkLatencyMs > 0 ? 0 : 900;
        say(
          cfg.producer.networkLatencyMs ? 'warn' : 'good',
          cfg.producer.networkLatencyMs ? 'Latence réseau : 900 ms' : 'Réseau rétabli',
          cfg.producer.networkLatencyMs
            ? 'Des requêtes et des acks se perdent : le producer renvoie. Observez doublons et ordre selon enable.idempotence.'
            : undefined,
        );
      },
    },
    {
      label: 'Ralentir',
      on: () => selected?.health === 'slow',
      fn: withTarget((g, m) => {
        m.health = m.health === 'slow' ? 'ok' : 'slow';
        w.flash(
          m.id,
          m.health === 'slow' ? 'traitement ×4 plus lent' : 'vitesse normale',
          COL.yellow,
          { ms: 1600 },
        );
        say(
          m.health === 'slow' ? 'warn' : 'good',
          `${m.name} ${m.health === 'slow' ? 'ralentit' : 'retrouve sa vitesse'}`,
          m.health === 'slow'
            ? `Le lag monte sur ses partitions ; au-delà de max.poll.interval.ms (${g.conf.maxPollIntervalMs} ms) entre deux poll(), il sera exclu.`
            : undefined,
        );
        draw();
      }),
    },
    {
      label: 'Bloquer le traitement',
      on: () => selected?.health === 'frozen',
      fn: withTarget((g, m) => {
        m.health = m.health === 'frozen' ? 'ok' : 'frozen';
        w.flash(
          m.id,
          m.health === 'frozen' ? 'traitement bloqué…' : 'débloqué',
          m.health === 'frozen' ? COL.pink : COL.green,
          { ms: 1600 },
        );
        say(
          m.health === 'frozen' ? 'warn' : 'good',
          `${m.name} ${m.health === 'frozen' ? 'bloqué dans son traitement' : 'débloqué'}`,
          m.health === 'frozen'
            ? `Les heartbeats continuent, mais plus de poll() : exclusion après max.poll.interval.ms (${g.conf.maxPollIntervalMs} ms).`
            : undefined,
        );
        draw();
      }),
    },
    {
      label: 'Crash',
      danger: true,
      fn: withTarget((g, m) => {
        crash(g, m);
      }),
    },
    {
      label: 'Commit puis crash',
      danger: true,
      fn: withTarget((g, m) => {
        if (!m.alive) return;
        let lost = 0;
        for (const p of m.parts) {
          lost += Math.max(0, at(g.pos, p) - Math.max(at(g.done, p), at(g.com, p)));
          g.com[p] = Math.max(at(g.com, p), at(g.pos, p));
        }
        stats.lost += lost;
        markersAll();
        say(
          'bad',
          `${m.name} committe avant de traiter, puis crashe`,
          `At-most-once : ${lost} message(s) lu(s) mais jamais traité(s) ; le prochain propriétaire repart après eux.`,
        );
        crash(g, m, `commit puis crash : ${lost} perdu(s)`);
      }),
    },
    {
      label: 'Redémarrer',
      fn: withTarget((g, m) => {
        restart(g, m);
      }),
    },
  ]);
  w.legend([
    [COL.orange, 'message (couleur = clé)'],
    ['#fff', 'fetch · heartbeat', 'signal'],
    [COL.green, 'acquittement', 'signal'],
    [COL.gold, 'commit'],
    [COL.yellow, 'join / plan / sync', 'signal'],
    [COL.greenD, '▲ position · △ commit'],
  ]);

  return {
    stats,
    sync() {
      sync();
    },
    sendOne(key) {
      const pr = prods[0];
      if (pr) produce(pr, key === undefined ? nextKey() : key);
    },
    selectedName: () => target()?.m.name ?? null,
  };
}
