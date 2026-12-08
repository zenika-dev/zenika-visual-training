/*
 * Scène « Les garanties de livraison » : acks, idempotence, at least / at most once, transactions.
 * Une fonction par étape de src/cours/06-garanties.md.
 */
import { defineScene, type RichLine, type Seg } from '@zenika-visual-training/engine/types';
import { assertEvent, createActor, setup } from 'xstate';
import { COL, INK, KEYS } from '@zenika-visual-training/engine/iso';
import { cycle, MUTED, ORANGE_D } from './lib/kit';
import { BROKERS, L, partition, prefill } from './lib/partition';

export default defineScene({
  legend: [
    [COL.orange, 'message'],
    [COL.green, 'acquittement', 'signal'],
    [COL.red, 'HW'],
  ],
  steps: {
    acks(w) {
      const st = partition(w, { hw: true, acks: 'all', controller: true, minIsr: 2, rate: 900 });
      st.draw(true);
      prefill(w, BROKERS.map(L), 4);
      st.lastHw = 4;
      st.pos = 4;
      st.updateHw();
      const slowed = (): boolean => st.slow.has('b2');
      w.watch([
        [
          'lat',
          'Latence moyenne',
          () => {
            const l = st.latency();
            if (l === null) return '–';
            return st.acks === '0' ? (['0 ms (aucune attente)', 'warn'] as const) : l + ' ms';
          },
        ],
        [
          'isr',
          'ISR',
          () =>
            [
              `${[...st.isr].filter((b) => st.live(b)).length} / 3`,
              st.isr.size === 3 ? 'good' : 'warn',
            ] as const,
        ],
        ['ref', 'Écritures refusées', () => [st.rejected, st.rejected ? 'warn' : ''] as const],
        [
          'perdus',
          'Acquittés puis perdus',
          () => [st.lostAcked, st.lostAcked ? 'bad' : 'good'] as const,
        ],
      ]);
      w.controls([
        {
          label: 'acks=0',
          on: () => st.acks === '0',
          fn: () => {
            st.setAcks('0');
          },
        },
        {
          label: 'acks=1',
          on: () => st.acks === '1',
          fn: () => {
            st.setAcks('1');
          },
        },
        {
          label: 'acks=all',
          on: () => st.acks === 'all',
          fn: () => {
            st.setAcks('all');
          },
        },
        {
          label: 'min.insync = 2',
          on: () => st.minIsr === 2,
          fn: () => {
            st.minIsr = st.minIsr === 2 ? 0 : 2;
          },
        },
        {
          label: 'Ralentir les followers',
          on: slowed,
          fn: () => {
            if (slowed()) {
              st.slow.delete('b2');
              st.slow.delete('b3');
              w.flash('b2', 'de nouveau rapides', COL.green);
            } else {
              st.slow.add('b2');
              st.slow.add('b3');
              w.flash('b2', 'followers ralentis', COL.yellow);
            }
            st.draw();
          },
        },
        {
          label: 'Panne du leader',
          danger: true,
          fn: () => {
            const b = st.leader;
            if (!b || !st.live(b)) return;
            st.kill(b);
            st.detect(b, () => {
              const [c] = st.brokers
                .filter((x) => st.live(x) && st.isr.has(x))
                .sort((x, y) => w.end(L(y)) - w.end(L(x)));
              if (c) st.elect(c);
            });
          },
        },
        {
          label: 'Redémarrer',
          fn: () => {
            const [b] = st.down;
            if (b) st.restart(b);
          },
        },
      ]);
    },

    idempotence(w) {
      const st = { idem: false, last: -1, dups: 0, ign: 0, sent: 0, retries: 0 };
      const written = new Set<number>();
      const color = (seq: number): string => cycle(KEYS, seq);
      const info = (seq: number, retry: boolean): RichLine[] => [
        [
          ['séquence : ', INK],
          [String(seq), INK, true],
        ],
        [[retry ? 'RETRY du même message' : 'nouvel envoi', retry ? COL.red : MUTED, true]],
        [
          [
            st.idem ? 'idempotence : ON' : 'idempotence : OFF',
            st.idem ? COL.greenD : COL.red,
            true,
          ],
        ],
      ];
      w.scene(
        [
          {
            id: 'prod',
            type: 'block',
            icon: 'send',
            x: -8,
            y: 0,
            w: 2.4,
            color: COL.orange,
            label: 'producer · producerId 4001',
            dot: COL.orange,
          },
          {
            id: 'pc',
            type: 'card',
            x: -8,
            y: 0,
            z: 1.1,
            dx: -100,
            dy: -170,
            w: 210,
            h: 80,
            title: 'Producer',
            lines: info(0, false),
            lh: 16,
          },
          {
            id: 'b1',
            type: 'server',
            x: 1,
            y: -0.5,
            name: 'B1',
            color: COL.yellow,
            label: 'broker · leader P0',
          },
          { id: 'p0', type: 'log', x: 3.6, y: -0.05, cells: 14, label: 'P0', labelAt: 'end' },
          {
            id: 'bc',
            type: 'card',
            x: 9,
            y: 4,
            dx: -40,
            dy: 20,
            w: 300,
            h: 50,
            title: 'Broker',
            lines: [[['aucun suivi des séquences', MUTED]]],
          },
        ],
        [
          {
            id: 'net',
            from: 'prod',
            fromAt: 'e',
            to: 'b1',
            toAt: 's',
            via: 'direct',
            flow: true,
            label: 'réseau instable',
            labelFill: COL.pink,
          },
        ],
        { fit: true },
      );
      const one = (seq: number, retry: boolean): void => {
        st.sent++;
        if (retry) st.retries++;
        w.set('pc', { lines: info(seq, retry) });
        w.pulse('prod');
        w.send('net', {
          color: color(seq),
          text: st.idem ? `pid 4001 · seq ${seq}` : 'message ' + seq,
          onArrive: () => {
            if (st.idem && seq <= st.last) {
              st.ign++;
              w.flash('b1', `seq ${seq} déjà écrite : doublon ignoré`, COL.green);
            } else {
              const dup = written.has(seq);
              if (dup) st.dups++;
              w.append('p0', { color: color(seq), dup, label: 's' + seq });
              written.add(seq);
              st.last = Math.max(st.last, seq);
              if (dup) w.flash('b1', `seq ${seq} écrite DEUX fois`, COL.pink);
            }
            const tracked: Seg = st.idem
              ? [`dernière séquence (pid 4001, P0) : ${st.last}`, INK, true]
              : ['aucun suivi des séquences', MUTED];
            w.set('bc', { lines: [[tracked]] });
            const lose = !retry && Math.random() < 0.38;
            w.send('net', {
              back: true,
              kind: 'ack',
              color: COL.green,
              text: lose ? 'ack perdu' : 'ack',
              ...(lose ? { failAt: 0.5 } : {}),
              onFail: () => {
                w.flash('prod', "pas d'ack : on réessaie", COL.pink, { ms: 1100 });
                w.after(700, () => {
                  one(seq, true);
                });
              },
              onArrive: () => {
                w.after(500, () => {
                  one(seq + 1, false);
                });
              },
            });
          },
        });
      };
      w.after(600, () => {
        one(0, false);
      });
      w.legend([
        [COL.green, 'acquittement', 'signal'],
        ['#fff', 'cube en pointillés = doublon'],
      ]);
      w.watch([
        ['env', 'Envois', () => st.sent],
        ['ret', 'Retries', () => st.retries],
        ['dup', 'Doublons écrits', () => [st.dups, st.dups ? 'bad' : 'good'] as const],
        ['ign', 'Doublons ignorés', () => [st.ign, st.ign ? 'good' : ''] as const],
      ]);
      w.controls([
        {
          label: 'enable.idempotence = false',
          on: () => !st.idem,
          fn: () => {
            st.idem = false;
          },
        },
        {
          label: 'enable.idempotence = true',
          on: () => st.idem,
          fn: () => {
            st.idem = true;
          },
        },
      ]);
    },

    livraison(w) {
      type Mode = 'alo' | 'amo';
      const st = {
        mode: 'alo' as Mode,
        committed: 0,
        pos: 0,
        balance: 1000,
        dupl: 0,
        lost: 0,
        busy: false,
        crashNext: false,
        alive: true,
      };
      /** Nombre de débits par offset. */
      const debits = new Map<number, number>();
      const steps = (): readonly string[] =>
        st.mode === 'alo'
          ? ['1. poll()', '2. débiter le compte', '3. commit offset']
          : ['1. poll()', '2. commit offset', '3. débiter le compte'];
      const consCard = (step: number): RichLine[] =>
        steps().map((t, i): RichLine => [
          [(step === i ? '▶ ' : '  ') + t, step === i ? INK : MUTED, step === i],
        ]);
      const dbLines = (): RichLine[] => [
        [
          ['solde : ', INK],
          [st.balance + ' €', INK, true],
        ],
        [
          [
            'débits : ' +
              [...debits]
                .slice(-6)
                .map(([o, n]) => `#${o}${n > 1 ? '×' + n : ''}`)
                .join(' '),
            MUTED,
          ],
        ],
      ];
      w.scene(
        [
          { id: 'l0', type: 'log', x: -13, y: 0, cells: 11, label: 'paiements · P0' },
          {
            id: 'cons',
            type: 'block',
            icon: 'app',
            x: 2,
            y: -0.6,
            w: 2.4,
            color: COL.green,
            label: 'service de débit',
            dot: COL.green,
          },
          {
            id: 'cc',
            type: 'card',
            x: 2,
            y: -0.6,
            z: 1.1,
            dx: -110,
            dy: -150,
            w: 230,
            h: 84,
            title: 'traiter → committer',
            lines: consCard(-1),
            lh: 17,
          },
          {
            id: 'db',
            type: 'cyl',
            icon: 'database',
            x: 10,
            y: -4,
            r: 1.1,
            h: 1.6,
            bands: 2,
            color: COL.blue,
            label: 'base de données',
            dot: COL.blue,
          },
          {
            id: 'dbc',
            type: 'card',
            x: 12.2,
            y: -4,
            dx: 40,
            dy: -40,
            w: 220,
            h: 64,
            title: 'Comptes',
            lines: dbLines(),
          },
          {
            // __consumer_offsets est un topic interne, pas un serveur
            id: 'off',
            type: 'log',
            x: 6,
            y: 3.4,
            cells: 6,
            label: 'topic __consumer_offsets · commité : 0',
          },
        ],
        [],
        { fit: true },
      );
      w.fill(
        'l0',
        Array.from({ length: 6 }, () => ({ color: COL.orange })),
      );
      w.every(
        1600,
        () => {
          w.append('l0', { color: COL.orange });
        },
        1000,
      );
      const marks = (): void => {
        w.cursor('l0', 'com', { off: st.committed, color: COL.gold, hollow: true });
        w.cursor('l0', 'pos', { off: st.pos, color: COL.greenD });
      };
      const show = (step: number): void => {
        w.set('cc', {
          title: st.mode === 'alo' ? 'traiter → committer' : 'committer → traiter',
          lines: consCard(step),
        });
      };
      type Action = (off: number, next: () => void) => void;
      const process: Action = (off, next) => {
        w.fly('cons', 'db', {
          color: COL.orange,
          text: '−10 €',
          dur: 0.7,
          onArrive: () => {
            const n = (debits.get(off) ?? 0) + 1;
            debits.set(off, n);
            st.balance -= 10;
            if (n === 2) {
              st.dupl++;
              w.flash('db', `offset ${off} débité DEUX fois !`, COL.pink, { ms: 2600 });
            }
            w.set('dbc', { lines: dbLines() });
            w.pulse('db');
            next();
          },
        });
      };
      const commit: Action = (off, next) => {
        w.fly('cons', 'off', {
          color: COL.gold,
          text: 'commit ' + (off + 1),
          dur: 0.7,
          onArrive: () => {
            st.committed = off + 1;
            marks();
            w.set('off', { label: 'topic __consumer_offsets · commité : ' + st.committed });
            w.pulse('off');
            next();
          },
        });
      };
      const crash = (): void => {
        st.alive = false;
        w.set('cons', { down: true, label: 'service de débit · CRASH', labelFill: COL.pink });
        w.burst('cons', 'fail');
        w.after(1900, () => {
          st.alive = true;
          st.pos = st.committed;
          marks();
          w.set('cons', { down: false, label: 'service de débit', labelFill: '#fff' });
          w.flash('cons', `redémarre à l'offset commité ${st.committed}`, COL.green, { ms: 2400 });
          w.after(400, () => {
            st.busy = false;
          });
        });
      };
      const loop = (): void => {
        if (st.busy || !st.alive || st.pos >= w.end('l0')) return;
        st.busy = true;
        const off = st.pos;
        show(0);
        w.fly({ log: 'l0', off }, 'cons', {
          color: COL.orange,
          text: '#' + off,
          dur: 0.7,
          onArrive: () => {
            st.pos = off + 1;
            marks();
            const willCrash = st.crashNext;
            st.crashNext = false;
            const [first, second] = st.mode === 'alo' ? [process, commit] : [commit, process];
            show(1);
            first(off, () => {
              if (willCrash) {
                if (st.mode === 'amo') {
                  st.lost++;
                  w.flash('db', `le débit de l'offset ${off} est perdu !`, COL.pink, { ms: 2800 });
                }
                crash();
                return;
              }
              show(2);
              second(off, () => {
                show(-1);
                w.after(250, () => {
                  st.busy = false;
                });
              });
            });
          },
        });
      };
      marks();
      w.every(400, loop, 300);
      w.legend([
        [COL.greenD, '▲ position'],
        ['#fff', '△ offset commité'],
        [COL.gold, 'commit'],
      ]);
      w.watch([
        ['t', 'Messages traités', () => debits.size],
        ['d', 'Doublons', () => [st.dupl, st.dupl ? 'bad' : 'good'] as const],
        ['p', 'Pertes', () => [st.lost, st.lost ? 'bad' : 'good'] as const],
        ['g', 'Garantie', () => (st.mode === 'alo' ? 'at least once' : 'at most once')],
      ]);
      w.controls([
        {
          label: 'Traiter puis committer',
          on: () => st.mode === 'alo',
          fn: () => {
            st.mode = 'alo';
            show(-1);
          },
        },
        {
          label: 'Committer puis traiter',
          on: () => st.mode === 'amo',
          fn: () => {
            st.mode = 'amo';
            show(-1);
          },
        },
        {
          label: 'Planter entre les deux',
          danger: true,
          fn: () => {
            st.crashNext = true;
            w.flash('cons', 'le prochain message plantera à mi-chemin', COL.pink);
          },
        },
      ]);
    },

    transactions(w) {
      type LogId = 'o0' | 'o1';
      type Reader = 'rc' | 'ru';
      type Kind = 'commit' | 'abort' | 'crash';
      type Status = 'open' | 'commit' | 'abort';
      type TxState =
        | 'Empty'
        | 'Ongoing'
        | 'PrepareCommit'
        | 'CompleteCommit'
        | 'PrepareAbort'
        | 'CompleteAbort';
      const LOGS: readonly LogId[] = ['o0', 'o1'];
      const TCOL: Record<LogId, string> = { o0: COL.orange, o1: COL.blue };
      const PEND = '#e3dccf',
        ABORT = '#f1c4cf';
      const SC: Record<TxState, string> = {
        Empty: MUTED,
        Ongoing: ORANGE_D,
        PrepareCommit: COL.greenD,
        CompleteCommit: COL.greenD,
        PrepareAbort: COL.red,
        CompleteAbort: COL.red,
      };
      const st = {
        epoch: 1,
        state: 'Empty' as TxState,
        cur: null as number | null,
        alive: true,
        nC: 0,
        nA: 0,
        badU: 0,
      };
      const status = new Map<number, Status>();
      const seen: Record<Reader, Record<LogId, number[]>> = {
        rc: { o0: [], o1: [] },
        ru: { o0: [], o1: [] },
      };
      const pos: Record<Reader, Record<LogId, number>> = {
        rc: { o0: 0, o1: 0 },
        ru: { o0: 0, o1: 0 },
      };
      w.scene(
        [
          {
            id: 'prod',
            type: 'block',
            icon: 'app',
            x: -12,
            y: 0,
            w: 2.6,
            color: COL.orange,
            label: 'service de validation',
            dot: COL.orange,
          },
          {
            id: 'pc',
            type: 'card',
            x: -12,
            y: 0,
            z: 1.1,
            dx: -130,
            dy: -210,
            w: 250,
            h: 110,
            title: 'transactional.id = valid-1',
            lines: [[['en attente…', MUTED]]],
            lh: 17,
          },
          {
            // un rôle tenu par un broker, pas une machine à part
            id: 'coord',
            type: 'server',
            x: -1,
            y: -9,
            name: 'B2',
            color: COL.yellow,
            label: 'broker 2 · coordinateur de transactions',
          },
          {
            id: 'cc',
            type: 'card',
            x: 1.6,
            y: -9,
            dx: 30,
            dy: -70,
            w: 220,
            h: 64,
            title: '__transaction_state',
            lines: [],
          },
          { id: 'o0', type: 'log', x: 0, y: -2, cells: 12, label: 'commandes · P0' },
          { id: 'o1', type: 'log', x: 0, y: 2, cells: 12, label: 'paiements · P0' },
          {
            id: 'rc',
            type: 'block',
            icon: 'inbox',
            x: 15,
            y: -5,
            w: 2.4,
            color: COL.green,
            label: 'read_committed',
            labelAt: 'right',
            dot: COL.greenD,
          },
          {
            id: 'ru',
            type: 'block',
            icon: 'inbox',
            x: 15,
            y: 4,
            w: 2.4,
            color: COL.pink,
            label: 'read_uncommitted',
            labelAt: 'right',
            dot: COL.red,
          },
          {
            id: 'rcc',
            type: 'card',
            x: 17.4,
            y: -5,
            dx: 20,
            dy: 10,
            w: 250,
            h: 70,
            title: 'a lu',
            lines: [],
          },
          {
            id: 'ruc',
            type: 'card',
            x: 17.4,
            y: 4,
            dx: 20,
            dy: 10,
            w: 250,
            h: 70,
            title: 'a lu',
            lines: [],
          },
        ],
        [],
        { fit: true },
      );
      for (const id of LOGS) w.setFlag(id, { color: COL.greenD, text: 'LSO' });

      /** Last stable offset : premier message d'une transaction encore ouverte. */
      const lso = (id: LogId): number => w.recs(id).find((x) => x.open)?.off ?? w.end(id);
      const lsoShow = (): void => {
        for (const id of LOGS) {
          const l = lso(id);
          w.setHw(id, l < w.end(id) ? l : null);
        }
      };
      const prodShow = (step: number, n: number, kind?: Kind): void => {
        if (!st.alive) {
          w.set('pc', { lines: [[['CRASH', COL.red, true]]] });
          return;
        }
        const last: readonly [string, string] =
          kind === 'abort'
            ? ['abortTransaction()', COL.red]
            : kind === 'crash'
              ? ['(plante avant la fin)', COL.red]
              : ['commitTransaction()', COL.greenD];
        const calls: readonly (readonly [string, string])[] = [
          ['beginTransaction()', INK],
          [`send(commandes, cmd #${n})`, INK],
          [`send(paiements, débit #${n})`, INK],
          last,
        ];
        w.set('pc', {
          lines: [
            [[n ? `transaction #${n}` : 'en attente…', MUTED, true]],
            ...(n ? calls : []).map(([t, c], i): RichLine => [
              [(step === i ? '▶ ' : '  ') + (i + 1) + '. ' + t, step === i ? c : MUTED, step === i],
            ]),
          ],
        });
      };
      const coordShow = (): void => {
        w.set('cc', {
          lines: [
            [
              ['valid-1 · epoch ', INK],
              [String(st.epoch), INK, true],
            ],
            [
              ['état : ', INK],
              [st.state + (st.cur ? ` (#${st.cur})` : ''), SC[st.state], true],
            ],
          ],
        });
      };
      const tags = (who: Reader, id: LogId): Seg[] => {
        const a = seen[who][id].slice(-6);
        if (!a.length) return [['rien', MUTED]];
        return a.map((n): Seg => {
          const s = status.get(n);
          return [
            '#' + n + ' ',
            s === 'abort' ? COL.red : s === 'open' ? MUTED : INK,
            s === 'abort',
          ];
        });
      };
      const consShow = (): void => {
        const blocked = LOGS.some((id) => pos.rc[id] === lso(id) && lso(id) < w.end(id));
        const rcState: Seg = blocked
          ? [`⏸ attend la fin de #${st.cur}`, ORANGE_D, true]
          : ['✓ que du terminé', COL.greenD, true];
        w.set('rcc', {
          lines: [
            [['commandes : ', MUTED], ...tags('rc', 'o0')],
            [['paiements : ', MUTED], ...tags('rc', 'o1')],
            [rcState],
          ],
        });
        const bad = [...seen.ru.o0, ...seen.ru.o1].reverse().find((n) => status.get(n) === 'abort');
        const cur = st.cur;
        const early =
          cur !== null &&
          status.get(cur) === 'open' &&
          (seen.ru.o0.includes(cur) || seen.ru.o1.includes(cur));
        const ruState: Seg = early
          ? [`lit #${cur} avant le commit`, ORANGE_D, true]
          : bad
            ? [`⚠ a lu #${bad}, annulée`, COL.red, true]
            : ['', INK];
        w.set('ruc', {
          lines: [
            [['commandes : ', MUTED], ...tags('ru', 'o0')],
            [['paiements : ', MUTED], ...tags('ru', 'o1')],
            [ruState],
          ],
        });
      };
      const read = (who: Reader): void => {
        for (const id of LOGS) {
          const p = pos[who],
            limit = who === 'rc' ? lso(id) : w.end(id);
          while (p[id] < limit) {
            const r = w.rec(id, p[id]);
            p[id]++;
            if (!r || r.marker || r.tx === undefined || (who === 'rc' && r.aborted)) continue;
            const list = seen[who][id];
            list.push(r.tx);
            if (list.length > 20) list.shift();
            w.fly({ log: id, off: r.off }, who, {
              r: 4.5,
              color: r.open ? PEND : r.aborted ? ABORT : TCOL[id],
              dur: 0.65,
            });
          }
          w.cursor(id, who, {
            off: p[id],
            color: who === 'rc' ? COL.greenD : COL.red,
            row: who === 'rc' ? 0 : 1,
          });
        }
        consShow();
      };
      const finish = (
        n: number,
        touched: readonly LogId[],
        commit: boolean,
        then: () => void,
      ): void => {
        st.state = commit ? 'PrepareCommit' : 'PrepareAbort';
        coordShow();
        w.pulse('coord');
        touched.forEach((id, i) => {
          w.after(i * 200, () => {
            w.fly(
              'coord',
              { log: id },
              {
                text: commit ? 'C' : 'A',
                color: commit ? COL.green : COL.pink,
                dur: 0.8,
                onArrive: () => {
                  w.updateRecs(id, (r) =>
                    r.tx !== n || r.marker
                      ? r
                      : {
                          ...r,
                          open: false,
                          ...(commit ? { color: TCOL[id] } : { aborted: true, color: ABORT }),
                        },
                  );
                  w.append(id, {
                    marker: true,
                    color: commit ? COL.green : COL.pink,
                    label: commit ? 'C' : 'A',
                  });
                  if (i < touched.length - 1) return;
                  status.set(n, commit ? 'commit' : 'abort');
                  if (commit) st.nC++;
                  else {
                    st.nA++;
                    st.badU += LOGS.filter((l) => seen.ru[l].includes(n)).length;
                  }
                  st.state = commit ? 'CompleteCommit' : 'CompleteAbort';
                  coordShow();
                  lsoShow();
                  consShow();
                  w.flash(
                    'coord',
                    commit
                      ? `#${n} : les 2 messages deviennent visibles ensemble`
                      : `#${n} annulée : rien ne doit être lu`,
                    commit ? COL.green : COL.pink,
                    { ms: 2000 },
                  );
                  w.after(1400, () => {
                    st.cur = null;
                    st.state = 'Empty';
                    coordShow();
                    then();
                  });
                },
              },
            );
          });
        });
      };
      const write = (n: number, id: LogId, step: number, kind: Kind, then: () => void): void => {
        prodShow(step, n, kind);
        w.fly(
          'prod',
          { log: id },
          {
            color: PEND,
            dur: 0.7,
            onArrive: () => {
              w.append(id, { color: PEND, open: true, tx: n, label: String(n) });
              lsoShow();
              then();
            },
          },
        );
      };
      type TransactionEvent =
        | { type: 'CHOOSE_NEXT'; kind: Kind }
        | {
            type:
              | 'START'
              | 'BEGUN'
              | 'COMMAND_WRITTEN'
              | 'PAYMENT_WRITTEN'
              | 'END_RECEIVED'
              | 'RECOVERED'
              | 'FINISHED';
          };
      const tx = setup<{ number: number; next: Kind | null; kind: Kind }, TransactionEvent>({});
      const machine = tx.createMachine({
        context: { number: 0, next: null, kind: 'commit' },
        initial: 'waiting',
        on: {
          CHOOSE_NEXT: {
            actions: tx.assign({
              next: ({ event }) => {
                assertEvent(event, 'CHOOSE_NEXT');
                return event.kind;
              },
            }),
          },
        },
        states: {
          waiting: {
            on: {
              START: {
                target: 'starting',
                actions: tx.assign(({ context }) => {
                  const number = context.number + 1;
                  return {
                    number,
                    kind: context.next ?? (number % 3 === 0 ? 'abort' : 'commit'),
                    next: null,
                  };
                }),
              },
            },
          },
          starting: {
            entry: ({ context, self }) => {
              const { number, kind } = context;
              st.cur = number;
              status.set(number, 'open');
              st.alive = true;
              prodShow(0, number, kind);
              w.fly('prod', 'coord', {
                kind: 'req',
                color: '#fff',
                text: 'begin',
                dur: 0.7,
                onArrive: () => self.send({ type: 'BEGUN' }),
              });
            },
            on: { BEGUN: 'writingCommand' },
          },
          writingCommand: {
            entry: ({ context, self }) => {
              st.state = 'Ongoing';
              coordShow();
              w.pulse('coord');
              w.after(500, () =>
                write(context.number, 'o0', 1, context.kind, () =>
                  self.send({ type: 'COMMAND_WRITTEN' }),
                ),
              );
            },
            on: {
              COMMAND_WRITTEN: [
                { guard: ({ context }) => context.kind === 'crash', target: 'recovering' },
                { target: 'writingPayment' },
              ],
            },
          },
          writingPayment: {
            entry: ({ context, self }) => {
              w.after(900, () =>
                write(context.number, 'o1', 2, context.kind, () =>
                  self.send({ type: 'PAYMENT_WRITTEN' }),
                ),
              );
            },
            on: { PAYMENT_WRITTEN: 'sendingOutcome' },
          },
          sendingOutcome: {
            entry: ({ context, self }) => {
              w.after(1300, () => {
                prodShow(3, context.number, context.kind);
                const abort = context.kind === 'abort';
                w.fly('prod', 'coord', {
                  kind: 'req',
                  color: abort ? COL.pink : COL.green,
                  text: abort ? 'abort' : 'commit',
                  dur: 0.7,
                  onArrive: () => self.send({ type: 'END_RECEIVED' }),
                });
              });
            },
            on: { END_RECEIVED: 'finishing' },
          },
          recovering: {
            entry: ({ context, self }) => {
              const n = context.number;
              w.after(700, () => {
                st.alive = false;
                prodShow(-1, n, 'crash');
                w.set('prod', { down: true });
                w.burst('prod', 'fail');
                w.flash('o0', 'commande écrite, paiement jamais envoyé', COL.pink, { ms: 2600 });
                w.after(2600, () => {
                  st.alive = true;
                  w.set('prod', { down: false });
                  w.set('pc', {
                    lines: [
                      [['redémarrage', MUTED, true]],
                      [['▶ initTransactions()', INK, true]],
                      [['  même transactional.id', MUTED]],
                      [['  → epoch +1', MUTED]],
                    ],
                  });
                  w.fly('prod', 'coord', {
                    kind: 'req',
                    color: '#fff',
                    text: 'init',
                    dur: 0.7,
                    onArrive: () => self.send({ type: 'RECOVERED' }),
                  });
                });
              });
            },
            on: {
              RECOVERED: {
                target: 'finishing',
                actions: ({ context }) => {
                  st.epoch++;
                  coordShow();
                  w.pulse('coord');
                  w.flash(
                    'coord',
                    `epoch ${st.epoch} : la transaction #${context.number} abandonnée est annulée`,
                    COL.pink,
                    { ms: 2400 },
                  );
                },
              },
            },
          },
          finishing: {
            entry: ({ context, self }) => {
              const done = (): void => {
                w.after(900, () => self.send({ type: 'FINISHED' }));
              };
              if (context.kind === 'crash') {
                w.after(900, () => finish(context.number, ['o0'], false, done));
              } else finish(context.number, LOGS, context.kind === 'commit', done);
            },
            on: { FINISHED: { target: 'waiting', actions: tx.raise({ type: 'START' }) } },
          },
        },
      });
      const actor = createActor(machine).start();
      w.onReset(() => actor.stop());
      prodShow(-1, 0);
      coordShow();
      consShow();
      w.after(700, () => actor.send({ type: 'START' }));
      w.every(
        450,
        () => {
          read('rc');
          read('ru');
        },
        300,
      );
      w.legend([
        [PEND, 'en attente'],
        [ABORT, 'annulé'],
        [COL.greenD, '▲ read_committed · LSO'],
        [COL.red, '▲ read_uncommitted'],
      ]);
      w.watch([
        ['c', 'Transactions commitées', () => [st.nC, 'good'] as const],
        ['a', 'Annulées', () => [st.nA, st.nA ? 'warn' : ''] as const],
        ['rc', 'Annulés lus (read_committed)', () => ['0', 'good'] as const],
        ['ru', 'Annulés lus (read_uncommitted)', () => [st.badU, st.badU ? 'bad' : ''] as const],
      ]);
      w.controls([
        {
          label: 'Prochaine : commit',
          on: () => actor.getSnapshot().context.next === 'commit',
          fn: () => actor.send({ type: 'CHOOSE_NEXT', kind: 'commit' }),
        },
        {
          label: 'Prochaine : abort',
          on: () => actor.getSnapshot().context.next === 'abort',
          fn: () => actor.send({ type: 'CHOOSE_NEXT', kind: 'abort' }),
        },
        {
          label: 'Plantage du producer',
          danger: true,
          on: () => actor.getSnapshot().context.next === 'crash',
          fn: () => actor.send({ type: 'CHOOSE_NEXT', kind: 'crash' }),
        },
      ]);
    },
  },
});
