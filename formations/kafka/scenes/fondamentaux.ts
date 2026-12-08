/*
 * Scène « Les fondamentaux » : commit log, partitions, cluster, segments, compaction, KRaft.
 * Une fonction par étape de src/cours/01-fondamentaux.md.
 */
import {
  defineScene,
  type BlockSpec,
  type CardSpec,
  type Legend,
  type LogSpec,
  type ServerSpec,
  type Spec,
} from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { COL } from '@zenika-visual-training/engine/iso';
import { KEYC, keyColor, NULLC, pick, partOf, pad20, cycle, type Key } from './lib/kit';

const K3: readonly Key[] = ['alice', 'chloe', 'gina', 'hugo', 'emma']; // P0 : alice, hugo · P1 : chloe, emma · P2 : gina
const KEY_LEGEND: Legend = K3.map((k) => [KEYC[k], 'clé ' + k] as const);
/** Écart en y entre deux partitions : laisse la place aux curseurs de lecture posés devant chaque log. */
const PART_GAP = 2.1;

/* ---------- décor ---------- */
const server = (n: number, y: number, o: Partial<ServerSpec> = {}): ServerSpec => ({
  id: 'b' + n,
  type: 'server',
  x: 0,
  y,
  name: 'B' + n,
  label: 'broker ' + n,
  color: COL.blue,
  delay: (n - 1) * 0.1,
  ...o,
});
const log = (p: number, y: number, o: Partial<LogSpec> = {}): LogSpec => ({
  id: 'p' + p,
  type: 'log',
  x: 2.6,
  y,
  cells: 12,
  label: 'P' + p,
  labelAt: 'end',
  delay: 0.1 + p * 0.08,
  ...o,
});
const prod = (y = -0.6): BlockSpec => ({
  id: 'prod',
  type: 'block',
  icon: 'send',
  x: -6.2,
  y,
  color: COL.orange,
  label: 'producer',
  dot: COL.orange,
});
const cons = (o: Partial<BlockSpec> = {}): BlockSpec => ({
  id: 'cons',
  type: 'block',
  icon: 'inbox',
  x: 18,
  y: -0.6,
  color: COL.green,
  label: 'consumer',
  labelAt: 'right',
  dot: COL.green,
  ...o,
});

/* trois brokers, une partition chacun */
const ROWS = [-4.5, 0, 4.5] as const;
const threeBrokers = (): Spec[] => ROWS.flatMap((y, i) => [server(i + 1, y), log(i, y + 0.45)]);

/* ---------- flux producer → partitions → consumer ---------- */
interface FlowOptions {
  parts?: number;
  keys?: readonly Key[];
  /** Intervalles de production et de consommation, en ms. */
  rate?: number;
  crate?: number;
  prefill?: number;
  startPos?: number;
  consumer?: boolean;
}
interface Flow {
  /** Messages produits, lus. */
  readonly n: number;
  readonly read: number;
  /** Position du consumer par partition. */
  readonly pos: readonly number[];
  /** La production est-elle active ? */
  burst: boolean;
  lag(): number;
}

function flow(w: World, o: FlowOptions): Flow {
  const parts = o.parts ?? 1,
    lid = (p: number): string => 'p' + p,
    keys = o.keys ?? K3;
  const pos = Array<number>(parts).fill(o.startPos ?? 1);
  let n = 0,
    read = 0,
    rr = 0;
  const st: Flow = {
    get n() {
      return n;
    },
    get read() {
      return read;
    },
    pos,
    burst: true,
    lag() {
      let l = 0;
      for (let p = 0; p < parts; p++) l += w.end(lid(p)) - (pos[p] ?? 0);
      return l;
    },
  };
  for (let p = 0; p < parts; p++) {
    const ks = keys.filter((k) => parts === 1 || partOf(k, parts) === p);
    w.fill(
      lid(p),
      Array.from({ length: o.prefill ?? 3 }, (_, i) => {
        const k = cycle(ks, i);
        return { color: keyColor(k), key: k };
      }),
    );
  }
  const produce = (k: Key = pick(keys)): void => {
    const p = parts === 1 ? 0 : partOf(k, parts),
      color = keyColor(k);
    w.pulse('prod');
    w.fly(
      'prod',
      { log: lid(p) },
      {
        color,
        dur: 0.7,
        onArrive: () => {
          w.append(lid(p), { color, key: k });
          n++;
        },
      },
    );
  };
  w.every(
    o.rate ?? 900,
    () => {
      if (st.burst) produce();
    },
    300,
  );
  if (o.consumer !== false) {
    const mark = (p: number): void => {
      w.cursor(lid(p), 'c', { off: pos[p] ?? 0, color: COL.greenD });
    };
    for (let p = 0; p < parts; p++) mark(p);
    w.every(
      o.crate ?? 700,
      () => {
        for (let k = 0; k < parts; k++) {
          const p = (rr + k) % parts,
            off = pos[p] ?? 0;
          if (off >= w.end(lid(p))) continue;
          rr = p + 1;
          pos[p] = off + 1;
          mark(p);
          w.fly({ log: lid(p), off }, 'cons', {
            color: w.rec(lid(p), off)?.color ?? COL.grey,
            dur: 0.7,
            onArrive: () => {
              read++;
              w.pulse('cons');
            },
          });
          return;
        }
      },
      900,
    );
  }
  return st;
}

export default defineScene({
  legend: KEY_LEGEND,
  steps: {
    log(w) {
      w.scene([server(1, 0), log(0, 0.45), prod(), cons()], [], { fit: true });
      const st = flow(w, { rate: 1000, crate: 800, keys: ['alice', 'chloe', 'gina', 'hugo'] });
      w.legend([
        [KEYC.alice, 'message'],
        [COL.greenD, '▲ position du consumer'],
      ]);
      w.watch([
        ['fin', 'Offset de fin', () => w.end('p0')],
        ['pos', 'Position du consumer', () => st.pos[0] ?? 0],
      ]);
    },

    independants(w) {
      w.scene(
        [
          server(1, 0),
          log(0, 0.45, { cells: 14 }),
          prod(),
          {
            id: 'consA',
            type: 'block',
            icon: 'inbox',
            x: 19.5,
            y: -3.4,
            color: COL.blue,
            label: 'consumer A · rapide',
            labelAt: 'right',
            dot: '#4f86d6',
          },
          {
            id: 'consB',
            type: 'block',
            icon: 'inbox',
            x: 19.5,
            y: 2.4,
            color: COL.orange,
            label: 'consumer B · lent',
            labelAt: 'right',
            dot: '#e0823d',
          },
        ],
        [],
        { fit: true },
      );
      const st = flow(w, {
        rate: 650,
        consumer: false,
        keys: ['alice', 'chloe', 'gina', 'hugo'],
        prefill: 4,
      });
      interface Reader {
        id: 'consA' | 'consB';
        pos: number;
        color: string;
        row: number;
        label: string;
        every: number;
        busy: boolean;
      }
      const readers: Reader[] = [
        { id: 'consA', pos: 2, color: '#4f86d6', row: 0, label: 'A', every: 350, busy: false },
        { id: 'consB', pos: 1, color: '#e0823d', row: 1, label: 'B', every: 1150, busy: false },
      ];
      const [A, B] = readers as [Reader, Reader];
      const mark = (c: Reader): void => {
        w.cursor('p0', c.id, {
          off: c.pos,
          color: c.color,
          row: c.row,
          label: c.label,
          lcolor: c.color,
        });
      };
      readers.forEach(mark);
      const phase = (): void => {
        st.burst = !st.burst;
        w.flash(
          'prod',
          st.burst ? 'rafale de commandes' : 'pause : plus rien à écrire',
          st.burst ? COL.yellow : '#fff',
          { ms: 2200 },
        );
        w.after(st.burst ? 7000 : 9000, phase);
      };
      w.after(7000, phase);
      for (const c of readers) {
        w.every(c.every, () => {
          if (c.busy || c.pos >= w.end('p0')) return;
          const off = c.pos;
          c.busy = true;
          w.fly({ log: 'p0', off }, c.id, {
            color: w.rec('p0', off)?.color ?? COL.grey,
            dur: 0.7,
            onArrive: () => {
              c.pos = off + 1;
              c.busy = false;
              mark(c);
              w.pulse(c.id);
            },
          });
        });
      }
      w.legend([
        ['#4f86d6', '▲ consumer A (rapide)'],
        ['#e0823d', '▲ consumer B (lent)'],
      ]);
      w.watch([
        ['prod', 'Producer', () => (st.burst ? (['rafale', 'warn'] as const) : 'en pause')],
        ['fin', 'Fin du log', () => w.end('p0')],
        ['la', 'Lag consumer A', () => [w.end('p0') - A.pos, 'good'] as const],
        [
          'lb',
          'Lag consumer B',
          () => {
            const l = w.end('p0') - B.pos;
            return [l, l > 6 ? 'warn' : 'good'] as const;
          },
        ],
      ]);
    },

    partitions(w) {
      w.scene(
        [
          {
            id: 'pad-b1',
            type: 'pad',
            x: -0.7,
            y: -0.7,
            w: 18,
            d: 2 * PART_GAP + 2.5,
            label: 'broker 1 · topic commandes',
            labelAt: 'back',
          },
          server(1, PART_GAP - 0.45, { label: null }),
          log(0, 0),
          log(1, PART_GAP),
          log(2, 2 * PART_GAP),
          prod(PART_GAP - 1),
          cons({ y: PART_GAP - 1 }),
        ],
        [],
        { fit: true },
      );
      const st = flow(w, { parts: 3, rate: 650, crate: 450 });
      w.legend([...KEY_LEGEND, [COL.greenD, '▲ position du consumer']]);
      w.watch([
        ['p0', 'Partition 0', () => w.end('p0')],
        ['p1', 'Partition 1', () => w.end('p1')],
        ['p2', 'Partition 2', () => w.end('p2')],
        ['lus', 'Lus par le consumer', () => st.read],
      ]);
    },

    cluster(w) {
      w.scene([...threeBrokers(), prod(), cons()], [], { fit: true });
      const st = flow(w, { parts: 3, rate: 550, crate: 380 });
      w.watch([
        ['b', 'Brokers', () => '3'],
        ['p', 'Partitions', () => 'P0, P1, P2'],
        ['n', 'Messages écrits', () => st.n],
        ['lag', 'Lag du consumer', () => st.lag()],
      ]);
    },

    segments(w) {
      const SEG = 5,
        KEEP = 3;
      interface Segment {
        base: number;
        n: number;
      }
      let segs: Segment[] = [{ base: 0, n: 0 }];
      let deleted = 0;
      const active = (): Segment => cycle(segs, -1);
      const slot = (i: number): { x: number; y: number } => ({ x: 7.6 + i * 4, y: 12.6 - i * 4 });
      const card = (s: Segment, i: number): CardSpec => {
        const isActive = s === active(),
          p = pad20(s.base);
        return {
          id: 'seg' + s.base,
          type: 'card',
          ...slot(i),
          w: 182,
          h: 126,
          fill: isActive ? COL.yellow : '#fff',
          title: isActive ? 'segment actif' : 'segment fermé',
          fs: 9.5,
          lh: 15,
          lines: [
            p + '.log',
            p + '.index',
            p + '.timeindex',
            '',
            [[`offsets ${s.base} → ${s.base + Math.max(0, s.n - 1)}`, undefined, true]],
          ],
        };
      };
      const draw = (fit = false): void => {
        w.scene(
          [
            server(1, 0),
            log(0, 0.45, { cells: 16, seg: SEG, keepFirst: true, label: 'P0 · commandes-0' }),
            prod(),
            ...segs.map(card),
          ],
          [],
          { fit },
        );
      };
      draw(true);
      w.every(
        700,
        () => {
          const k = pick(K3),
            color = keyColor(k);
          w.pulse('prod');
          w.fly(
            'prod',
            { log: 'p0' },
            {
              color,
              dur: 0.6,
              onArrive: () => {
                const off = w.append('p0', { color, key: k });
                const a = active();
                a.n++;
                w.fly({ log: 'p0', off }, 'seg' + a.base, {
                  toAt: 't',
                  color,
                  r: 4,
                  dur: 0.5,
                  pop: false,
                });
                if (a.n < SEG) {
                  draw();
                  return;
                }
                w.flash('seg' + a.base, 'segment plein : on en ouvre un nouveau', COL.yellow, {
                  ms: 1400,
                });
                segs.push({ base: off + 1, n: 0 });
                const [old, ...kept] = segs;
                if (segs.length <= KEEP || !old) {
                  draw();
                  return;
                }
                segs = kept;
                deleted++;
                w.flash('seg' + old.base, 'rétention dépassée : segment supprimé', COL.pink, {
                  ms: 1400,
                });
                w.after(700, () => {
                  w.dropBefore('p0', segs[0]?.base ?? 0);
                  draw();
                });
              },
            },
          );
        },
        300,
      );
      w.legend([
        [COL.yellow, 'segment actif'],
        ['#fff', 'segment fermé'],
      ]);
      w.watch([
        ['fin', 'Offset de fin', () => w.end('p0')],
        ['seg', 'Segments sur disque', () => segs.length],
        ['vieux', 'Plus ancien offset', () => segs[0]?.base ?? 0],
        ['sup', 'Segments supprimés', () => deleted],
      ]);
    },

    compaction(w) {
      const KEYS8: readonly Key[] = [
        'alice',
        'bob',
        'chloe',
        'dan',
        'emma',
        'farid',
        'gina',
        'hugo',
      ];
      const WEIGHTED: readonly Key[] = [
        'alice',
        'alice',
        'alice',
        'chloe',
        'chloe',
        'chloe',
        'bob',
        'bob',
        'emma',
        'emma',
        'gina',
        'gina',
        'hugo',
        'hugo',
        'dan',
        'farid',
      ];
      const letter = (k: string): string => k.charAt(0).toUpperCase();
      w.scene(
        [
          server(1, 0),
          log(0, 0.45, { cells: 24, keepFirst: true }),
          prod(),
          {
            id: 'cleaner',
            type: 'block',
            icon: 'compress',
            x: 10,
            y: 4.6,
            w: 2.6,
            color: COL.purple,
            label: 'log cleaner · thread du broker 1',
            dot: COL.purple,
          },
        ],
        [],
        { fit: true },
      );
      w.fill(
        'p0',
        KEYS8.map((k) => ({ key: k, color: keyColor(k), label: letter(k) })),
      );
      let passes = 0,
        tombPending = false;
      const write = (k: Key, tomb = false): void => {
        const color = tomb ? NULLC : keyColor(k);
        w.pulse('prod');
        w.fly(
          'prod',
          { log: 'p0' },
          {
            color,
            dur: 0.6,
            text: tomb ? `${k} = null` : null,
            onArrive: () => {
              w.append('p0', { key: k, color, label: letter(k), dup: tomb, tomb });
            },
          },
        );
      };
      w.every(
        520,
        () => {
          write(pick(tombPending ? WEIGHTED.filter((k) => k !== 'bob') : WEIGHTED));
        },
        400,
      );
      const clean = (): void => {
        const recs = w.recs('p0'),
          closed = w.end('p0') - 4; // les 4 derniers offsets : segment actif, jamais compacté
        const lastBy = new Map<string | null | undefined, number>();
        for (const r of recs) lastBy.set(r.key, r.off);
        const gone = new Set(
          recs
            .filter((r) => r.off < closed && (r.off < (lastBy.get(r.key) ?? 0) || r.tomb))
            .map((r) => r.off),
        );
        // un tombstone fermé emporte toute la clé
        for (const r of recs)
          if (r.tomb && r.off < closed) for (const x of recs) if (x.key === r.key) gone.add(x.off);
        w.fly({ log: 'p0', off: closed - 1 }, 'cleaner', {
          kind: 'batch',
          color: '#fff',
          text: 'relit les segments fermés',
          dur: 0.8,
          onArrive: () => {
            w.pulse('cleaner');
            w.updateRecs('p0', (r) => (gone.has(r.off) ? { ...r, ghost: true } : r));
            w.after(1000, () => {
              const before = w.recs('p0').length;
              w.updateRecs('p0', (r) => (gone.has(r.off) ? null : r));
              passes++;
              const after = w.recs('p0');
              if (tombPending && !after.some((r) => r.key === 'bob')) {
                w.flash('cleaner', 'clé bob effacée', COL.pink, { ms: 1800 });
                tombPending = false;
              } else
                w.flash('cleaner', `${before} → ${after.length} messages`, COL.green, { ms: 1500 });
            });
          },
        });
      };
      w.every(5200, clean, 3800);
      w.legend(KEYS8.map((k) => [KEYC[k], letter(k) + ' = ' + k] as const));
      w.watch([
        ['ecrits', 'Messages écrits', () => w.end('p0')],
        ['presents', 'Encore dans le log', () => w.recs('p0').length],
        ['cles', 'Clés distinctes', () => new Set(w.recs('p0').map((r) => r.key)).size],
        ['passes', 'Passages du cleaner', () => passes],
      ]);
      w.controls([
        {
          label: 'Supprimer bob (tombstone)',
          fn: () => {
            if (tombPending) return;
            tombPending = true;
            write('bob', true);
          },
        },
      ]);
    },

    kraft(w) {
      type Ctrl = 'c1' | 'c2' | 'c3';
      const CTRLS: readonly Ctrl[] = ['c1', 'c2', 'c3'];
      const BROKERS = ['b1', 'b2', 'b3'] as const;
      const st: { active: Ctrl | null; down: Set<Ctrl>; epoch: number } = {
        active: 'c1',
        down: new Set(),
        epoch: 1,
      };
      const CX = (i: number): number => 5.4 + i * 3.3;
      const controller = (id: Ctrl, i: number): BlockSpec => {
        const down = st.down.has(id),
          act = st.active === id;
        return {
          id,
          type: 'block',
          icon: 'gear',
          x: CX(i),
          y: -11.7,
          w: 2.2,
          d: 1.8,
          h: 1.3,
          color: act ? COL.yellow : COL.purple,
          down,
          label: 'controller ' + (i + 1),
          badge: down ? 'hors service' : act ? '★ actif' : 'suiveur',
          badgeFill: down ? COL.pink : act ? COL.yellow : '#fff',
        };
      };
      const draw = (fit = false): void => {
        w.scene(
          [
            ...threeBrokers(),
            prod(),
            cons(),
            {
              id: 'pad-q',
              type: 'pad',
              x: CX(0) - 0.7,
              y: -12.4,
              w: 3 * 3.3 + 0.2,
              d: 3.3,
              color: '#ece4f6',
              label: 'quorum KRaft · __cluster_metadata',
              labelAt: 'front',
            },
            ...CTRLS.map(controller),
          ],
          [],
          { fit },
        );
      };
      draw(true);
      const flow1 = flow(w, { parts: 3, rate: 650, crate: 450 });
      const live = (id: Ctrl): boolean => !st.down.has(id);
      // heartbeats des brokers vers le controller actif
      w.every(
        1300,
        () => {
          BROKERS.forEach((b, i) => {
            w.after(i * 120, () => {
              if (st.active)
                w.fly(b, st.active, {
                  kind: 'req',
                  color: '#d9d2c3',
                  pop: false,
                  lift: 40,
                  dur: 0.7,
                });
              else
                w.fly(b, 'c2', { kind: 'req', color: '#d9d2c3', failAt: 0.6, lift: 40, dur: 0.7 });
            });
          });
        },
        500,
      );
      // le journal de métadonnées : répliqué vers les suiveurs, diffusé aux brokers
      w.every(
        2600,
        () => {
          const leader = st.active;
          if (!leader) return;
          for (const c of CTRLS)
            if (c !== leader && live(c))
              w.fly(leader, c, { kind: 'req', color: COL.purple, lift: 26, dur: 0.6 });
          BROKERS.forEach((b, i) => {
            w.after(300 + i * 100, () => {
              if (st.active)
                w.fly(st.active, b, { kind: 'ack', color: COL.purple, lift: 40, dur: 0.8 });
            });
          });
        },
        1200,
      );
      /** Vote Raft parmi les controllers vivants, s'il n'y a plus d'actif. */
      const elect = (): void => {
        w.after(1600, () => {
          if (st.active) return;
          const next = CTRLS.find(live);
          if (!next) return;
          st.active = next;
          st.epoch++;
          draw();
          w.flash(next, `élu actif (vote Raft) · epoch ${st.epoch}`, COL.green, { ms: 2200 });
        });
      };
      const kill = (): void => {
        const c = st.active;
        if (!c) return;
        st.down.add(c);
        st.active = null;
        draw();
        w.burst(c, 'fail');
        w.flash(c, 'panne !', COL.pink);
        elect();
      };
      w.legend([
        ['#d9d2c3', 'heartbeat broker → controller', 'signal'],
        [COL.purple, 'métadonnées (Raft)', 'signal'],
      ]);
      w.watch([
        [
          'actif',
          'Controller actif',
          () => (st.active ? 'controller ' + st.active.slice(1) : (['élection…', 'bad'] as const)),
        ],
        ['epoch', 'Epoch du quorum', () => st.epoch],
        ['msg', 'Messages produits', () => [flow1.n, 'good'] as const],
      ]);
      w.controls([
        { label: 'Panne du controller actif', danger: true, fn: kill },
        {
          label: 'Redémarrer les controllers',
          fn: () => {
            if (!st.down.size) return;
            st.down.clear();
            draw();
            w.flash('c1', 'de retour comme suiveur', COL.green);
            elect();
          },
        },
      ]);
    },
  },
});
