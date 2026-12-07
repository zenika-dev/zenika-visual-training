/*
 * Scène « Les schémas » : JSON contre Avro, Schema Registry, désérialisation, lecteur / écrivain, compatibilité.
 * Une fonction par étape de src/cours/04-schemas.md.
 */
import {
  defineScene,
  type CardSpec,
  type Legend,
  type RichLine,
  type WatchItem,
} from '@zenika-visual-training/engine/types';
import { COL, INK } from '@zenika-visual-training/engine/iso';
import { cycle, enc, hex, hexLines, avroStr, MUTED, PURPLE_D, ORANGE_D } from './lib/kit';

type Field = 'nom' | 'prenom' | 'telephone_fixe' | 'fax';
type Client = Record<Field, string>;
const CLIENTS: readonly Client[] = [
  { nom: 'kafka', prenom: 'franz', telephone_fixe: '0112345678', fax: '0123456789' },
  { nom: 'curie', prenom: 'marie', telephone_fixe: '0145678901', fax: '0145678902' },
  { nom: 'turing', prenom: 'alan', telephone_fixe: '0187654321', fax: '0187654322' },
];
const client = (i: number): Client => cycle(CLIENTS, i);
const V1: readonly Field[] = ['nom', 'prenom', 'telephone_fixe', 'fax'];
const avroClient = (c: Client, id = 7): number[] => [
  0,
  0,
  0,
  0,
  id,
  ...V1.flatMap((f) => avroStr(c[f])),
];
const jsonClient = (c: Client): number[] => Array.from(enc(JSON.stringify(c)));
const SCHEMA: readonly RichLine[] = [
  '{ "type": "record", "name": "Client",',
  '  "fields": [',
  '    { "name": "nom",            "type": "string" },',
  '    { "name": "prenom",         "type": "string" },',
  '    { "name": "telephone_fixe", "type": "string" },',
  '    { "name": "fax",            "type": "string" }',
  '  ] }',
];
const objLines = (c: Client): RichLine[] => [
  [['Client {', INK, true]],
  ...V1.map((f): RichLine => [[`  ${f.padEnd(15)}= "${c[f]}"`, INK]]),
  [['}', INK, true]],
];
const anatomy = (b: readonly number[]): RichLine[] => [
  [
    ['octet 0       ', MUTED],
    ['00', COL.red, true],
    ['           magic byte', MUTED],
  ],
  [
    ['octets 1 à 4  ', MUTED],
    ['00 00 00 07', PURPLE_D, true],
    ['  id du schéma = 7', MUTED],
  ],
  [
    ['octets 5 et + ', MUTED],
    [hex(b.slice(5, 13)).join(' ') + ' …', INK, true],
  ],
  [[`${b.length} octets : le schéma n'est PAS dans le message`, INK, true]],
];
const card = (
  id: string,
  dx: number,
  dy: number,
  w: number,
  h: number,
  o: Partial<CardSpec>,
): CardSpec => ({ id, type: 'card', x: 0, y: 0, dx, dy, w, h, fs: 10.5, ...o });
const LEG_AVRO: Legend = [
  [COL.red, 'magic byte'],
  [PURPLE_D, 'id du schéma'],
  [INK, 'données'],
];
const passFail = (
  ok: boolean,
  yes: string,
  no: string,
  noTone: 'bad' | 'warn' = 'bad',
): ReturnType<WatchItem[2]> => (ok ? [yes, 'good'] : [no, noTone]);

/** Champ d'un schéma : nom, et valeur par défaut éventuelle. */
type SchemaField = readonly [name: string, def?: string];

export default defineScene({
  legend: LEG_AVRO,
  steps: {
    avro(w) {
      const st: { fmt: 'json' | 'avro'; i: number; j: number; a: number } = {
        fmt: 'json',
        i: 0,
        j: 0,
        a: 0,
      };
      w.scene(
        [
          card('schema', -560, -190, 400, 150, {
            title: 'client.avsc',
            lines: SCHEMA,
            fs: 10,
            lh: 15,
          }),
          card('app', -560, 0 + 30, 300, 140, {
            fill: COL.orange,
            title: 'Objet Client',
            lines: objLines(client(0)),
            lh: 15,
          }),
          card('ser', -110, -110, 380, 190, { fill: COL.yellow, title: 'Serializer', sub: 'JSON' }),
          card('out', 330, -70, 200, 110, {
            title: 'Taille par message',
            lines: [[['essayez les deux', MUTED]]],
          }),
        ],
        [],
        { fit: true },
      );
      w.every(
        2300,
        () => {
          const c = client(st.i++),
            avro = st.fmt === 'avro',
            b = avro ? avroClient(c) : jsonClient(c);
          w.set('app', { lines: objLines(c) });
          w.pulse('app');
          w.fly('app', 'ser', {
            fromAt: 'r',
            toAt: 'l',
            color: COL.orange,
            text: 'Client',
            dur: 0.7,
            onArrive: () => {
              w.set('ser', {
                sub: avro ? 'KafkaAvroSerializer' : 'JSON (StringSerializer)',
                lines: hexLines(b, 12, { avro, max: 7 }),
              });
              w.pulse('ser');
              w.fly('ser', 'out', {
                fromAt: 'r',
                toAt: 'l',
                color: avro ? COL.purple : COL.yellow,
                text: b.length + ' o',
                dur: 0.7,
                onArrive: () => {
                  if (avro) st.a = b.length;
                  else st.j = b.length;
                  w.set('out', {
                    lines: [
                      [
                        ['JSON : ', INK],
                        [st.j ? st.j + ' o' : '?', INK, true],
                      ],
                      [
                        ['Avro : ', INK],
                        [st.a ? st.a + ' o' : '?', COL.greenD, true],
                      ],
                      [
                        [
                          st.j && st.a
                            ? `gain : −${Math.round(100 - (st.a * 100) / st.j)} %`
                            : 'essayez les deux',
                          MUTED,
                        ],
                      ],
                    ],
                  });
                  w.pulse('out');
                },
              });
            },
          });
        },
        300,
      );
      w.watch([
        ['fmt', 'Format', () => st.fmt.toUpperCase()],
        ['j', 'Taille JSON', () => (st.j ? st.j + ' o' : '–')],
        ['a', 'Taille Avro', () => (st.a ? ([st.a + ' o', 'good'] as const) : '–')],
      ]);
      w.controls([
        {
          label: 'JSON',
          on: () => st.fmt === 'json',
          fn: () => {
            st.fmt = 'json';
          },
        },
        {
          label: 'Avro',
          on: () => st.fmt === 'avro',
          fn: () => {
            st.fmt = 'avro';
          },
        },
      ]);
    },

    registry(w) {
      const st = { cached: false, n: 0, calls: 0, i: 0 };
      w.scene(
        [
          {
            id: 'app',
            type: 'block',
            icon: 'send',
            x: -11,
            y: -1,
            w: 2.4,
            color: COL.orange,
            label: 'producer',
            dot: COL.orange,
          },
          {
            id: 'reg',
            type: 'cyl',
            icon: 'file',
            x: 1,
            y: -11,
            r: 1.1,
            h: 1.6,
            bands: 2,
            color: COL.purple,
            label: 'Schema Registry',
            dot: COL.purple,
          },
          card('regc', 330, -230, 250, 70, {
            title: 'subject clients-value',
            lines: [[['(vide)', MUTED]]],
          }),
          card('ser', -150, -80, 360, 140, {
            fill: COL.yellow,
            title: 'KafkaAvroSerializer',
            sub: 'cache : vide',
            lines: [[['en attente…', MUTED]]],
          }),
          {
            id: 'l0',
            type: 'log',
            x: 5,
            y: 5,
            cells: 12,
            label: 'topic clients · P0',
            labelAt: 'end',
          },
        ],
        [],
        { fit: true },
      );
      w.every(
        2200,
        () => {
          const b = avroClient(client(st.i++));
          w.pulse('app');
          w.fly('app', 'ser', {
            toAt: 'l',
            color: COL.orange,
            text: 'Client',
            dur: 0.7,
            onArrive: () => {
              const emit = (): void => {
                w.set('ser', { sub: 'cache : clients-value v1 → id 7', lines: anatomy(b) });
                w.pulse('ser');
                w.fly(
                  'ser',
                  { log: 'l0' },
                  {
                    fromAt: 'b',
                    color: COL.purple,
                    text: '00 | 00 00 00 07 | …',
                    dur: 0.8,
                    onArrive: () => {
                      w.append('l0', { color: COL.purple, label: 'v1' });
                      st.n++;
                    },
                  },
                );
              };
              if (st.cached) {
                w.flash('ser', 'id 7 trouvé en cache', COL.green, { ms: 900 });
                emit();
                return;
              }
              st.calls++;
              w.fly('ser', 'reg', {
                fromAt: 't',
                color: '#fff',
                kind: 'req',
                text: 'POST /subjects/clients-value/versions',
                dur: 1,
                onArrive: () => {
                  w.set('regc', {
                    lines: [
                      [
                        ['v1  → ', INK],
                        ['id 7', PURPLE_D, true],
                      ],
                      [['schéma Client (4 champs)', MUTED]],
                    ],
                  });
                  w.pulse('reg');
                  w.fly('reg', 'ser', {
                    toAt: 't',
                    color: COL.purple,
                    text: 'id = 7',
                    dur: 1,
                    onArrive: () => {
                      st.cached = true;
                      w.flash('ser', 'id mis en cache', COL.purple);
                      emit();
                    },
                  });
                },
              });
            },
          });
        },
        300,
      );
      w.legend([...LEG_AVRO, [COL.purple, 'message Avro']]);
      w.watch([
        ['n', 'Messages envoyés', () => st.n],
        ['c', 'Appels au registry', () => [st.calls, 'good'] as const],
        ['o', 'Octets par message', () => avroClient(client(0)).length + ' o'],
      ]);
    },

    deserialisation(w) {
      const st = { cached: false, n: 0, calls: 0, pos: 0, busy: false };
      w.scene(
        [
          { id: 'l0', type: 'log', x: -13, y: 0, cells: 10, label: 'topic clients · P0' },
          {
            id: 'reg',
            type: 'cyl',
            icon: 'file',
            x: 3,
            y: -11,
            r: 1.1,
            h: 1.6,
            bands: 2,
            color: COL.purple,
            label: 'Schema Registry · id 7 → Client',
            dot: COL.purple,
          },
          card('des', -40, -60, 360, 170, {
            fill: COL.yellow,
            title: 'KafkaAvroDeserializer',
            sub: 'cache : vide',
            lines: [[['en attente…', MUTED]]],
          }),
          {
            id: 'cons',
            type: 'block',
            icon: 'inbox',
            x: 14,
            y: 6,
            w: 2.4,
            color: COL.green,
            label: 'consumer',
            dot: COL.green,
          },
          card('obj', 400, 130, 220, 80, {
            fill: COL.green,
            title: 'objet Client',
            lines: [[['—', MUTED]]],
          }),
        ],
        [],
        { fit: true },
      );
      // n : indice du client encodé dans le message
      w.fill(
        'l0',
        Array.from({ length: 6 }, (_, i) => ({ color: COL.purple, label: 'v1', n: i })),
      );
      const mark = (): void => {
        w.cursor('l0', 'c', { off: st.pos, color: COL.greenD });
      };
      mark();
      w.every(
        2200,
        () => {
          w.append('l0', { color: COL.purple, label: 'v1', n: w.end('l0') });
        },
        1500,
      );
      w.every(
        2300,
        () => {
          if (st.pos >= w.end('l0') || st.busy) return;
          const off = st.pos,
            c = client(w.rec('l0', off)?.n ?? off),
            b = avroClient(c);
          st.busy = true;
          w.fly({ log: 'l0', off }, 'des', {
            toAt: 'l',
            color: COL.purple,
            text: '00 | 00 00 00 07 | …',
            dur: 0.9,
            onArrive: () => {
              st.pos = off + 1;
              mark();
              const decode = (): void => {
                w.set('des', {
                  sub: 'cache : id 7 → Client',
                  lines: [
                    [
                      ['lit 00 → OK, id = ', INK],
                      ['7', PURPLE_D, true],
                    ],
                    [['décode ' + hex(b.slice(5, 13)).join(' ') + ' …', INK]],
                    ...V1.map((f): RichLine => [[`  ${f.padEnd(15)}→ "${c[f]}"`, MUTED]]),
                  ],
                });
                w.pulse('des');
                w.fly('des', 'cons', {
                  fromAt: 'r',
                  color: COL.green,
                  text: 'Client',
                  dur: 0.8,
                  onArrive: () => {
                    st.n++;
                    st.busy = false;
                    w.pulse('cons');
                    w.set('obj', {
                      lines: [
                        [['nom    = ' + c.nom, INK, true]],
                        [['prenom = ' + c.prenom, INK, true]],
                        [['offset ' + off, MUTED]],
                      ],
                    });
                  },
                });
              };
              if (st.cached) {
                decode();
                return;
              }
              st.calls++;
              w.fly('des', 'reg', {
                fromAt: 't',
                kind: 'req',
                color: '#fff',
                text: 'GET /schemas/ids/7',
                dur: 1,
                onArrive: () => {
                  w.fly('reg', 'des', {
                    toAt: 't',
                    color: COL.purple,
                    text: 'schéma Client',
                    dur: 1,
                    onArrive: () => {
                      st.cached = true;
                      w.flash('des', 'schéma mis en cache', COL.purple);
                      decode();
                    },
                  });
                },
              });
            },
          });
        },
        400,
      );
      w.legend([
        [COL.purple, 'message Avro'],
        [COL.green, 'objet Client'],
        [COL.greenD, '▲ position du consumer'],
      ]);
      w.watch([
        ['n', 'Messages lus', () => st.n],
        ['c', 'Appels au registry', () => [st.calls, 'good'] as const],
      ]);
    },

    lecteur(w) {
      interface Version {
        v: string;
        f: readonly SchemaField[];
      }
      const A: Version = { v: 'V1', f: [['nom'], ['prenom'], ['telephone_fixe'], ['fax']] };
      const B: Version = {
        v: 'V2',
        f: [['nom'], ['prenom'], ['telephone_fixe'], ['email', 'null']],
      };
      type Flow = readonly [from: string, to: string, color: string];
      const st: { dir: 0 | 1; flows: Flow[]; err: string | null } = {
        dir: 0,
        flows: [],
        err: null,
      };
      const field = (id: string, dx: number, i: number, text: string, fill: string): CardSpec =>
        card(id, dx, -130 + i * 66, 200, 40, { title: text, fill, fs: 11 });
      const build = (): void => {
        const W = st.dir === 0 ? A : B,
          R = st.dir === 0 ? B : A;
        const has = (v: Version, n: string): boolean => v.f.some((x) => x[0] === n);
        const E: CardSpec[] = [
          card('hw', -460, -205, 200, 40, { title: `données ${W.v}`, fill: COL.orange }),
          card('hr', 280, -205, 200, 40, { title: `lecteur ${R.v}`, fill: COL.green }),
        ];
        const flows: Flow[] = [],
          defs: string[] = [],
          ign: string[] = [];
        let err: string | null = null;
        W.f.forEach(([n], i) => {
          E.push(field(`w-${n}`, -460, i, n, COL.orange));
        });
        for (const [i, [n, def]] of R.f.entries()) {
          const inW = has(W, n);
          E.push(
            field(
              `r-${n}`,
              280,
              i,
              n + (def ? ` (défaut ${def})` : ''),
              inW ? COL.green : def ? COL.yellow : COL.pink,
            ),
          );
          if (inW) flows.push([`w-${n}`, `r-${n}`, COL.orange]);
          else if (def) {
            defs.push(n);
            E.push(field(`m-${n}`, -90, i, `absent → ${def}`, COL.yellow));
            flows.push([`m-${n}`, `r-${n}`, COL.yellow]);
          } else {
            err = n;
            E.push(field(`m-${n}`, -90, i, 'absent, pas de défaut !', COL.pink));
          }
        }
        W.f.forEach(([n], i) => {
          if (has(R, n)) return;
          ign.push(n);
          E.push(field(`i-${n}`, -90, i + 0.68, 'ignoré par le lecteur', '#fff'));
          flows.push([`w-${n}`, `i-${n}`, '#fff']);
        });
        E.push(
          card(
            'res',
            -460,
            180,
            940,
            76,
            err
              ? {
                  fill: COL.pink,
                  title: 'Résultat : erreur ✗',
                  lines: [
                    [
                      [
                        `le lecteur ${R.v} attend « ${err} », la donnée ne l'a pas et il n'a pas de défaut : un lecteur ${R.v} ne peut pas lire des données ${W.v}`,
                        INK,
                      ],
                    ],
                  ],
                }
              : {
                  fill: COL.green,
                  title: 'Résultat : lecture réussie ✓',
                  lines: [
                    [
                      [
                        `${ign.length ? ign.join(', ') + ' ignoré' : "rien d'ignoré"}${defs.length ? ' · ' + defs.join(', ') + ' = valeur par défaut' : ''} : un lecteur ${R.v} sait lire des données ${W.v}`,
                        INK,
                      ],
                    ],
                  ],
                },
          ),
        );
        st.flows = flows;
        st.err = err;
        w.scene(E, [], { fit: true });
      };
      build();
      w.every(
        1600,
        () => {
          st.flows.forEach(([a, b, c], i) => {
            w.after(i * 120, () => {
              w.fly(a, b, { fromAt: 'r', toAt: 'l', color: c, r: 5, dur: 0.8, lift: 20 });
            });
          });
        },
        600,
      );
      w.legend([
        [COL.green, 'lu'],
        ['#fff', 'ignoré'],
        [COL.yellow, 'valeur par défaut'],
        [COL.pink, 'erreur'],
      ]);
      w.watch([['res', 'Lecture', () => passFail(!st.err, 'réussie', 'impossible')]]);
      w.controls([
        {
          label: 'données V1 → lecteur V2',
          on: () => st.dir === 0,
          fn: () => {
            st.dir = 0;
            build();
          },
        },
        {
          label: 'données V2 → lecteur V1',
          on: () => st.dir === 1,
          fn: () => {
            st.dir = 1;
            build();
          },
        },
      ]);
    },

    compat(w) {
      const BASE: readonly SchemaField[] = [
        ['nom'],
        ['prenom'],
        ['telephone_fixe'],
        ['fax'],
        ['email', 'null'],
      ];
      interface Change {
        label: string;
        f: (f: readonly SchemaField[]) => SchemaField[];
      }
      const CH: readonly Change[] = [
        { label: '+ portable (avec défaut)', f: (f) => [...f, ['portable', 'null']] },
        { label: '− email (avec défaut)', f: (f) => f.filter((x) => x[0] !== 'email') },
        { label: '− fax (sans défaut)', f: (f) => f.filter((x) => x[0] !== 'fax') },
        { label: '+ date_naissance (sans défaut)', f: (f) => [...f, ['date_naissance']] },
      ];
      const has = (f: readonly SchemaField[], n: string): boolean => f.some((x) => x[0] === n);
      /** Un lecteur R sait-il lire des données écrites avec W ? */
      const test = (
        R: readonly SchemaField[],
        W: readonly SchemaField[],
      ): { ok: boolean; lines: RichLine[] } => {
        const lines: RichLine[] = [];
        let ok = true;
        for (const [n, d] of R) {
          if (has(W, n))
            lines.push([
              [n.padEnd(15), INK],
              ['lu', COL.greenD, true],
            ]);
          else if (d)
            lines.push([
              [n.padEnd(15), INK],
              [`absent → défaut ${d}`, ORANGE_D, true],
            ]);
          else {
            ok = false;
            lines.push([
              [n.padEnd(15), INK],
              ['absent, pas de défaut ✗', COL.red, true],
            ]);
          }
        }
        for (const [n] of W)
          if (!has(R, n))
            lines.push([
              [n.padEnd(15), MUTED],
              ['ignoré', MUTED],
            ]);
        return { ok, lines };
      };
      const st = { ch: 0, b: true, f: true };
      const build = (): void => {
        const V2 = cycle(CH, st.ch).f(BASE);
        const added = V2.filter((x) => !has(BASE, x[0])).map((x) => x[0]);
        const removed = BASE.filter((x) => !has(V2, x[0])).map((x) => x[0]);
        const fl = (f: readonly SchemaField[], mark = false): RichLine[] =>
          f.map(([n, d]): RichLine => {
            const isNew = mark && added.includes(n);
            return [
              [isNew ? '+ ' : '  ', COL.greenD, true],
              [`${n}${d ? ' (défaut ' + d + ')' : ''}`, isNew ? COL.greenD : INK, isNew],
            ];
          });
        const b = test(V2, BASE),
          f = test(BASE, V2);
        st.b = b.ok;
        st.f = f.ok;
        const row = (m: string, ok: boolean, who: string): RichLine => [
          [m.padEnd(9), INK, true],
          [ok ? '200 accepté' : '409 refusé', ok ? COL.greenD : COL.red, true],
          [ok ? '  ' + who : '', MUTED],
        ];
        w.scene(
          [
            card('old', -560, -200, 260, 130, {
              fill: COL.orange,
              title: 'V1 · version actuelle',
              lines: fl(BASE),
              lh: 16,
            }),
            card('new', -560, 20, 260, 150, {
              fill: COL.purple,
              title: 'V2 · version proposée',
              lines: [
                ...fl(V2, true),
                ...removed.map((n): RichLine => [
                  ['− ', COL.red, true],
                  [n, COL.red, true],
                ]),
              ],
              lh: 16,
            }),
            card('tb', -220, -200, 380, 150, {
              fill: b.ok ? COL.green : COL.pink,
              title: 'Test BACKWARD ' + (b.ok ? '✓' : '✗'),
              sub: 'lecteur V2 ← données V1',
              lines: b.lines,
              lh: 15,
            }),
            card('tf', -220, 20, 380, 150, {
              fill: f.ok ? COL.green : COL.pink,
              title: 'Test FORWARD ' + (f.ok ? '✓' : '✗'),
              sub: 'lecteur V1 ← données V2',
              lines: f.lines,
              lh: 15,
            }),
            card('ver', 220, -120, 330, 140, {
              title: 'Le registry répond',
              sub: 'si le subject est en…',
              lh: 20,
              lines: [
                row('BACKWARD', b.ok, "consumers d'abord"),
                row('FORWARD', f.ok, "producers d'abord"),
                row('FULL', b.ok && f.ok, 'ordre indifférent'),
              ],
            }),
          ],
          [],
          { fit: true },
        );
        for (const id of ['tb', 'tf', 'ver']) w.pulse(id);
      };
      build();
      w.every(
        1900,
        () => {
          w.fly('old', 'tb', {
            fromAt: 'r',
            toAt: 'l',
            color: COL.orange,
            text: 'données V1',
            dur: 0.7,
            onArrive: () => {
              w.fly('tb', 'ver', {
                fromAt: 'r',
                toAt: 'l',
                r: 5,
                color: st.b ? COL.green : COL.pink,
                dur: 0.6,
              });
            },
          });
          w.fly('new', 'tf', {
            fromAt: 'r',
            toAt: 'l',
            color: COL.purple,
            text: 'données V2',
            dur: 0.7,
            onArrive: () => {
              w.fly('tf', 'ver', {
                fromAt: 'r',
                toAt: 'l',
                r: 5,
                color: st.f ? COL.green : COL.pink,
                dur: 0.6,
              });
            },
          });
        },
        500,
      );
      w.legend([
        [COL.green, 'test réussi'],
        [COL.pink, 'test échoué'],
      ]);
      w.watch([
        ['b', 'Test BACKWARD', () => passFail(st.b, 'passe', 'échoue')],
        ['f', 'Test FORWARD', () => passFail(st.f, 'passe', 'échoue')],
        ['full', 'FULL', () => passFail(st.b && st.f, 'compatible', 'refusé', 'warn')],
      ]);
      w.controls(
        CH.map((c, i) => ({
          label: c.label,
          on: () => st.ch === i,
          fn: () => {
            st.ch = i;
            build();
          },
        })),
      );
    },
  },
});
