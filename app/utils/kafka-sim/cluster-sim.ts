/*
 * Simulation « Cluster » animée par le moteur des scènes : brokers, réplicas, ISR, high watermark,
 * quorum KRaft et élections. Même décor que les leçons sur la réplication (partition.ts) :
 * une rangée par broker avec son serveur et ses réplicas, les followers qui fetchent le leader,
 * le contrôleur qui détecte les pannes et désigne les nouveaux leaders.
 * Les réglages (acks, min.insync.replicas, replica.lag.time.max.ms, unclean…) sont relus en direct.
 */
import { createActor, setup } from 'xstate';
import { COL, KEYS } from '@zenika-visual-training/engine/iso';
import type { LinkSpec, Spec } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { cycle } from '~~/formations/kafka/scenes/lib/kit';
import type { BrokerFault, ClusterConfig, SimLogger } from './types';

type Status = 'up' | 'down' | 'isolated';

interface Broker {
  readonly id: string;
  readonly n: number;
  status: Status;
  slow: boolean;
  /** Retiré du cluster par le contrôleur (session expirée ou arrêt propre). */
  fenced: boolean;
  since: number;
}
interface Controller {
  readonly id: string;
  readonly n: number;
  up: boolean;
}
interface Waiting {
  off: number;
  hold: { release(): void };
}
interface Part {
  readonly p: number;
  readonly replicas: readonly string[];
  leader: string | null;
  isr: Set<string>;
  offline: boolean;
  lastHw: number;
  caught: Map<string, number>;
  waiting: Waiting | null;
  /** Offsets acquittés au producer (pour compter ceux qu'une élection fait perdre). */
  acked: Set<number>;
  /** Position du consumer. */
  pos: number;
}

export interface ClusterStats {
  acked: number;
  rejected: number;
  failed: number;
  lostAcked: number;
  elections: number;
  unclean: number;
  controllerElections: number;
  isrShrinks: number;
  read: number;
}

export interface ClusterSim {
  readonly stats: ClusterStats;
  /** Redessine après un changement de réglage (acks, min.insync.replicas…). */
  refresh(): void;
  /** Applique une panne au lancement d'un preset. */
  fault(brokerNumber: number, fault: BrokerFault): void;
  selectedName(): string | null;
}

const SESSION_MS = 2000;
const ROW = 4.6;
const L = (b: string, p: number): string => `l-${b}-${p}`;

export function clusterSim(w: World, cfg: ClusterConfig, log: SimLogger): ClusterSim {
  const B = Math.max(3, Math.min(5, cfg.brokerCount));
  const P = Math.max(1, Math.min(6, cfg.partitions));
  const RF = Math.max(1, Math.min(B, cfg.replicationFactor));
  const cells = P <= 3 ? 7 : 5;
  const colW = cells * 0.9 + 1.5;
  const padW = 2.6 + P * colW + 0.2;

  const stats: ClusterStats = {
    acked: 0,
    rejected: 0,
    failed: 0,
    lostAcked: 0,
    elections: 0,
    unclean: 0,
    controllerElections: 0,
    isrShrinks: 0,
    read: 0,
  };
  const brokers: Broker[] = Array.from({ length: B }, (_, i) => ({
    id: 'b' + (i + 1),
    n: i + 1,
    status: 'up',
    slow: false,
    fenced: false,
    since: 0,
  }));
  const ctrls: Controller[] = [1, 2, 3].map((n) => ({ id: 'k' + n, n, up: true }));
  let active: string | null = 'k1';
  let ctrlEpoch = 1;
  let sent = 0;
  let selected: Broker | null = brokers[0] ?? null;
  const parts: Part[] = Array.from({ length: P }, (_, p) => {
    const replicas = Array.from({ length: RF }, (_, r) => cycle(brokers, p + r).id);
    return {
      p,
      replicas,
      leader: replicas[0] ?? null,
      isr: new Set(replicas),
      offline: false,
      lastHw: 0,
      caught: new Map(replicas.map((b) => [b, 0])),
      waiting: null,
      acked: new Set(),
      pos: 0,
    };
  });

  const broker = (id: string | null): Broker | undefined => brokers.find((b) => b.id === id);
  const reachable = (id: string | null): boolean => broker(id)?.status === 'up';
  const leaderOk = (pt: Part): boolean => !pt.offline && reachable(pt.leader);
  const quorum = (): boolean => ctrls.filter((c) => c.up).length >= 2;
  const ledBy = (b: Broker): Part[] => parts.filter((pt) => pt.leader === b.id && !pt.offline);
  const liveIsr = (pt: Part): string[] => [...pt.isr].filter(reachable);
  const underReplicated = (): number =>
    parts.filter((pt) => !pt.offline && liveIsr(pt).length < pt.replicas.length).length;

  /* ---------- décor ---------- */
  const rowY = (b: Broker): number => (b.n - 1) * ROW;
  const midY = ((B - 1) * ROW) / 2;
  const replicaLabel = (pt: Part, b: Broker): string => {
    if (pt.leader === b.id && !pt.offline) return `P${pt.p} ★ leader`;
    if (pt.offline && pt.leader === b.id) return `P${pt.p} · hors ligne`;
    return pt.isr.has(b.id) ? `P${pt.p}` : `P${pt.p} · hors ISR`;
  };
  const brokerBadge = (b: Broker): { badge: string | null; fill: string } => {
    if (b.status === 'down') return { badge: 'hors service', fill: COL.pink };
    if (b.status === 'isolated') return { badge: 'isolé du réseau', fill: COL.pink };
    if (b.fenced) return { badge: 'en attente du contrôleur', fill: COL.grey };
    const lead = ledBy(b).length;
    if (lead) return { badge: `★ leader ×${lead}`, fill: COL.yellow };
    return { badge: 'follower', fill: '#fff' };
  };
  const entities = (): Spec[] => {
    const E: Spec[] = [];
    E.push({
      id: 'pad-ctrl',
      type: 'pad',
      x: -10.2,
      y: -7.6,
      w: 9.6,
      d: 3.4,
      color: quorum() ? '#ebe5fb' : '#f8dbe2',
      dashed: !quorum(),
      label: quorum() ? 'quorum KRaft · __cluster_metadata' : 'quorum KRaft perdu',
      labelAt: 'back',
    });
    ctrls.forEach((c, i) => {
      E.push({
        id: c.id,
        type: 'block',
        icon: 'gear',
        x: -9.6 + i * 3.1,
        y: -7,
        w: 2.2,
        d: 2.2,
        color: c.up ? COL.purple : COL.grey,
        down: !c.up,
        label: `contrôleur ${c.n}`,
        dot: c.up ? COL.purple : null,
        badge: c.id === active ? '★ actif' : c.up ? 'votant' : 'arrêté',
        badgeFill: c.id === active ? COL.yellow : c.up ? '#fff' : COL.pink,
      });
    });
    brokers.forEach((b, i) => {
      const y = rowY(b),
        bad = b.status !== 'up';
      const { badge, fill } = brokerBadge(b);
      E.push({
        id: 'pad-' + b.id,
        type: 'pad',
        x: -0.7,
        y: y - 0.7,
        w: padW,
        d: 3.4,
        delay: i * 0.08,
        color: bad ? '#f8dbe2' : b.slow ? '#f7ecd2' : '#e2efd8',
        dashed: bad || b.fenced,
        ...(selected === b ? { stroke: COL.red } : {}),
      });
      E.push({
        id: b.id,
        type: 'server',
        x: 0,
        y,
        name: 'B' + b.n,
        delay: i * 0.08,
        color: ledBy(b).length ? COL.yellow : COL.blue,
        down: b.status === 'down',
        slow: b.slow,
        label: `broker ${b.n}` + (selected === b ? ' · ◎ ciblé' : ''),
        badge,
        badgeFill: fill,
      });
      for (const pt of parts)
        if (pt.replicas.includes(b.id))
          E.push({
            id: L(b.id, pt.p),
            type: 'log',
            x: 2.6 + pt.p * colW,
            y: y + 0.45,
            cells,
            group: 'p' + pt.p,
            down: bad,
            label: replicaLabel(pt, b),
            delay: i * 0.08 + 0.1,
          });
    });
    E.push({
      id: 'prod',
      type: 'block',
      icon: 'send',
      x: -8,
      y: midY - 1,
      color: COL.orange,
      label: 'producer · acks=' + cfg.acks,
      dot: COL.orange,
      note: cfg.acks === 'all' ? `min.insync.replicas=${cfg.minInsyncReplicas}` : null,
    });
    E.push({
      id: 'cons',
      type: 'block',
      icon: 'inbox',
      x: padW + 1.6,
      y: midY - 1,
      color: COL.green,
      labelAt: 'right',
      label: 'consumer · lus : ' + stats.read,
      dot: COL.green,
    });
    return E;
  };
  const links = (): LinkSpec[] => {
    const K: LinkSpec[] = [];
    const seen = new Set<string>();
    for (const pt of parts) {
      const ld = pt.leader;
      if (!ld || pt.offline) continue;
      for (const f of pt.replicas) {
        const id = `rep-${f}-${ld}`;
        if (f === ld || seen.has(id)) continue;
        seen.add(id);
        const fb = broker(f),
          lb = broker(ld);
        if (!fb || !lb) continue;
        const k = (fb.n + lb.n) % 3;
        K.push({
          id,
          from: f,
          fromAt: [-0.35 - 0.25 * k, 1],
          to: ld,
          toAt: [-0.35 - 0.25 * k, 1],
          via: 'direct',
          flow: fb.status === 'up' && lb.status === 'up',
          cut: fb.status === 'isolated' || lb.status === 'isolated',
        });
      }
    }
    return K;
  };
  const draw = (fit = false): void => {
    w.scene(entities(), links(), { fit });
    w.onPick(
      [
        ...brokers.map((b) => b.id),
        ...brokers.map((b) => 'pad-' + b.id),
        ...ctrls.map((c) => c.id),
      ],
      onPick,
    );
  };

  /* ---------- high watermark et ISR ---------- */
  const hwNow = (pt: Part): number => {
    const r = liveIsr(pt);
    return r.length ? Math.min(...r.map((b) => w.end(L(b, pt.p)))) : pt.lastHw;
  };
  const updateHw = (pt: Part): void => {
    if (leaderOk(pt)) pt.lastHw = Math.max(pt.lastHw, hwNow(pt));
    for (const b of pt.replicas)
      w.setHw(L(b, pt.p), reachable(b) ? Math.min(pt.lastHw, w.end(L(b, pt.p))) : null);
    const wt = pt.waiting;
    if (wt && pt.lastHw > wt.off && pt.leader) {
      pt.waiting = null;
      wt.hold.release();
      const ld = pt.leader;
      w.fly({ log: L(ld, pt.p) }, 'prod', {
        kind: 'ack',
        pop: false,
        onArrive: () => {
          pt.acked.add(wt.off);
          stats.acked++;
        },
      });
    }
  };
  const checkIsr = (pt: Part): void => {
    const ld = pt.leader;
    if (!ld || !leaderOk(pt)) return;
    const now = w.now();
    for (const f of pt.replicas) {
      if (f === ld) continue;
      const fb = broker(f);
      if (!fb) continue;
      if (pt.isr.has(f) && now - (pt.caught.get(f) ?? now) > cfg.replicaLagTimeMaxMs) {
        pt.isr.delete(f);
        stats.isrShrinks++;
        draw();
        w.flash(L(ld, pt.p), `broker ${fb.n} retiré de l'ISR de P${pt.p}`, COL.pink, { ms: 2200 });
        log(
          'warn',
          `P${pt.p} : broker ${fb.n} sort de l'ISR`,
          `Pas rattrapé le leader depuis plus de replica.lag.time.max.ms (${cfg.replicaLagTimeMaxMs} ms).`,
        );
        updateHw(pt);
      } else if (
        !pt.isr.has(f) &&
        reachable(f) &&
        !fb.fenced &&
        w.end(L(f, pt.p)) >= w.end(L(ld, pt.p))
      ) {
        pt.isr.add(f);
        draw();
        w.flash(L(f, pt.p), "rejoint l'ISR", COL.green);
        log('good', `P${pt.p} : broker ${fb.n} revient dans l'ISR`, 'Il a rattrapé le leader.');
        updateHw(pt);
      }
    }
  };

  /* ---------- contrôleur : détection, élections ---------- */
  function elect(pt: Part, why: string, preferred?: string): void {
    const ctrl = active;
    if (!ctrl || !quorum()) return;
    const old = pt.leader;
    // un leader qui s'arrête proprement est déjà retiré (fenced) : il n'est pas candidat
    const clean = [...pt.isr].filter((b) => reachable(b) && !broker(b)?.fenced);
    let next = preferred ? (clean.find((b) => b === preferred) ?? null) : (clean[0] ?? null);
    let unclean = false;
    if (!preferred && !next && cfg.uncleanLeaderElectionEnable) {
      next = pt.replicas.find((b) => reachable(b) && !broker(b)?.fenced) ?? null;
      unclean = next !== null;
    }
    if (!next) {
      if (preferred) return;
      if (!pt.offline) {
        pt.offline = true;
        draw();
        w.flash(ctrl, `P${pt.p} hors ligne : aucun réplica de l'ISR`, COL.pink, { ms: 2600 });
        log(
          'bad',
          `P${pt.p} hors ligne`,
          cfg.uncleanLeaderElectionEnable
            ? 'Aucun réplica vivant.'
            : "Aucun réplica de l'ISR n'est vivant et unclean.leader.election.enable=false : on préfère l'indisponibilité à la perte de données.",
        );
      }
      return;
    }
    const nb = next;
    const nbn = broker(nb)?.n ?? 0;
    w.fly(ctrl, nb, {
      color: COL.purple,
      text: `leader P${pt.p}`,
      dur: 1,
      onArrive: () => {
        if (
          preferred &&
          (active !== ctrl ||
            !quorum() ||
            pt.leader !== old ||
            pt.offline ||
            !reachable(nb) ||
            broker(nb)?.fenced ||
            !pt.isr.has(nb) ||
            !old ||
            w.end(L(nb, pt.p)) !== w.end(L(old, pt.p)))
        ) {
          log(
            'warn',
            `P${pt.p} : transfert différé`,
            'Le réplica préféré doit être disponible et entièrement à jour. Relancez le rééquilibrage après son rattrapage.',
          );
          return;
        }
        pt.leader = nb;
        pt.offline = false;
        if (!preferred && old && old !== nb) pt.isr.delete(old);
        stats.elections++;
        if (unclean) {
          stats.unclean++;
          pt.isr = new Set([nb]);
        }
        // ce que le nouveau leader n'a pas est perdu, même si c'était acquitté
        const end = w.end(L(nb, pt.p));
        const lost = [...pt.acked].filter((x) => x >= end);
        for (const x of lost) pt.acked.delete(x);
        stats.lostAcked += lost.length;
        if (unclean) pt.lastHw = Math.min(pt.lastHw, end);
        for (const b of pt.replicas)
          if (b !== nb && w.end(L(b, pt.p)) > end) w.truncate(L(b, pt.p), end);
        if (pt.waiting) {
          pt.waiting.hold.release();
          pt.waiting = null;
        }
        draw();
        w.flash(nb, `✓ leader de P${pt.p}`, unclean ? COL.pink : COL.green);
        log(
          unclean || lost.length ? 'bad' : 'good',
          `P${pt.p} : broker ${nbn} élu leader${unclean ? ' (élection impure)' : ''}`,
          `${why}.${unclean ? " Il n'était pas dans l'ISR : unclean.leader.election.enable=true privilégie la disponibilité." : ''}${lost.length ? ` ${lost.length} message(s) acquitté(s) perdu(s).` : ''}`,
        );
        if (lost.length)
          w.after(900, () => {
            w.flash(nb, `${lost.length} message(s) acquitté(s) perdu(s)`, COL.pink, { ms: 2600 });
          });
        updateHw(pt);
      },
    });
  }
  function rebalance(): void {
    if (!active || !quorum()) {
      log(
        'warn',
        'Rééquilibrage impossible',
        'Un contrôleur actif et une majorité du quorum KRaft sont nécessaires.',
      );
      return;
    }
    let transfers = 0;
    let deferred = 0;
    for (const pt of parts) {
      const preferred = pt.replicas[0];
      if (preferred === pt.leader && !pt.offline) continue;
      if (
        !preferred ||
        pt.offline ||
        !leaderOk(pt) ||
        !pt.leader ||
        !reachable(preferred) ||
        broker(preferred)?.fenced ||
        !pt.isr.has(preferred) ||
        w.end(L(preferred, pt.p)) !== w.end(L(pt.leader, pt.p))
      ) {
        deferred++;
        continue;
      }
      elect(pt, 'rééquilibrage vers le réplica préféré', preferred);
      transfers++;
    }
    log(
      deferred ? 'warn' : 'good',
      'Rééquilibrage des leaders',
      `${transfers} transfert(s) lancé(s), ${deferred} partition(s) en attente d'un réplica préféré disponible et à jour.${!transfers && !deferred ? ' Les leaders sont déjà répartis selon la topologie initiale.' : ''}`,
    );
  }
  const balancing = createActor(
    setup({
      types: { events: {} as { type: 'REBALANCE' } | { type: 'DONE' } },
      actions: {
        rebalance: () => {
          rebalance();
          w.after(1100, () => balancing.send({ type: 'DONE' }));
        },
      },
    }).createMachine({
      initial: 'idle',
      states: {
        idle: { on: { REBALANCE: { target: 'balancing', actions: 'rebalance' } } },
        balancing: { on: { DONE: 'idle' } },
      },
    }),
  ).start();
  w.onReset(() => balancing.stop());

  /** Le contrôleur actif tient compte des brokers qui ne répondent plus. */
  function detect(b: Broker): void {
    const since = b.since;
    w.after(SESSION_MS, () => {
      if (b.status === 'up' || b.since !== since || b.fenced) return;
      fence(b, `broker ${b.n} ne répond plus (broker.session.timeout.ms)`);
    });
  }
  function fence(b: Broker, why: string): void {
    const ctrl = active;
    if (!ctrl || !quorum()) {
      log(
        'bad',
        `Panne du broker ${b.n} non traitée`,
        "Sans quorum KRaft, personne ne peut retirer le broker ni élire de nouveaux leaders. Les partitions qu'il dirigeait restent indisponibles.",
      );
      return;
    }
    b.fenced = true;
    w.flash(ctrl, why, COL.pink, { ms: 2000 });
    for (const pt of parts) if (pt.leader !== b.id) pt.isr.delete(b.id);
    draw();
    for (const pt of parts) {
      if (pt.leader === b.id) elect(pt, why);
      else updateHw(pt);
    }
  }
  /** Après une élection du contrôleur ou un retour de broker : rattrape ce qui n'a pas été traité. */
  function reconcile(): void {
    if (!active || !quorum()) return;
    for (const b of brokers) if (b.status !== 'up' && !b.fenced) fence(b, `broker ${b.n} absent`);
    for (const pt of parts) if (pt.offline) elect(pt, 'un réplica revient');
  }
  function controllerDown(c: Controller): void {
    if (!c.up) return;
    c.up = false;
    w.burst(c.id, 'fail');
    w.flash(c.id, 'panne !', COL.pink);
    const wasActive = active === c.id;
    if (wasActive) active = null;
    draw();
    if (!quorum()) {
      active = null;
      draw();
      log(
        'bad',
        'Quorum KRaft perdu',
        'Moins de 2 contrôleurs sur 3 : plus aucune décision de métadonnées. Les leaders en place continuent de servir, mais aucune panne ne sera réparée.',
      );
      return;
    }
    if (!wasActive) {
      log('warn', `Contrôleur ${c.n} arrêté`, 'Le quorum tient toujours (2 sur 3).');
      return;
    }
    log(
      'warn',
      `Contrôleur actif ${c.n} en panne`,
      'Les contrôleurs restants votent pour un nouveau leader du quorum.',
    );
    w.after(1200, electController);
  }
  function electController(): void {
    if (active || !quorum()) return;
    const up = ctrls.filter((c) => c.up);
    const next = up[0];
    if (!next) return;
    const voters = up.slice(1);
    let left = voters.length;
    const done = (): void => {
      if (--left > 0) return;
      active = next.id;
      ctrlEpoch++;
      stats.controllerElections++;
      draw();
      w.flash(next.id, `★ contrôleur actif (epoch ${ctrlEpoch})`, COL.green);
      log(
        'good',
        `Contrôleur ${next.n} élu (epoch ${ctrlEpoch})`,
        'Il relit le journal __cluster_metadata et reprend la surveillance des brokers.',
      );
      reconcile();
    };
    if (!left) {
      left = 1;
      done();
      return;
    }
    for (const v of voters)
      w.fly(next.id, v.id, {
        kind: 'req',
        text: 'vote ?',
        color: COL.purple,
        dur: 0.6,
        pop: false,
        onArrive: () => {
          w.fly(v.id, next.id, {
            kind: 'ack',
            text: 'oui',
            dur: 0.6,
            pop: false,
            onArrive: done,
            onDrop: done,
          });
        },
        onDrop: done,
      });
  }
  function controllerUp(c: Controller): void {
    if (c.up) return;
    c.up = true;
    draw();
    w.flash(c.id, 'redémarre et rattrape le journal', COL.yellow);
    log(
      'info',
      `Contrôleur ${c.n} redémarre`,
      active ? 'Il redevient votant.' : 'Le quorum est rétabli : élection du contrôleur actif.',
    );
    if (!active) w.after(800, electController);
  }

  /* ---------- pannes de broker ---------- */
  function down(b: Broker, status: Status, why: string): void {
    if (b.status !== 'up') return;
    b.status = status;
    b.since = w.now();
    for (const pt of parts)
      if (pt.leader === b.id && pt.waiting) {
        pt.waiting.hold.release();
        pt.waiting = null;
      }
    draw();
    if (status === 'down') w.burst(b.id, 'fail');
    w.flash(b.id, why, COL.pink);
    detect(b);
  }
  function crash(b: Broker): void {
    const led = ledBy(b).length;
    down(b, 'down', 'crash !');
    log(
      'bad',
      `Crash du broker ${b.n}`,
      `${led ? `Il dirigeait ${led} partition(s) : indisponibles jusqu'à la détection par le contrôleur (${SESSION_MS} ms). ` : ''}${cfg.acks === '1' ? 'Avec acks=1, ce qui n’était pas encore répliqué sera perdu.' : ''}`,
    );
  }
  function isolate(b: Broker): void {
    down(b, 'isolated', 'coupé du réseau');
    log(
      'bad',
      `Broker ${b.n} isolé du réseau`,
      'Il tourne toujours mais ne joint plus ni le contrôleur ni les autres brokers : le contrôleur le retire comme s’il était tombé.',
    );
  }
  function shutdown(b: Broker): void {
    if (b.status !== 'up') return;
    const ctrl = active;
    if (!ctrl || !quorum()) {
      crash(b);
      return;
    }
    w.flash(b.id, 'arrêt propre : transfert des leaders', COL.yellow, { ms: 1800 });
    log(
      'info',
      `Arrêt propre du broker ${b.n}`,
      'Controlled shutdown : le contrôleur déplace d’abord ses leaders vers d’autres réplicas de l’ISR, sans interruption ni perte.',
    );
    b.fenced = true;
    for (const pt of parts) if (pt.leader !== b.id) pt.isr.delete(b.id);
    for (const pt of ledBy(b)) elect(pt, `arrêt propre du broker ${b.n}`);
    w.after(1400, () => {
      if (b.status !== 'up') return;
      b.status = 'down';
      b.since = w.now();
      for (const pt of parts) pt.isr.delete(b.id);
      draw();
    });
  }
  function restart(b: Broker): void {
    if (b.status === 'up' && !b.fenced) return;
    b.status = 'up';
    b.slow = false;
    b.fenced = false;
    b.since = w.now();
    // un réplica qui revient tronque ce qui n'est pas validé, puis rattrape le leader
    let truncated = false;
    for (const pt of parts) {
      if (!pt.replicas.includes(b.id)) continue;
      pt.caught.set(b.id, w.now());
      if (pt.leader === b.id) continue;
      const ld = pt.leader;
      const keep = ld && reachable(ld) ? Math.min(pt.lastHw, w.end(L(ld, pt.p))) : pt.lastHw;
      if (w.end(L(b.id, pt.p)) > keep) {
        w.truncate(L(b.id, pt.p), keep);
        truncated = true;
      }
    }
    draw();
    w.flash(b.id, truncated ? 'tronque au HW puis rattrape' : 'redémarre et rattrape', COL.yellow);
    log(
      'info',
      `Broker ${b.n} de retour`,
      'Il se réenregistre auprès du contrôleur ; ses réplicas rattrapent les leaders avant de revenir dans l’ISR.',
    );
    w.after(600, reconcile);
  }
  function toggleSlow(b: Broker): void {
    b.slow = !b.slow;
    draw();
    w.flash(
      b.id,
      b.slow ? 'disque saturé : réplication lente' : 'vitesse normale',
      b.slow ? COL.yellow : COL.green,
    );
    log(
      b.slow ? 'warn' : 'good',
      b.slow ? `Broker ${b.n} ralenti` : `Broker ${b.n} rétabli`,
      b.slow
        ? `Ses fetchs traînent : il sortira de l'ISR après replica.lag.time.max.ms (${cfg.replicaLagTimeMaxMs} ms).`
        : undefined,
    );
  }

  /* ---------- producer ---------- */
  let rr = 0;
  w.every(
    () => (cfg.writeRatePerSec > 0 ? 1000 / cfg.writeRatePerSec : 400),
    () => {
      if (cfg.writeRatePerSec <= 0) return;
      let pt: Part | undefined;
      for (let k = 0; k < P; k++) {
        const c = parts[(rr + k) % P];
        if (c && !c.waiting) {
          pt = c;
          rr = (rr + k + 1) % P;
          break;
        }
      }
      if (!pt) return;
      write(pt);
    },
    500,
  );
  function write(pt: Part): void {
    const color = cycle(KEYS, sent++);
    const ld = pt.leader;
    if (pt.offline || !ld) {
      stats.failed++;
      w.burst('prod', 'fail');
      w.flash('prod', `P${pt.p} : pas de leader`, COL.pink, { ms: 1200 });
      return;
    }
    if (!reachable(ld)) {
      stats.failed++;
      w.fly('prod', { log: L(ld, pt.p) }, { color, failAt: 0.7 });
      return;
    }
    w.fly(
      'prod',
      { log: L(ld, pt.p) },
      {
        color,
        onArrive: () => {
          if (!reachable(ld) || pt.leader !== ld) {
            w.burst(ld, 'fail');
            stats.failed++;
            return;
          }
          if (cfg.acks === 'all' && liveIsr(pt).length < cfg.minInsyncReplicas) {
            stats.rejected++;
            w.burst(L(ld, pt.p), 'fail');
            if (stats.rejected % 4 === 1) {
              w.flash(L(ld, pt.p), 'NotEnoughReplicas : écriture refusée', COL.pink, { ms: 1600 });
              log(
                'bad',
                `P${pt.p} : NotEnoughReplicasException`,
                `ISR = ${liveIsr(pt).length} < min.insync.replicas = ${cfg.minInsyncReplicas} : avec acks=all, le leader refuse l'écriture plutôt que de la confier à trop peu de copies.`,
              );
            }
            w.fly({ log: L(ld, pt.p) }, 'prod', { kind: 'ack', pop: false, color: COL.pink });
            return;
          }
          const off = w.append(L(ld, pt.p), { color });
          if (cfg.acks === 'all') pt.waiting = { off, hold: w.hold('prod', color) };
          else if (cfg.acks === '0') {
            pt.acked.add(off);
            stats.acked++;
          } else
            w.fly({ log: L(ld, pt.p) }, 'prod', {
              kind: 'ack',
              pop: false,
              onArrive: () => {
                pt.acked.add(off);
                stats.acked++;
              },
            });
          updateHw(pt);
        },
      },
    );
  }

  /* ---------- followers : un fetch par paire follower → leader ---------- */
  function fetch(f: Broker): void {
    if (f.status !== 'up' || f.fenced) return;
    const byLeader = new Map<string, Part[]>();
    for (const pt of parts) {
      const ld = pt.leader;
      if (!ld || ld === f.id || !pt.replicas.includes(f.id) || !leaderOk(pt)) continue;
      byLeader.set(ld, [...(byLeader.get(ld) ?? []), pt]);
    }
    for (const [ld, pts] of byLeader) {
      const link = `rep-${f.id}-${ld}`;
      const dur = f.slow ? 1.4 : 0.45;
      w.send(link, {
        kind: 'req',
        pop: false,
        dur,
        onArrive: () => {
          const copy = pts
            .filter((pt) => pt.leader === ld && leaderOk(pt))
            .map((pt) => {
              const fe = w.end(L(f.id, pt.p)),
                n = Math.min(f.slow ? 1 : 4, w.end(L(ld, pt.p)) - fe);
              if (n <= 0) pt.caught.set(f.id, w.now());
              const recs =
                n > 0 ? w.recs(L(ld, pt.p)).filter((r) => r.off >= fe && r.off < fe + n) : [];
              return { pt, recs };
            })
            .filter((c) => c.recs.length);
          const total = copy.reduce((s, c) => s + c.recs.length, 0);
          if (!total) return;
          w.send(link, {
            kind: 'drone',
            back: true,
            color: copy[0]?.recs.at(-1)?.color,
            text: '×' + total,
            // le drone décolle et se pose : un peu plus lent que la requête de fetch
            dur: dur * 1.6,
            onArrive: () => {
              if (f.status !== 'up') return;
              for (const { pt, recs } of copy) {
                for (const r of recs)
                  if (w.end(L(f.id, pt.p)) === r.off)
                    w.append(L(f.id, pt.p), r.color ? { color: r.color } : {});
                const lead = pt.leader;
                if (lead && w.end(L(f.id, pt.p)) >= w.end(L(lead, pt.p)))
                  pt.caught.set(f.id, w.now());
                updateHw(pt);
                checkIsr(pt);
              }
            },
          });
        },
      });
    }
  }
  for (const f of brokers) {
    const loop = (): void => {
      w.after(f.slow ? 2600 : 700, () => {
        fetch(f);
        loop();
      });
    };
    w.after(300 + 150 * f.n, loop);
  }
  w.every(
    300,
    () => {
      for (const pt of parts) checkIsr(pt);
    },
    1000,
  );
  // heartbeats des brokers vers le contrôleur actif
  w.every(
    1500,
    () => {
      const ctrl = active;
      if (!ctrl) return;
      brokers.forEach((b, i) => {
        if (b.status === 'down' || b.fenced) return;
        w.after(i * 80, () => {
          w.fly(b.id, ctrl, {
            kind: 'req',
            color: '#d9d2c3',
            dur: 0.7,
            pop: false,
            lift: 30,
            ...(b.status === 'isolated' ? { failAt: 0.4 } : {}),
          });
        });
      });
    },
    800,
  );

  /* ---------- consumer : lit jusqu'au high watermark ---------- */
  let crr = 0;
  w.every(
    650,
    () => {
      for (let k = 0; k < P; k++) {
        const pt = parts[(crr + k) % P];
        const ld = pt?.leader;
        if (!pt || !ld || !leaderOk(pt) || pt.pos >= pt.lastHw) continue;
        crr = (crr + k + 1) % P;
        const rec = w.rec(L(ld, pt.p), pt.pos);
        const from = { log: L(ld, pt.p), off: pt.pos };
        pt.pos++;
        w.fly(from, 'cons', {
          color: rec?.color ?? COL.grey,
          dur: 0.7,
          onArrive: () => {
            stats.read++;
            w.set('cons', { label: 'consumer · lus : ' + stats.read });
          },
        });
        return;
      }
    },
    900,
  );

  /* ---------- clics dans la scène ---------- */
  function onPick(id: string): void {
    const c = ctrls.find((x) => x.id === id);
    if (c) {
      if (c.up) controllerDown(c);
      else controllerUp(c);
      return;
    }
    const b = broker(id.replace(/^pad-/, ''));
    if (!b) return;
    if (selected !== b) {
      selected = b;
      draw();
      w.flash(b.id, 'ciblé par les incidents', '#fff', { ms: 1000 });
      return;
    }
    if (b.status === 'up' && !b.fenced) crash(b);
    else restart(b);
  }
  const withTarget = (fn: (b: Broker) => void) => (): void => {
    if (selected) fn(selected);
  };

  /* ---------- démarrage ---------- */
  draw(true);
  const PREFILL = 3;
  for (const pt of parts) {
    const recs = Array.from({ length: PREFILL }, (_, i) => ({ color: cycle(KEYS, i + pt.p) }));
    for (const b of pt.replicas) w.fill(L(b, pt.p), recs);
    pt.lastHw = PREFILL;
    pt.pos = PREFILL;
    for (const o of recs.keys()) pt.acked.add(o);
    updateHw(pt);
  }
  log(
    'info',
    'Cluster KRaft prêt',
    `${B} brokers, ${P} partition(s), replication.factor=${RF}, min.insync.replicas=${cfg.minInsyncReplicas}, acks=${cfg.acks}. Cliquez sur un broker pour le cibler, une seconde fois pour le crasher ; sur un contrôleur pour l'arrêter.`,
  );
  if (cfg.minInsyncReplicas > RF)
    log(
      'warn',
      'min.insync.replicas > replication.factor',
      'Avec acks=all, aucune écriture ne pourra jamais réussir.',
    );

  w.watch([
    ['ack', 'Écritures acquittées', () => stats.acked],
    [
      'rej',
      'Refusées (NotEnoughReplicas)',
      () => [stats.rejected, stats.rejected ? 'bad' : 'good'] as const,
    ],
    [
      'fail',
      'Échecs (pas de leader)',
      () => [stats.failed, stats.failed ? 'warn' : 'good'] as const,
    ],
    [
      'lost',
      'Acquittées puis perdues',
      () => [stats.lostAcked, stats.lostAcked ? 'bad' : 'good'] as const,
    ],
    [
      'urp',
      'Sous-répliquées',
      () => {
        const u = underReplicated();
        return [`${u} / ${P}`, u ? 'warn' : 'good'] as const;
      },
    ],
    [
      'off',
      'Hors ligne',
      () => {
        const o = parts.filter((pt) => pt.offline).length;
        return [o, o ? 'bad' : 'good'] as const;
      },
    ],
    [
      'el',
      'Élections',
      () => (stats.unclean ? `${stats.elections} (${stats.unclean} impures)` : stats.elections),
    ],
    [
      'ctrl',
      'Contrôleur',
      () => {
        const c = ctrls.find((x) => x.id === active);
        return c
          ? ([`n°${c.n} · epoch ${ctrlEpoch}`, 'good'] as const)
          : (['aucun', 'bad'] as const);
      },
    ],
  ]);
  w.controls([
    { label: 'Crash', danger: true, fn: withTarget(crash) },
    { label: 'Arrêt propre', fn: withTarget(shutdown) },
    { label: 'Isoler du réseau', danger: true, fn: withTarget(isolate) },
    {
      label: 'Ralentir la réplication',
      on: () => selected?.slow ?? false,
      fn: withTarget(toggleSlow),
    },
    { label: 'Redémarrer', fn: withTarget(restart) },
    { label: 'Rééquilibrer les leaders', fn: () => balancing.send({ type: 'REBALANCE' }) },
    {
      label: 'Panne du contrôleur actif',
      danger: true,
      fn: () => {
        const c = ctrls.find((x) => x.id === active);
        if (c) controllerDown(c);
      },
    },
    {
      label: 'Redémarrer les contrôleurs',
      fn: () => {
        for (const c of ctrls) controllerUp(c);
      },
    },
  ]);
  w.legend([
    [COL.orange, 'message'],
    ['#fff', 'fetch · heartbeat', 'signal'],
    [COL.green, 'acquittement', 'signal'],
    [COL.purple, 'décision du contrôleur'],
    [COL.red, 'HW = high watermark'],
  ]);

  return {
    stats,
    refresh() {
      draw();
    },
    fault(n, fault) {
      const b = brokers.find((x) => x.n === n);
      if (!b) return;
      if (fault === 'crashed') crash(b);
      else if (fault === 'isolated') isolate(b);
      else if (!b.slow) toggleSlow(b);
    },
    selectedName: () => (selected ? `broker ${selected.n}` : null),
  };
}
