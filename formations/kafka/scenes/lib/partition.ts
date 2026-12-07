/*
 * Simulation d'une partition P0 répliquée sur 1 à 3 brokers (leçons réplication et garanties) :
 * producer (acks, min.insync.replicas), followers qui fetchent le leader, high watermark, ISR,
 * consumer, pannes, élection par le contrôleur.
 */
import { COL, KEYS } from '@zenika-visual-training/engine/iso';
import type { LinkSpec, Spec } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { cycle } from './kit';

export type BrokerId = 'b1' | 'b2' | 'b3';
export type Acks = '0' | '1' | 'all';
export const BROKERS: readonly BrokerId[] = ['b1', 'b2', 'b3'];

const ROW: Record<BrokerId, number> = { b1: -4, b2: 0, b3: 4 };
/** Id du log de P0 sur un broker. */
export const L = (b: BrokerId): string => 'log-' + b;
/** Numéro d'un broker (« 1 » pour b1). */
export const num = (b: BrokerId): string => b.slice(1);

export interface PartitionOptions {
  brokers?: readonly BrokerId[];
  /** Brokers de l'ISR au départ (par défaut : tous). */
  isr?: readonly BrokerId[];
  slow?: readonly BrokerId[];
  /** Followers qui ne fetchent plus du tout. */
  frozen?: readonly BrokerId[];
  /** Affiche le high watermark et gère l'ISR. */
  hw?: boolean;
  acks?: Acks;
  controller?: boolean;
  pos?: number;
  minIsr?: number;
  /** Intervalle de production, lecture du consumer, en ms. */
  rate?: number;
  readMs?: number;
  /** Retard au-delà duquel un follower sort de l'ISR, en ms. */
  lagMax?: number;
}

interface Waiting {
  off: number;
  t0: number;
  hold: { release(): void };
}

export interface PartitionSim {
  readonly brokers: readonly BrokerId[];
  leader: BrokerId | null;
  isr: Set<BrokerId>;
  readonly down: Set<BrokerId>;
  readonly slow: Set<BrokerId>;
  readonly frozen: Set<BrokerId>;
  readonly caught: Partial<Record<BrokerId, number>>;
  acks: Acks;
  minIsr: number;
  /** Position du consumer. */
  pos: number;
  lastHw: number;
  /** Partition hors ligne (aucun ISR vivant). */
  offline: boolean;
  unclean: boolean;
  readonly sent: number;
  readonly failed: number;
  readonly rejected: number;
  /** Messages acquittés au producer puis perdus à une élection. */
  readonly lostAcked: number;
  /** Envoi en attente d'acquittement (acks=all). */
  readonly waiting: boolean;
  /** Latence moyenne des derniers envois, en ms (null avant le premier acquittement). */
  latency(): number | null;
  /** Change acks : libère un envoi en attente et remet la mesure de latence à zéro. */
  setAcks(a: Acks): void;
  live(b: BrokerId): boolean;
  kill(b: BrokerId): void;
  detect(b: BrokerId, then?: () => void): void;
  elect(c: BrokerId, onDone?: () => void): void;
  restart(b: BrokerId): void;
  draw(fit?: boolean): void;
  updateHw(): void;
}

export function partition(w: World, o: PartitionOptions = {}): PartitionSim {
  const brokers = o.brokers ?? BROKERS;
  const caught: Partial<Record<BrokerId, number>> = {};
  const acked = new Set<number>(),
    lat: number[] = [];
  let sent = 0,
    failed = 0,
    rejected = 0,
    lostAcked = 0;
  let waiting: Waiting | null = null,
    electing: BrokerId | null = null;
  const lagMax = o.lagMax ?? 4000;
  const showHw = Boolean(o.hw),
    controller = Boolean(o.controller);

  const live = (b: BrokerId): boolean => !st.down.has(b);
  const leaderOk = (): boolean => !st.offline && st.leader !== null && live(st.leader);

  /* ---- décor ---- */
  const entities = (): Spec[] => {
    const E: Spec[] = [];
    brokers.forEach((b, i) => {
      const y = ROW[b],
        lead = b === st.leader,
        down = st.down.has(b),
        inIsr = st.isr.has(b);
      E.push({
        id: 'pad-' + b,
        type: 'pad',
        x: -0.7,
        y: y - 0.7,
        w: 12.1,
        d: 3.4,
        delay: i * 0.12,
        color: down ? '#f8dbe2' : !showHw || inIsr ? '#e2efd8' : '#e9e3d6',
        dashed: down || (showHw && !inIsr),
      });
      E.push({
        id: b,
        type: 'server',
        x: 0,
        y,
        name: 'B' + num(b),
        delay: i * 0.12,
        color: lead ? COL.yellow : COL.blue,
        down,
        slow: st.slow.has(b),
        label: `broker ${num(b)} · P0`,
        badge: down
          ? 'hors service'
          : lead
            ? '★ leader'
            : showHw && !inIsr
              ? 'hors ISR'
              : brokers.length > 1
                ? 'follower'
                : null,
        badgeFill: down ? COL.pink : lead ? COL.yellow : showHw && !inIsr ? COL.grey : '#fff',
      });
      E.push({
        id: L(b),
        type: 'log',
        x: 2.6,
        y: y + 0.45,
        cells: 9,
        group: 'p0',
        down,
        delay: i * 0.12 + 0.1,
      });
    });
    E.push({
      id: 'prod',
      type: 'block',
      icon: 'send',
      x: -7.5,
      y: -2.4,
      color: COL.orange,
      label: 'producer · acks=' + st.acks,
      dot: COL.orange,
    });
    E.push({
      id: 'cons',
      type: 'block',
      icon: 'inbox',
      x: 14.2,
      y: -2.2,
      color: COL.green,
      labelAt: 'right',
      label: 'consumer · lus : ' + st.pos,
      dot: COL.green,
    });
    if (controller)
      E.push({
        id: 'ctrl',
        type: 'block',
        icon: 'gear',
        x: -8,
        y: 4.6,
        w: 2.4,
        color: COL.purple,
        label: 'contrôleur KRaft',
        dot: COL.purple,
      });
    return E;
  };
  const links = (): LinkSpec[] => {
    const ld = st.leader,
      K: LinkSpec[] = [];
    if (ld) {
      K.push({
        id: 'prod',
        from: 'prod',
        to: ld,
        toAt: [1, 1],
        via: 'yx',
        label: 'écriture',
        labelAt: 0.3,
      });
      K.push({
        id: 'cons',
        from: L(ld),
        fromAt: 'e',
        to: 'cons',
        via: 'xy',
        label: 'lecture',
        labelAt: 0.3,
      });
      for (const f of brokers)
        if (f !== ld && brokers.length > 1)
          K.push({
            id: 'rep-' + f,
            from: f,
            fromAt: [-0.35, 1],
            to: ld,
            toAt: [-0.35, 1],
            via: 'direct',
            flow: true,
          });
    }
    if (electing)
      K.push({
        id: 'elect',
        from: 'ctrl',
        to: electing,
        toAt: [-0.35, 1.6],
        via: 'yx',
        color: '#8a6fd6',
      });
    return K;
  };
  const draw = (fit = false): void => {
    w.scene(entities(), links(), { fit });
  };

  /* ---- high watermark et ISR ---- */
  const hwNow = (): number => {
    const r = [...st.isr].filter(live);
    return r.length ? Math.min(...r.map((b) => w.end(L(b)))) : st.lastHw;
  };
  const ackd = (off: number, t0: number): void => {
    acked.add(off);
    lat.push(w.now() - t0);
    if (lat.length > 10) lat.shift();
  };
  const updateHw = (): void => {
    if (leaderOk()) st.lastHw = Math.max(st.lastHw, hwNow());
    for (const b of brokers)
      w.setHw(L(b), showHw && live(b) ? Math.min(st.lastHw, w.end(L(b))) : null);
    if (waiting && st.lastHw > waiting.off) {
      const h = waiting;
      waiting = null;
      h.hold.release();
      w.send('prod', {
        kind: 'ack',
        back: true,
        pop: false,
        onArrive: () => {
          ackd(h.off, h.t0);
        },
      });
    }
  };
  const checkIsr = (): void => {
    const ld = st.leader;
    if (!showHw || !leaderOk() || !ld) return;
    const now = w.now();
    for (const f of brokers) {
      if (f === ld) continue;
      if (st.isr.has(f) && now - (caught[f] ?? now) > lagMax) {
        st.isr.delete(f);
        draw();
        w.flash(ld, `broker ${num(f)} retiré de l'ISR`, COL.pink, { ms: 2200 });
        updateHw();
      } else if (!st.isr.has(f) && live(f) && w.end(L(f)) >= w.end(L(ld))) {
        st.isr.add(f);
        draw();
        w.flash(f, "rejoint l'ISR", COL.green);
      }
    }
  };

  const st: PartitionSim = {
    brokers,
    leader: 'b1',
    isr: new Set(o.isr ?? brokers),
    down: new Set(),
    slow: new Set(o.slow),
    frozen: new Set(o.frozen),
    caught,
    acks: o.acks ?? '1',
    minIsr: o.minIsr ?? 0,
    pos: o.pos ?? 0,
    lastHw: 0,
    offline: false,
    unclean: false,
    get sent() {
      return sent;
    },
    get failed() {
      return failed;
    },
    get rejected() {
      return rejected;
    },
    get lostAcked() {
      return lostAcked;
    },
    get waiting() {
      return waiting !== null;
    },
    latency: () => (lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null),
    setAcks(a) {
      st.acks = a;
      if (a !== 'all' && waiting) {
        waiting.hold.release();
        waiting = null;
      }
      lat.length = 0;
      draw();
    },
    live,
    kill(b) {
      if (st.down.has(b)) return;
      st.down.add(b);
      draw();
      w.burst(b, 'fail');
      w.flash(b, 'panne !', COL.pink);
      if (waiting && b === st.leader) {
        waiting.hold.release();
        waiting = null;
      }
    },
    detect(b, then) {
      w.after(1600, () => {
        // redémarré entre-temps : le controller n'a rien vu
        if (live(b)) return;
        w.flash('ctrl', `broker ${num(b)} ne répond plus`, COL.pink, { ms: 2000 });
        st.isr.delete(b);
        draw();
        then?.();
      });
    },
    elect(c, onDone) {
      electing = c;
      draw();
      w.after(300, () => {
        w.send('elect', {
          color: COL.purple,
          text: 'tu es leader',
          dur: 1.1,
          onArrive: () => {
            st.leader = c;
            electing = null;
            st.offline = false;
            st.frozen.delete(c);
            // les messages acquittés que le nouveau leader n'a pas sont perdus
            const lost = [...acked].filter((x) => x >= w.end(L(c)));
            for (const x of lost) acked.delete(x);
            lostAcked += lost.length;
            if (lost.length)
              w.after(900, () => {
                w.flash(c, `${lost.length} message(s) acquitté(s) perdu(s)`, COL.pink, {
                  ms: 2600,
                });
              });
            draw();
            w.flash(c, '✓ élu leader', COL.green);
            updateHw();
            onDone?.();
          },
        });
      });
    },
    restart(b) {
      if (!st.down.has(b)) return;
      st.down.delete(b);
      // au redémarrage, un réplica tronque ce qui n'est pas validé puis rattrape le leader
      const keep =
        st.leader && live(st.leader) ? Math.min(st.lastHw, w.end(L(st.leader))) : st.lastHw;
      if (w.end(L(b)) > keep) {
        w.truncate(L(b), keep);
        w.flash(b, 'tronque au HW puis rattrape', COL.yellow);
      } else w.flash(b, 'redémarre', COL.yellow);
      caught[b] = w.now();
      draw();
    },
    draw,
    updateHw,
  };

  /* ---- producer ---- */
  w.every(
    o.rate ?? 1000,
    () => {
      if (waiting) return;
      const color = cycle(KEYS, sent);
      const target = st.leader;
      if (!leaderOk() || !target) {
        failed++;
        if (w.get('prod')) w.send('prod', { color, failAt: 0.7 });
        return;
      }
      const t0 = w.now();
      sent++;
      w.send('prod', {
        color,
        onArrive: () => {
          if (!live(target) || st.leader !== target) {
            w.burst(target, 'fail');
            return;
          }
          if (st.acks === 'all' && st.minIsr && [...st.isr].filter(live).length < st.minIsr) {
            rejected++;
            w.burst(target, 'fail');
            if (rejected % 4 === 1)
              w.flash(target, 'NotEnoughReplicas : écriture refusée', COL.pink, { ms: 1600 });
            w.send('prod', { kind: 'ack', back: true, pop: false, color: COL.pink });
            return;
          }
          const off = w.append(L(target), { color });
          if (st.acks === 'all') waiting = { off, t0, hold: w.hold('prod', color) };
          else if (st.acks === '0') ackd(off, t0);
          else
            w.send('prod', {
              kind: 'ack',
              back: true,
              pop: false,
              onArrive: () => {
                ackd(off, t0);
              },
            });
          updateHw();
        },
      });
    },
    500,
  );

  /* ---- followers : fetch auprès du leader ---- */
  const fetch = (f: BrokerId): void => {
    const ld = st.leader;
    if (!ld || f === ld || !live(f) || !leaderOk() || st.frozen.has(f)) return;
    const slow = st.slow.has(f);
    w.send('rep-' + f, {
      kind: 'req',
      pop: false,
      dur: slow ? 1.3 : 0.45,
      onArrive: () => {
        if (!leaderOk() || st.leader !== ld) return;
        const fe = w.end(L(f)),
          n = Math.min(slow ? 1 : 4, w.end(L(ld)) - fe);
        if (n <= 0) {
          caught[f] = w.now();
          return;
        }
        const recs = w.recs(L(ld)).filter((r) => r.off >= fe && r.off < fe + n);
        w.send('rep-' + f, {
          back: true,
          color: recs.at(-1)?.color,
          text: '×' + n,
          dur: slow ? 1.3 : 0.45,
          onArrive: () => {
            if (!live(f)) return;
            for (const r of recs)
              if (w.end(L(f)) === r.off) w.append(L(f), r.color ? { color: r.color } : {});
            const lead = st.leader;
            if (lead && w.end(L(f)) >= w.end(L(lead))) caught[f] = w.now();
            updateHw();
            checkIsr();
          },
        });
      },
    });
  };
  if (brokers.length > 1)
    for (const f of brokers) {
      caught[f] = w.now();
      const loop = (): void => {
        w.after(st.slow.has(f) ? 2600 : 700, () => {
          fetch(f);
          loop();
        });
      };
      w.after(300 + 200 * Number(num(f)), loop);
    }
  w.every(300, checkIsr, 1000);

  /* ---- consumer ---- */
  w.every(
    o.readMs ?? 700,
    () => {
      const ld = st.leader;
      if (!leaderOk() || !ld) return;
      const limit = showHw ? st.lastHw : w.end(L(ld));
      if (st.pos >= limit) return;
      const rec = w.rec(L(ld), st.pos);
      st.pos++;
      const pos = st.pos;
      w.send('cons', {
        color: rec?.color ?? COL.grey,
        onArrive: () => {
          w.set('cons', { label: 'consumer · lus : ' + pos });
        },
      });
    },
    900,
  );

  return st;
}

/** Remplit plusieurs logs avec les mêmes n messages. */
export function prefill(w: World, ids: readonly string[], n: number, offsetColor = 0): void {
  const recs = Array.from({ length: n }, (_, i) => ({ color: cycle(KEYS, i + offsetColor) }));
  for (const id of ids) w.fill(id, recs);
}
