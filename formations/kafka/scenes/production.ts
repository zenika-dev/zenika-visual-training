/*
 * Scène « La production » : pipeline du KafkaProducer, sérialisation, partitioner, batching, compression, ordre.
 * Une fonction par étape de src/cours/02-production.md.
 */
import {
  defineScene,
  type BlockSpec,
  type CardSpec,
  type Legend,
  type NewRec,
  type RichLine,
  type Seg,
  type IconName,
  type Spec,
  type Target,
  type WatchItem,
} from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { COL, INK } from '@zenika-visual-training/engine/iso';
import {
  KEYC,
  keyColor,
  NULLC,
  pick,
  partOf,
  murmur2,
  enc,
  hex,
  hexLines,
  jsonOrder,
  cycle,
  MUTED,
  type Key,
  type Order,
} from './lib/kit';

const K3: readonly Key[] = ['alice', 'chloe', 'gina', 'hugo', 'emma']; // P0 : alice, hugo · P1 : chloe, emma · P2 : gina
const KEY_LEGEND: Legend = K3.map((k) => [KEYC[k], 'clé ' + k] as const);
const PARTS = [0, 1, 2] as const;
const ksOf = (p: number): Key[] => K3.filter((k) => partOf(k, 3) === p);
/** Compteur par partition, affiché dans les indicateurs. */
const partWatch = (counts: readonly number[]): WatchItem[] =>
  PARTS.map((p) => ['p' + p, 'Partition ' + p, () => counts[p] ?? 0] as const);

/* ---------- décor commun ---------- */
const app = (o: Partial<BlockSpec> = {}): BlockSpec => ({
  id: 'app',
  type: 'block',
  icon: 'app',
  x: -8.5,
  y: 0,
  w: 2.4,
  color: COL.orange,
  label: 'application',
  dot: COL.orange,
  ...o,
});
const topic = (x = 4, cells = 10): Spec[] => [
  {
    id: 'pad-t',
    type: 'pad',
    x: x - 0.6,
    y: -2.6,
    w: cells * 0.9 + 1.6,
    d: 6.9,
    label: 'topic commandes · 3 partitions',
    labelAt: 'back',
  },
  ...PARTS.map((p): Spec => ({
    id: 'p' + p,
    type: 'log',
    x,
    y: -2 + p * 2.1,
    cells,
    label: 'P' + p,
    labelAt: 'end',
    delay: p * 0.08,
  })),
];
const fillTopic = (w: World, n = 2): void => {
  for (const p of PARTS) {
    const ks = ksOf(p);
    w.fill(
      'p' + p,
      Array.from({ length: n }, (_, i): NewRec => {
        const k = cycle(ks, i);
        return { key: k, color: keyColor(k) };
      }),
    );
  }
};
const decimal = (v: number, digits = 1): string => v.toFixed(digits).replace('.', ',');

/* ---------- batching (et compression) ---------- */
const CODECS = ['none', 'gzip', 'snappy', 'lz4', 'zstd'] as const;
type Codec = (typeof CODECS)[number];
const RATIO: Record<Codec, number> = { none: 1, gzip: 0.32, snappy: 0.5, lz4: 0.45, zstd: 0.3 };
const CPU: Record<Codec, number> = { none: 0, gzip: 320, snappy: 50, lz4: 40, zstd: 140 }; // ms simulées par message
const NOTE: Record<Codec, string> = {
  none: 'aucun calcul',
  gzip: 'lent, très compact',
  snappy: 'très rapide',
  lz4: 'très rapide',
  zstd: 'compact, CPU modéré',
};
const kb = (b: number): string => decimal(b / 1000) + ' Ko';

interface Batching {
  linger: number;
  codec: Codec;
  readonly req: number;
  readonly recs: number;
  readonly before: number;
  readonly after: number;
  readonly cpu: number;
  setCodec(c: Codec): void;
}

function batching(w: World, compress: boolean): Batching {
  const RS = 380; // octets par message
  const first = new Map<number, number>(); // date du premier message en attente, par partition
  let req = 0,
    recs = 0,
    before = 0,
    after = 0,
    cpu = 0;
  const st: Batching = {
    linger: 1600,
    codec: 'lz4',
    get req() {
      return req;
    },
    get recs() {
      return recs;
    },
    get before() {
      return before;
    },
    get after() {
      return after;
    },
    get cpu() {
      return cpu;
    },
    setCodec(c) {
      st.codec = c;
      draw();
    },
  };
  const codecCard = (): CardSpec => ({
    id: 'tbl',
    type: 'card',
    x: 1.6,
    y: 7.4,
    dx: -300,
    dy: 80,
    w: 250,
    h: 128,
    title: 'compression.type',
    fs: 10.5,
    lh: 16,
    lines: CODECS.map((c) => {
      const on = c === st.codec;
      return [
        [(on ? '▶ ' : '  ') + c.padEnd(7), on ? INK : MUTED, on],
        [`×${RATIO[c].toFixed(2)}  ${NOTE[c]}`, on ? INK : MUTED],
      ];
    }),
  });
  const draw = (fit = false): void => {
    w.scene(
      [
        app({ x: -10, y: 2.1, label: 'send(record)' }),
        {
          id: 'pad-acc',
          type: 'pad',
          x: -5.4,
          y: -1.3,
          w: 6.2,
          d: 7.8,
          color: '#ece4f6',
          label: 'RecordAccumulator · un batch par partition',
          labelAt: 'front',
        },
        ...PARTS.map((p): Spec => ({
          id: 'ab' + p,
          type: 'log',
          x: -4.8,
          y: -0.6 + p * 2.6,
          cells: 5,
          full: true,
          label: 'P' + p,
          delay: p * 0.06,
        })),
        compress && {
          id: 'cmp',
          type: 'block',
          icon: 'compress',
          x: 2.4,
          y: 1.8,
          w: 2.2,
          color: COL.pink,
          label: 'compresseur · ' + st.codec,
          dot: COL.pink,
        },
        {
          id: 'pad-b',
          type: 'pad',
          x: 5.8,
          y: -1.3,
          w: 12.6,
          d: 6.8,
          label: 'brokers leaders',
          labelAt: 'back',
        },
        ...PARTS.map((p): Spec => ({
          id: 'p' + p,
          type: 'log',
          x: 6.4,
          y: -0.6 + p * 2.1,
          cells: 12,
          label: 'P' + p,
          labelAt: 'end',
          delay: p * 0.06,
        })),
        compress && codecCard(),
      ],
      [],
      { fit },
    );
  };
  draw(true);
  const flush = (p: number): void => {
    const id = 'ab' + p,
      batch = w.recs(id).map((r): NewRec => ({ key: r.key ?? null, color: r.color ?? COL.orange }));
    const color = batch[0]?.color;
    if (!color) return;
    first.delete(p);
    req++;
    const codec = compress ? st.codec : 'none';
    const raw = batch.length * RS,
      comp = Math.round(raw * RATIO[codec]);
    before += raw;
    after += comp;
    const deliver = (from: Target): void => {
      w.fly(
        from,
        { log: 'p' + p },
        {
          kind: 'batch',
          color: codec === 'none' ? color : COL.pink,
          text: compress ? kb(comp) : '×' + batch.length,
          dur: 0.8,
          onArrive: () => {
            if (codec === 'none') {
              for (const r of batch) w.append('p' + p, r);
            } else {
              w.append('p' + p, { color: COL.pink, label: '×' + batch.length });
            }
            recs += batch.length;
          },
        },
      );
    };
    const from = w.anchorOf({ log: id, off: 0 });
    w.fill(id, []);
    w.set(id, { label: 'P' + p });
    if (!from) return;
    if (!compress) {
      deliver(from);
      return;
    }
    w.fly(from, 'cmp', {
      kind: 'batch',
      color,
      text: kb(raw),
      dur: 0.6,
      onArrive: () => {
        const ms = CPU[codec] * batch.length;
        cpu += ms;
        w.pulse('cmp');
        if (ms)
          w.flash(
            'cmp',
            `${codec} : ${kb(raw)} → ${kb(comp)} en ${ms} ms`,
            codec === 'gzip' ? COL.pink : '#fff',
            { ms: Math.max(900, ms + 300), dy: 95 },
          );
        w.after(ms, () => {
          deliver('cmp');
        });
      },
    });
  };
  w.every(
    400,
    () => {
      const p = pick(PARTS),
        k = pick(ksOf(p)),
        color = keyColor(k);
      w.pulse('app');
      w.fly(
        'app',
        { log: 'ab' + p },
        {
          color,
          dur: 0.55,
          onArrive: () => {
            w.append('ab' + p, { key: k, color });
            if (!first.has(p)) first.set(p, w.now());
            if (st.linger === 0 || w.recs('ab' + p).length >= 5) flush(p);
          },
        },
      );
    },
    200,
  );
  // linger.ms : âge du batch le plus ancien de chaque partition
  w.every(
    150,
    () => {
      for (const p of PARTS) {
        const t0 = first.get(p);
        if (t0 !== undefined && w.now() - t0 >= st.linger) flush(p);
        const since = first.get(p);
        w.set('ab' + p, {
          label: 'P' + p + (since === undefined ? '' : ` · ${decimal((w.now() - since) / 1000)} s`),
        });
      }
    },
    0,
  );
  return st;
}

export default defineScene({
  legend: KEY_LEGEND,
  steps: {
    pipeline(w) {
      const B = (
        id: string,
        x: number,
        color: string,
        label: string,
        icon: IconName,
      ): BlockSpec => ({
        id,
        type: 'block',
        icon,
        x,
        y: 0,
        w: 2.4,
        d: 2,
        color,
        label,
        dot: color,
      });
      w.scene(
        [
          app({ x: -10.5, label: 'application' }),
          {
            id: 'pad-kp',
            type: 'pad',
            x: -6.6,
            y: -0.8,
            w: 20.2,
            d: 3.6,
            color: '#f6ecd0',
            label: 'KafkaProducer',
            labelAt: 'back',
          },
          B('ser', -6, COL.yellow, 'serializer', 'code'),
          B('part', -1.1, COL.blue, 'partitioner', 'route'),
          B('acc', 3.8, COL.purple, 'accumulator', 'layers'),
          B('snd', 8.7, COL.green, 'sender', 'send'),
          { id: 'b1', type: 'server', x: 15.2, y: 0, name: 'B1', color: COL.blue, label: 'broker' },
          ...PARTS.map((p): Spec => ({
            id: 'p' + p,
            type: 'log',
            x: 17.8,
            y: -1.6 + p * 1.6,
            cells: 6,
            label: 'P' + p,
            labelAt: 'end',
          })),
        ],
        [
          {
            id: 'l-app',
            from: 'app',
            fromAt: 'e',
            to: 'ser',
            toAt: 's',
            via: 'direct',
            flow: true,
          },
          {
            id: 'l-ser',
            from: 'ser',
            fromAt: 'e',
            to: 'part',
            toAt: 's',
            via: 'direct',
            flow: true,
          },
          {
            id: 'l-part',
            from: 'part',
            fromAt: 'e',
            to: 'acc',
            toAt: 's',
            via: 'direct',
            flow: true,
          },
          {
            id: 'l-acc',
            from: 'acc',
            fromAt: 'e',
            to: 'snd',
            toAt: 's',
            via: 'direct',
            flow: true,
          },
          {
            id: 'l-snd',
            from: 'snd',
            fromAt: 'e',
            to: 'b1',
            toAt: 's',
            via: 'direct',
            flow: true,
            label: 'réseau',
          },
        ],
        { fit: true },
      );
      for (const p of PARTS)
        w.fill(
          'p' + p,
          ksOf(p)
            .slice(0, 2)
            .map((k) => ({ key: k, color: keyColor(k) })),
        );
      const st = { n: 0, cb: 0 };
      const one = (): void => {
        const k = pick(K3),
          p = partOf(k, 3),
          col = keyColor(k);
        w.pulse('app');
        st.n++;
        w.flash('app', 'send() : rend la main tout de suite', '#fff', { ms: 900 });
        w.send('l-app', {
          color: COL.orange,
          text: 'Order',
          onArrive: () => {
            w.pulse('ser');
            w.send('l-ser', {
              color: COL.yellow,
              text: '7b 22 69 64…',
              onArrive: () => {
                w.pulse('part');
                w.flash('part', `clé ${k} → P${p}`, '#fff', { ms: 1100 });
                w.send('l-part', {
                  color: col,
                  onArrive: () => {
                    w.pulse('acc');
                    w.after(500, () => {
                      w.send('l-acc', {
                        kind: 'batch',
                        color: col,
                        text: 'batch P' + p,
                        onArrive: () => {
                          w.pulse('snd');
                          w.send('l-snd', {
                            kind: 'batch',
                            color: col,
                            onArrive: () => {
                              const off = w.append('p' + p, { key: k, color: col });
                              w.after(200, () => {
                                w.fly({ log: 'p' + p, off }, 'app', {
                                  kind: 'ack',
                                  color: COL.green,
                                  text: `P${p} @ offset ${off}`,
                                  dur: 1.4,
                                  lift: 90,
                                  onArrive: () => {
                                    st.cb++;
                                    w.pulse('app');
                                    w.flash(
                                      'app',
                                      `callback : partition ${p}, offset ${off}`,
                                      COL.green,
                                      { ms: 1600 },
                                    );
                                  },
                                });
                              });
                            },
                          });
                        },
                      });
                    });
                  },
                });
              },
            });
          },
        });
      };
      w.every(2800, one, 300);
      w.legend([
        [COL.orange, 'objet'],
        [COL.yellow, 'octets'],
        [COL.purple, 'batch'],
        [COL.green, 'callback RecordMetadata', 'signal'],
      ]);
      w.watch([
        ['send', 'send() appelés', () => st.n],
        ['cb', 'Callbacks reçus', () => [st.cb, 'good'] as const],
        ['vol', 'En vol', () => st.n - st.cb],
      ]);
    },

    serialisation(w) {
      const code = (k: Key, o: Order): RichLine[] => [
        [['ProducerRecord<String, String> r =', INK]],
        [['  new ProducerRecord<>("commandes",', INK]],
        [
          ['    ', INK],
          [`"${k}"`, keyColor(k), true],
          [',', INK],
        ],
        [['    ' + JSON.stringify(JSON.stringify(o)).slice(0, 24) + '…);', MUTED]],
        [['producer.send(r, callback);', INK, true]],
      ];
      const card = (
        id: string,
        dx: number,
        dy: number,
        cw: number,
        h: number,
        o: Partial<CardSpec>,
      ): CardSpec => ({ id, type: 'card', x: 0, y: 0, dx, dy, w: cw, h, ...o });
      const st = { n: 0, bytes: 0, id: 41 };
      w.scene(
        [
          card('app', -560, -120, 300, 130, {
            fill: COL.orange,
            title: 'Application',
            lines: code('alice', { id: 42, client: 'alice', total: 19.9 }),
            fs: 10.5,
          }),
          card('kser', -200, -175, 330, 104, {
            fill: COL.yellow,
            title: 'key.serializer',
            sub: 'StringSerializer',
            fs: 10.5,
          }),
          card('vser', -200, -40, 330, 170, {
            fill: COL.yellow,
            title: 'value.serializer',
            sub: 'StringSerializer',
            fs: 10.5,
          }),
          card('out', 190, -100, 220, 120, {
            fill: '#fff',
            title: 'Prêt à partir',
            sub: 'byte[] clé + byte[] valeur',
            fs: 10.5,
          }),
        ],
        [],
        { fit: true },
      );
      const one = (): void => {
        const k = pick<Key>(['alice', 'chloe', 'gina', 'hugo']),
          o: Order = { id: ++st.id, client: k, total: pick([19.9, 42.5, 7.25, 120]) };
        const kbytes = Array.from(enc(k)),
          vbytes = jsonOrder(o);
        w.set('app', { lines: code(k, o) });
        w.pulse('app');
        w.fly('app', 'kser', {
          fromAt: 'r',
          toAt: 'l',
          color: COL.orange,
          text: `"${k}"`,
          dur: 0.7,
        });
        w.fly('app', 'vser', {
          fromAt: 'r',
          toAt: 'l',
          color: COL.orange,
          text: '{ JSON }',
          dur: 0.7,
          onArrive: () => {
            w.set('kser', {
              lines: [...hexLines(kbytes, 12), [[`"${k}" → ${kbytes.length} octets`, MUTED]]],
            });
            w.set('vser', {
              lines: [
                ...hexLines(vbytes, 12, { max: 5 }),
                [[JSON.stringify(o).slice(0, 40), MUTED]],
              ],
            });
            w.pulse('kser');
            w.pulse('vser');
            w.fly('kser', 'out', {
              fromAt: 'r',
              toAt: 'l',
              color: COL.yellow,
              text: hex(kbytes).slice(0, 3).join(' ') + '…',
              dur: 0.7,
            });
            w.fly('vser', 'out', {
              fromAt: 'r',
              toAt: 'l',
              color: COL.yellow,
              text: hex(vbytes).slice(0, 3).join(' ') + '…',
              dur: 0.7,
              onArrive: () => {
                st.n++;
                st.bytes += kbytes.length + vbytes.length;
                w.set('out', {
                  lines: [
                    `clé    : ${kbytes.length} octets`,
                    `valeur : ${vbytes.length} octets`,
                    [[`cumul  : ${st.bytes} o`, INK, true]],
                  ],
                });
                w.pulse('out');
              },
            });
          },
        });
      };
      w.every(2800, one, 600);
      w.legend([
        [COL.orange, 'objet / texte'],
        [COL.yellow, 'octets'],
      ]);
      w.watch([
        ['n', 'Messages sérialisés', () => st.n],
        ['o', 'Octets produits', () => st.bytes],
        ['m', 'Moyenne par message', () => (st.n ? Math.round(st.bytes / st.n) + ' o' : '–')],
      ]);
    },

    cle(w) {
      const counts = [0, 0, 0];
      w.scene(
        [
          {
            // le partitioner tourne dans l'application, au sein du KafkaProducer
            id: 'pad-kp',
            type: 'pad',
            x: -10,
            y: -1.6,
            w: 8.2,
            d: 3.4,
            color: '#f6ecd0',
            label: "KafkaProducer · dans l'application",
            labelAt: 'back',
          },
          app(),
          {
            id: 'part',
            type: 'block',
            icon: 'route',
            x: -3.6,
            y: -0.2,
            w: 2.6,
            d: 2.4,
            color: COL.blue,
            label: 'partitioner',
            dot: COL.blue,
          },
          {
            id: 'calc',
            type: 'card',
            x: -3.6,
            y: -0.2,
            z: 1.1,
            dx: -150,
            dy: -190,
            w: 300,
            h: 96,
            title: 'clé non nulle → hash',
            fs: 11,
            lh: 17,
            lines: [[['en attente…', MUTED]]],
          },
          ...topic(),
        ],
        [],
        { fit: true },
      );
      fillTopic(w);
      w.every(
        1000,
        () => {
          const k = pick(K3),
            h = murmur2(enc(k)),
            pos = h & 0x7fffffff,
            p = pos % 3,
            col = keyColor(k);
          w.pulse('app');
          w.fly('app', 'part', {
            color: col,
            text: k,
            dur: 0.6,
            onArrive: () => {
              w.set('calc', {
                lines: [
                  [
                    ['clé          = ', INK],
                    [`"${k}"`, col, true],
                  ],
                  [
                    ['murmur2(clé) = ', INK],
                    [String(h), INK, true],
                  ],
                  [
                    ['& 0x7fffffff = ', INK],
                    [String(pos), INK, true],
                  ],
                  [
                    ['% 3          = ', INK],
                    [String(p), COL.red, true],
                    ['  → P' + p, INK, true],
                  ],
                ],
              });
              w.pulse('part');
              w.fly(
                'part',
                { log: 'p' + p },
                {
                  color: col,
                  dur: 0.7,
                  onArrive: () => {
                    w.append('p' + p, { key: k, color: col });
                    counts[p] = (counts[p] ?? 0) + 1;
                  },
                },
              );
            },
          });
        },
        200,
      );
      w.watch(partWatch(counts));
    },

    sticky(w) {
      const st = { withKey: false, sticky: 0, left: 6, changes: 0 };
      const counts = [0, 0, 0];
      w.scene(
        [
          {
            // le partitioner tourne dans l'application, au sein du KafkaProducer
            id: 'pad-kp',
            type: 'pad',
            x: -10,
            y: -1.6,
            w: 8.2,
            d: 3.4,
            color: '#f6ecd0',
            label: "KafkaProducer · dans l'application",
            labelAt: 'back',
          },
          app(),
          {
            id: 'part',
            type: 'block',
            icon: 'route',
            x: -3.6,
            y: -0.2,
            w: 2.6,
            d: 2.4,
            color: COL.blue,
            label: 'partitioner',
            dot: COL.blue,
          },
          {
            id: 'calc',
            type: 'card',
            x: -3.6,
            y: -0.2,
            z: 1.1,
            dx: -150,
            dy: -190,
            w: 300,
            h: 96,
            title: 'BuiltInPartitioner',
            fs: 11,
            lh: 17,
            lines: [[['en attente…', MUTED]]],
          },
          ...topic(),
        ],
        [],
        { fit: true },
      );
      fillTopic(w);
      w.every(
        520,
        () => {
          let k: Key | null = null,
            p: number,
            lines: RichLine[];
          if (st.withKey) {
            k = pick(K3.slice(0, 3));
            p = partOf(k, 3);
            lines = [
              [
                ['clé = ', INK],
                [`"${k}"`, keyColor(k), true],
              ],
              [['murmur2 % 3 → P' + p, INK, true]],
            ];
          } else {
            if (st.left <= 0) {
              const prev = st.sticky;
              st.sticky = pick(PARTS.filter((x) => x !== prev));
              st.left = 6;
              st.changes++;
              w.flash('part', `batch plein : on colle à P${st.sticky}`, COL.yellow, { ms: 1400 });
            }
            p = st.sticky;
            st.left--;
            lines = [
              [['clé = null', MUTED, true]],
              [['partition « collante » : P' + p, INK, true]],
              [[`encore ${st.left} message(s) avant de changer`, MUTED]],
            ];
          }
          const col = keyColor(k),
            key = k;
          w.fly('app', 'part', {
            color: col,
            dur: 0.5,
            onArrive: () => {
              w.set('calc', { lines });
              w.pulse('part');
              w.fly(
                'part',
                { log: 'p' + p },
                {
                  color: col,
                  dur: 0.6,
                  onArrive: () => {
                    w.append('p' + p, { key, color: col });
                    counts[p] = (counts[p] ?? 0) + 1;
                  },
                },
              );
            },
          });
        },
        200,
      );
      w.legend([[NULLC, 'clé nulle'], ...KEY_LEGEND.slice(0, 3)]);
      w.watch([...partWatch(counts), ['mode', 'Mode', () => (st.withKey ? 'avec clé' : 'sticky')]]);
      w.controls([
        {
          label: 'Sans clé (sticky)',
          on: () => !st.withKey,
          fn: () => {
            st.withKey = false;
          },
        },
        {
          label: 'Avec clé',
          on: () => st.withKey,
          fn: () => {
            st.withKey = true;
          },
        },
      ]);
    },

    batching(w) {
      const st = batching(w, false);
      w.watch([
        ['n', 'Messages envoyés', () => st.recs],
        ['r', 'Requêtes', () => st.req],
        [
          'm',
          'Messages par requête',
          () => {
            const v = st.req ? st.recs / st.req : 0;
            return [st.req ? decimal(v) : '–', v > 3 ? 'good' : ''] as const;
          },
        ],
      ]);
      w.controls([
        {
          label: 'linger.ms = 0',
          on: () => st.linger === 0,
          fn: () => {
            st.linger = 0;
          },
        },
        {
          label: 'linger.ms = 5 (ralenti)',
          on: () => st.linger > 0,
          fn: () => {
            st.linger = 1600;
          },
        },
      ]);
    },

    compression(w) {
      const st = batching(w, true);
      w.legend([...KEY_LEGEND.slice(0, 3), [COL.pink, 'batch compressé']]);
      w.watch([
        ['av', 'Avant compression', () => kb(st.before)],
        ['ap', 'Envoyé sur le réseau', () => [kb(st.after), 'good'] as const],
        [
          'cpu',
          'CPU de compression',
          () => {
            const s = st.cpu / 1000;
            return [decimal(s) + ' s', s > 8 ? 'warn' : ''] as const;
          },
        ],
      ]);
      w.controls(
        CODECS.map((c) => ({
          label: c,
          on: () => st.codec === c,
          fn: () => {
            st.setCodec(c);
          },
        })),
      );
    },

    ordre(w) {
      const keys: readonly Key[] = ['alice', 'chloe', 'gina', 'hugo'];
      const seq = new Map<Key, number>(),
        last = new Map<string, number>();
      const read: Seg[] = [];
      const pos = [0, 0, 0],
        busy = [false, false, false];
      let ok = 0,
        bad = 0;
      const out = (): RichLine[] => [
        [['lu : ', MUTED], ...read],
        '',
        ...keys.map((k): RichLine => {
          const n = last.get(k) ?? 0;
          return [
            [k.padEnd(6) + ' ', keyColor(k), true],
            [`dernier = ${k.charAt(0)}${n}  `, INK],
            [n ? "✓ dans l'ordre" : '', COL.greenD, true],
          ];
        }),
      ];
      w.scene(
        [
          app({ y: 0, label: 'producer' }),
          ...topic(-2, 12),
          {
            id: 'cons',
            type: 'block',
            icon: 'inbox',
            x: 14,
            y: 4.6,
            color: COL.green,
            label: 'consumer',
            dot: COL.green,
          },
          {
            id: 'card',
            type: 'card',
            x: 14,
            y: 4.6,
            dx: 40,
            dy: -60,
            w: 330,
            h: 140,
            title: 'Ordre de lecture',
            fs: 11,
            lh: 17,
            lines: out(),
          },
        ],
        [],
        { fit: true },
      );
      w.every(
        650,
        () => {
          const k = pick(keys),
            n = (seq.get(k) ?? 0) + 1,
            p = partOf(k, 3),
            col = keyColor(k);
          seq.set(k, n);
          w.fly(
            'app',
            { log: 'p' + p },
            {
              color: col,
              dur: 0.6,
              onArrive: () => {
                w.append('p' + p, { key: k, color: col, label: k.charAt(0) + n, n });
              },
            },
          );
        },
        200,
      );
      w.every(380, () => {
        const p = pick(PARTS),
          off = pos[p] ?? 0;
        if (busy[p] || off >= w.end('p' + p)) return;
        const r = w.rec('p' + p, off);
        if (r?.n === undefined || !r.key) {
          pos[p] = off + 1;
          return;
        }
        const { key, n } = r,
          label = r.label ?? key,
          color = r.color ?? COL.orange;
        busy[p] = true;
        w.fly({ log: 'p' + p, off }, 'cons', {
          color,
          text: label,
          dur: 0.7,
          onArrive: () => {
            pos[p] = off + 1;
            busy[p] = false;
            w.cursor('p' + p, 'c', { off: off + 1, color: COL.greenD });
            if ((last.get(key) ?? 0) + 1 === n) ok++;
            else bad++;
            last.set(key, n);
            read.push([label + ' ', color, true]);
            if (read.length > 11) read.shift();
            w.set('card', { lines: out() });
            w.pulse('cons');
          },
        });
      });
      w.legend(KEY_LEGEND.slice(0, 4));
      w.watch([
        ['lus', 'Messages lus', () => ok + bad],
        ['hors', 'Hors ordre pour une clé', () => [bad, bad ? 'bad' : 'good'] as const],
        ['glob', 'Ordre global', () => ['non garanti', 'warn'] as const],
      ]);
    },
  },
});
