/*
 * Scène « Strimzi » : opérateurs, topics et utilisateurs, rolling update, Cruise Control, clients.
 * Une fonction par étape de cours/20-strimzi.md.
 */
import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene, type RichLine } from '@zenika-visual-training/engine/types';
import type { World } from '@zenika-visual-training/engine/world';
import { createActor, setup } from 'xstate';
import { rebalanceMachine } from './strimzi/rebalance-machine';
import {
  block,
  board,
  card,
  comp,
  K,
  manifest,
  MUTED,
  pad,
  pod,
  script,
  tint,
  wire,
  type Board,
} from './lib/board';

const BROKER = '#2f3b52';
const CTRL = COL.purple;
const OP = COL.yellow;

/** Position d'un broker. */
const brokerAt = (i: number): { x: number; y: number } => ({ x: 2, y: -15 + i * 5.5 });

interface Kafka {
  b: Board;
  /** Partitions (topic, numéro, broker) ; la couleur suit la partition. */
  parts: { id: string; p: number; broker: number }[];
  brokers: number;
  down: Set<number>;
  note: (string | null)[];
  draw(): void;
}

function kafka(w: World, brokers = 3, parts = 6): Kafka {
  const b = board(w);
  const k: Kafka = {
    b,
    parts: [],
    brokers,
    down: new Set(),
    note: [],
    draw() {
      for (let i = 0; i < 4; i++) {
        const { x, y } = brokerAt(i);
        if (i >= k.brokers) {
          b.del('br-' + i, 'bp-' + i);
          continue;
        }
        const off = k.down.has(i);
        b.put(
          pad('bp-' + i, x, y, 8, 4, null, { color: off ? '#e9e6e0' : '#f3f4f8' }),
          pod('br-' + i, x + 0.6, y + 1.4, BROKER, {
            label: 'broker ' + i,
            down: off,
            badge: k.note[i] ?? null,
            badgeFill: COL.yellow,
          }),
        );
      }
      const seen = new Map<number, number>();
      for (const p of k.parts) {
        const n = seen.get(p.broker) ?? 0;
        seen.set(p.broker, n + 1);
        const { x, y } = brokerAt(p.broker);
        b.put(
          block(p.id, x + 2.4 + (n % 5) * 1.05, y + 0.7 + Math.floor(n / 5) * 1.3, {
            w: 0.8,
            d: 0.8,
            h: 0.45,
            color: tint(p.p),
            dim: k.down.has(p.broker),
          }),
        );
      }
      b.draw();
    },
  };
  // chaque partition a trois réplicas, répartis en tourniquet
  for (let p = 0; p < parts; p++)
    for (let r = 0; r < 3; r++) k.parts.push({ id: `p${p}-r${r}`, p, broker: (p + r) % brokers });
  return k;
}

export default defineScene({
  legend: [
    [OP, 'opérateurs Strimzi'],
    [CTRL, 'contrôleurs KRaft'],
    [BROKER, 'brokers'],
  ],
  steps: {
    operateurs(w) {
      const b = board(w);
      b.put(
        comp('op', -10, -12, OP, 'Cluster Operator', { fs: 8.5 }),
        manifest(
          'cr',
          -20,
          -4,
          'Kafka events',
          'kafka:\n  version: 4.1.0\nnodePools:\n  controllers: 3\n  brokers: 3',
          { w: 180 },
        ),
        pad('pool-c', 1, -16, 8, 4, 'KafkaNodePool controllers', { color: '#f4f0fb' }),
        pad('pool-b', 1, -8, 8, 4, 'KafkaNodePool brokers', { color: '#f3f4f8' }),
      ).wire(wire('op', 'pool-c'), wire('op', 'pool-b'));
      b.draw(true);
      const steps: [number, () => void][] = [];
      for (let i = 0; i < 3; i++)
        steps.push([
          700,
          () => {
            b.put(pod('c-' + i, 2 + i * 2.4, -14.6, CTRL, { label: 'controller-' + i })).draw();
            w.burst('c-' + i, 'ok');
          },
        ]);
      steps.push([
        900,
        () => {
          b.wire(wire('c-0', 'c-1', { color: CTRL }), wire('c-1', 'c-2', { color: CTRL })).draw();
          w.flash('pool-c', 'quorum KRaft élu', CTRL, { ms: 1400 });
        },
      ]);
      for (let i = 0; i < 3; i++)
        steps.push([
          700,
          () => {
            b.put(pod('b-' + i, 2 + i * 2.4, -6.6, BROKER, { label: 'broker-' + i })).draw();
            w.burst('b-' + i, 'ok');
          },
        ]);
      steps.push([
        900,
        () => {
          b.put(
            comp('eo', -10, -4, OP, 'Entity Operator', { fs: 8.5 }),
            card(
              'made',
              -10,
              3,
              'créés par l’opérateur',
              ['pods + PVC', 'Services (bootstrap, par broker)', 'certificats TLS', 'ConfigMaps'],
              { w: 230 },
            ),
          )
            .wire(wire('op', 'eo'))
            .draw();
          b.draw(true);
          w.flash('op', 'Kafka events : Ready', COL.green, { ms: 1600 });
        },
      ]);
      script(w, [[400, () => w.pulse('op')], ...steps]);
    },

    entites(w) {
      const k = kafka(w, 3, 6);
      let parts = 6;
      /** `main` : l'admin crée tout à la main ; `yaml` : KafkaTopic et KafkaUser dans Git. */
      let mode: 'main' | 'yaml' = 'main';
      let touched = false;
      const MANUAL_IDS = ['admin', 'team'];
      const YAML_IDS = ['to', 'uo', 'topic', 'user', 'sec'];
      const draw = (): void => {
        const manual = mode === 'main';
        if (manual) {
          k.b
            .del(...YAML_IDS)
            .unwire('to>boot', 'uo>boot', 'uo>sec')
            .put(
              comp('admin', -16, -9, K.client, 'admin Kafka', { label: 'son terminal' }),
              comp('team', -16, 2, K.client, 'équipe facturation'),
            );
        } else {
          k.b
            .del(...MANUAL_IDS)
            .put(
              comp('to', -9, -13, OP, 'Topic Operator', { fs: 8.5 }),
              comp('uo', -9, -2, OP, 'User Operator', { fs: 8.5 }),
              manifest(
                'topic',
                -21,
                -15,
                'KafkaTopic commandes',
                `partitions: ${parts}\nreplicas: 3`,
                { w: 170 },
              ),
              manifest(
                'user',
                -21,
                -4,
                'KafkaUser facturation',
                'authentication: scram\nacls: Read commandes',
                { w: 190 },
              ),
              comp('sec', -9, 5, K.secret, 'Secret', { fs: 9, label: 'facturation' }),
            )
            .wire(wire('to', 'boot'), wire('uo', 'boot'), wire('uo', 'sec'));
        }
        // une seule porte d'entrée vers le cluster : le Service bootstrap, qui mène à tous les brokers
        k.b
          .put(
            comp('boot', -3, -9, K.svc, 'Service', {
              fs: 9,
              label: 'events-kafka-bootstrap',
            }),
          )
          .wire(wire('boot', 'br-0'), wire('boot', 'br-1'), wire('boot', 'br-2'));
        k.b.put(
          card(
            'bilan',
            -6,
            13,
            manual ? 'À la main : le problème' : 'En ressources Kubernetes',
            manual
              ? [
                  [['✗ ', COL.red], 'rien dans Git : qui a créé ce topic, avec quelle config ?'],
                  [['✗ ', COL.red], 'recette et prod divergent au fil des commandes'],
                  [['✗ ', COL.red], 'le mot de passe circule par message'],
                ]
              : [
                  [['✓ ', COL.greenD], 'topics et droits dans Git, relus en revue'],
                  [['✓ ', COL.greenD], 'mêmes fichiers pour chaque environnement'],
                  [['✓ ', COL.greenD], 'le mot de passe arrive dans un Secret'],
                ],
            { w: 360 },
          ),
        );
        k.draw();
      };
      /** Le cluster applique la demande : elle vaut pour tous les brokers. */
      const fanOut = (color: string): void => {
        for (let i = 0; i < 3; i++)
          w.fly('boot', 'br-' + i, { kind: 'req', color, dur: 0.45, pop: false });
      };
      const playManual = (): void => {
        script(w, [
          [
            300,
            () =>
              w.fly('admin', 'boot', {
                kind: 'req',
                color: COL.pink,
                text: 'kafka-topics.sh --create',
                dur: 0.8,
                onArrive: () => fanOut(COL.pink),
              }),
          ],
          [
            1300,
            () =>
              w.fly('admin', 'boot', {
                kind: 'req',
                color: COL.pink,
                text: 'kafka-acls.sh --add',
                dur: 0.8,
                onArrive: () => fanOut(COL.pink),
              }),
          ],
          [
            1300,
            () =>
              w.fly('admin', 'team', {
                kind: 'msg',
                color: COL.red,
                text: 'mot de passe par message',
                dur: 0.8,
              }),
          ],
          [1200, () => w.flash('admin', 'aucune trace de ces commandes', COL.pink, { ms: 1800 })],
        ]);
      };
      const playYaml = (): void => {
        script(w, [
          [
            300,
            () => w.fly('topic', 'to', { kind: 'msg', color: OP, text: 'nouveau topic', dur: 0.7 }),
          ],
          [
            900,
            () =>
              w.fly('to', 'boot', {
                kind: 'req',
                color: OP,
                text: 'CreateTopics',
                dur: 0.7,
                onArrive: () => fanOut(OP),
              }),
          ],
          [
            1200,
            () =>
              w.fly('user', 'uo', {
                kind: 'msg',
                color: OP,
                text: 'nouvel utilisateur',
                dur: 0.7,
              }),
          ],
          [
            900,
            () => {
              w.fly('uo', 'boot', {
                kind: 'req',
                color: OP,
                text: 'SCRAM + ACL',
                dur: 0.7,
                onArrive: () => fanOut(OP),
              });
              w.fly('uo', 'sec', { kind: 'msg', color: K.secret, text: 'mot de passe', dur: 0.7 });
            },
          ],
        ]);
      };
      const show = (m: 'main' | 'yaml'): void => {
        mode = m;
        draw();
        if (m === 'main') playManual();
        else playYaml();
      };
      draw();
      k.b.draw(true);
      playManual();
      // sans clic, on enchaîne sur la solution
      w.after(6500, () => {
        if (!touched) show('yaml');
      });
      const resize = (n: number): void => {
        touched = true;
        if (mode !== 'yaml') {
          mode = 'yaml';
          draw();
        }
        if (n < parts) {
          w.fly('to', 'boot', {
            kind: 'req',
            color: COL.red,
            text: 'réduire',
            dur: 0.7,
            failAt: 0.85,
          });
          w.after(800, () => {
            w.flash('to', 'refusé : on ne retire pas de partitions', COL.pink, { ms: 1800 });
          });
          return;
        }
        parts = n;
        draw();
        w.fly('to', 'boot', {
          kind: 'req',
          color: OP,
          text: 'CreatePartitions',
          dur: 0.7,
          onArrive: () => {
            fanOut(OP);
            for (let p = k.parts.length / 3; p < n; p++)
              for (let r = 0; r < 3; r++)
                k.parts.push({ id: `p${p}-r${r}`, p, broker: (p + r) % 3 });
            k.draw();
          },
        });
      };
      w.controls([
        {
          label: 'À la main',
          on: () => mode === 'main',
          fn: () => {
            touched = true;
            show('main');
          },
        },
        {
          label: 'Avec KafkaTopic / KafkaUser',
          on: () => mode === 'yaml',
          fn: () => {
            touched = true;
            show('yaml');
          },
        },
        { label: 'partitions: 9', fn: () => resize(9) },
        { label: 'partitions: 3', danger: true, fn: () => resize(3) },
      ]);
    },

    rolling(w) {
      const k = kafka(w, 3, 6);
      let ko = 0;
      k.b.put(
        comp('prod', -12, -9, K.client, 'producteur', { label: 'acks=all' }),
        comp('op', -12, -16, OP, 'Cluster Operator', { fs: 8.5 }),
        card('isr', -21, -2, 'min.insync.replicas', [['2 sur 3 réplicas']], { w: 170 }),
      );
      k.b.wire(wire('prod', 'br-0'), wire('prod', 'br-1'), wire('prod', 'br-2'));
      k.draw();
      k.b.draw(true);
      let n = 0;
      w.every(
        700,
        () => {
          const p = n++ % 6;
          const leader = [0, 1, 2].map((r) => (p + r) % 3).find((br) => !k.down.has(br));
          const isr = [0, 1, 2].filter((r) => !k.down.has((p + r) % 3)).length;
          const ok = leader !== undefined && isr >= 2;
          w.fly('prod', 'br-' + String(leader ?? p % 3), {
            kind: 'req',
            color: ok ? tint(p) : COL.red,
            dur: 0.5,
            ...(ok ? {} : { failAt: 0.85 }),
            onFail: () => {
              ko++;
              w.flash('prod', 'NotEnoughReplicas', COL.pink, { ms: 700 });
            },
          });
        },
        400,
      );
      type RollEvent = {
        type:
          | 'ROLL'
          | 'STOP_TWO_BROKERS'
          | 'ISR_CHECKED'
          | 'BROKER_RESTARTED'
          | 'BROKER_CAUGHT_UP'
          | 'BROKERS_RECOVERED';
      };
      const roll = setup<{ index: number }, RollEvent>({});
      const order = [1, 2, 0]; // le contrôleur actif en dernier
      const broker = (index: number): number => order[index] ?? 0;
      const machine = roll.createMachine({
        context: { index: 0 },
        initial: 'idle',
        states: {
          idle: {
            on: {
              ROLL: { target: 'checkingIsr', actions: roll.assign({ index: 0 }) },
              STOP_TWO_BROKERS: 'simultaneousOutage',
            },
          },
          checkingIsr: {
            entry: ({ context, self }) => {
              const br = broker(context.index);
              k.note[br] = 'vérifie les ISR';
              k.draw();
              w.fly('op', 'br-' + br, { kind: 'req', color: OP, dur: 0.6 });
              w.after(1100, () => self.send({ type: 'ISR_CHECKED' }));
            },
            on: { ISR_CHECKED: 'restarting' },
          },
          restarting: {
            entry: ({ context, self }) => {
              const br = broker(context.index);
              k.note[br] = 'redémarre';
              k.down.add(br);
              k.draw();
              w.after(2000, () => self.send({ type: 'BROKER_RESTARTED' }));
            },
            on: { BROKER_RESTARTED: 'catchingUp' },
          },
          catchingUp: {
            entry: ({ context, self }) => {
              const br = broker(context.index);
              k.down.delete(br);
              k.note[br] = 'rattrape';
              k.draw();
              w.after(1200, () => self.send({ type: 'BROKER_CAUGHT_UP' }));
            },
            exit: ({ context }) => {
              k.note[broker(context.index)] = null;
              k.draw();
            },
            on: {
              BROKER_CAUGHT_UP: [
                {
                  guard: ({ context }) => context.index < order.length - 1,
                  target: 'checkingIsr',
                  actions: roll.assign({ index: ({ context }) => context.index + 1 }),
                },
                {
                  target: 'idle',
                  actions: () => w.flash('op', 'rolling terminé', COL.green, { ms: 1400 }),
                },
              ],
            },
          },
          simultaneousOutage: {
            entry: ({ self }) => {
              const lost = [0, 1];
              for (const br of lost) {
                k.down.add(br);
                k.note[br] = 'pod supprimé';
                w.burst('br-' + br, 'fail');
              }
              k.draw();
              // le StrimziPodSet recrée les pods manquants, mais les deux redémarrent en même temps
              w.after(1200, () => {
                w.flash('op', 'pods manquants : l’opérateur les recrée', COL.yellow, { ms: 1800 });
                for (const br of lost) {
                  w.fly('op', 'br-' + br, {
                    kind: 'req',
                    color: OP,
                    text: 'recrée le pod',
                    dur: 0.7,
                  });
                  k.note[br] = 'recréé · démarre';
                }
                k.draw();
              });
              w.after(4200, () => {
                for (const br of lost) {
                  k.down.delete(br);
                  k.note[br] = 'rattrape';
                }
                k.draw();
              });
              w.after(5400, () => self.send({ type: 'BROKERS_RECOVERED' }));
            },
            on: {
              BROKERS_RECOVERED: {
                target: 'idle',
                actions: () => {
                  k.down.clear();
                  k.note[0] = null;
                  k.note[1] = null;
                  k.draw();
                  w.flash('op', 'brokers recréés et à jour : écritures reprises', COL.green, {
                    ms: 1800,
                  });
                },
              },
            },
          },
        },
      });
      const actor = createActor(machine).start();
      w.onReset(() => actor.stop());
      const startRoll = (): void => actor.send({ type: 'ROLL' });
      w.after(2500, startRoll);
      w.controls([
        { label: 'Changer la configuration', fn: startRoll },
        {
          label: 'kubectl delete de 2 brokers',
          danger: true,
          fn: () => {
            if (!actor.getSnapshot().matches('idle')) {
              w.flash('op', 'opération en cours, réessayez après', '#fff', { ms: 1000 });
              return;
            }
            actor.send({ type: 'STOP_TWO_BROKERS' });
          },
        },
      ]);
      w.watch([['ko', 'Écritures refusées', () => [ko, ko ? 'bad' : 'good']]]);
    },

    'cruise-control'(w) {
      const k = kafka(w, 3, 4);
      const draw = (state: string): void => {
        k.b.put(
          comp('cc', -12, -10, OP, 'Cruise Control', { fs: 8.5 }),
          card(
            'reb',
            -22,
            -2,
            'KafkaRebalance ajout-broker-4',
            state === 'proposalReady'
              ? [
                  [
                    ['état : ', MUTED],
                    ['ProposalReady', COL.greenD, true],
                  ],
                  '4 réplicas à déplacer',
                  [['annotate rebalance=approve', MUTED]],
                ]
              : [
                  [
                    state === 'waitingForBroker'
                      ? 'en attente d’un broker 4'
                      : state === 'calculating'
                        ? 'calcul…'
                        : state === 'movingReplicas'
                          ? 'réplicas en cours de déplacement…'
                          : 'Ready',
                  ],
                ],
            { w: 230 },
          ),
        );
        k.draw();
      };
      const actor = createActor(
        rebalanceMachine.provide({
          actions: {
            calculateProposal: ({ context, self }) => {
              const { run } = context;
              k.brokers = 4;
              k.note[3] = 'vide';
              k.draw();
              w.burst('br-3', 'ok');
              w.after(1500, () => {
                if (self.getSnapshot().context.run !== run) return;
                w.fly('cc', 'br-0', { kind: 'req', color: OP, text: 'métriques', dur: 0.6 });
                w.after(900, () => self.send({ type: 'PROPOSAL_READY', run }));
              });
            },
            moveReplicas: ({ context, self }) => {
              const { run } = context;
              k.note[3] = null;
              const moves = [0, 1, 2]
                .map((br) =>
                  k.parts.find(
                    (p) => p.broker === br && !k.parts.some((q) => q.p === p.p && q.broker === 3),
                  ),
                )
                .filter((p) => p !== undefined);
              moves.push(
                ...k.parts.filter((p) => p.broker === 0 && !moves.includes(p)).slice(0, 1),
              );
              let remaining = moves.length;
              const complete = (): void => self.send({ type: 'MOVES_FINISHED', run });
              if (remaining === 0) complete();
              moves.forEach((p, i) => {
                w.after(i * 700, () => {
                  if (self.getSnapshot().context.run !== run) return;
                  const finishMove = (): void => {
                    remaining--;
                    if (remaining === 0) complete();
                  };
                  w.fly(p.id, 'br-3', {
                    kind: 'msg',
                    color: tint(p.p),
                    dur: 0.9,
                    onArrive: () => {
                      if (self.getSnapshot().context.run !== run) return;
                      p.broker = 3;
                      k.draw();
                      finishMove();
                    },
                    onDrop: finishMove,
                  });
                });
              });
            },
            resetBrokers: () => {
              const fresh = kafka(w, 3, 4);
              k.parts = fresh.parts;
              k.brokers = 3;
              k.note = [];
            },
          },
        }),
      );
      actor.subscribe(({ value }) => draw(value));
      actor.start();
      w.onReset(() => actor.stop());
      k.b.draw(true);
      const counts = (): number[] =>
        [0, 1, 2, 3].map((br) => k.parts.filter((p) => p.broker === br).length);
      const add = (): void => actor.send({ type: 'ADD_BROKER' });
      w.after(1500, () => {
        if (actor.getSnapshot().context.run === 0) add();
      });
      w.controls([
        { label: 'Ajouter un broker', fn: add },
        { label: 'Approuver le plan', fn: () => actor.send({ type: 'APPROVE' }) },
        { label: 'Rejouer', fn: () => actor.send({ type: 'REPLAY' }) },
      ]);
      w.watch([['r', 'Réplicas par broker', () => counts().slice(0, k.brokers).join(' · ')]]);
    },

    clients(w) {
      const k = kafka(w, 3, 3);
      /** Le leader de la partition P0, que le client doit joindre directement. */
      const LEADER = 1;
      type Mode = 'interne' | 'un-lb' | 'loadbalancer';
      let mode: Mode = 'interne';
      let touched = false;
      const addr = (m: Mode, i: number): string =>
        m === 'loadbalancer' ? `b${i}.kafka.example.com:9094` : `events-kafka-${i}.svc:9093`;
      const draw = (): void => {
        const ext = mode !== 'interne';
        k.b.put(
          pad('k8s', -9, -18, 22, 20, 'cluster Kubernetes', { color: '#f7f8fb' }),
          comp('app', -6, -15, K.client, 'app interne', { dim: ext }),
          comp('boot', -5, -6, K.svc, 'bootstrap', {
            fs: 9,
            label: ext ? 'LoadBalancer bootstrap' : 'Service bootstrap',
          }),
          comp('ext', -17, -14, K.client, 'client externe', { fs: 9, dim: !ext }),
          card(
            'meta',
            -12,
            6,
            mode === 'interne'
              ? 'listener internal · réponse metadata'
              : mode === 'un-lb'
                ? 'un seul LB · réponse metadata'
                : 'listener loadbalancer · réponse metadata',
            [
              ...[0, 1, 2].map((i): RichLine => [
                [`broker ${i} → `, MUTED],
                [addr(mode, i), mode === 'un-lb' ? COL.red : '#1d1b18', i === LEADER],
              ]),
              [
                ['leader de P0 : ', MUTED],
                [`broker ${LEADER}`, '#1d1b18', true],
              ],
              mode === 'un-lb'
                ? [['adresses internes : injoignables depuis l’extérieur', COL.red]]
                : mode === 'loadbalancer'
                  ? [['une adresse publique par broker', COL.greenD]]
                  : [['adresses joignables dans le cluster', COL.greenD]],
            ],
            { w: 330 },
          ),
        );
        if (mode === 'loadbalancer') {
          k.b.put(
            ...[0, 1, 2].map((i) =>
              comp('lb-' + i, -3, -14.2 + i * 5.5, K.svc, 'LB ' + i, {
                fs: 9,
                w: 1.8,
                d: 1.2,
                h: 0.6,
              }),
            ),
          );
          k.b.wire(...[0, 1, 2].map((i) => wire('lb-' + i, 'br-' + i)));
        } else k.b.del('lb-0', 'lb-1', 'lb-2').unwire('lb-0>br-0', 'lb-1>br-1', 'lb-2>br-2');
        k.b.wire(
          wire('boot', 'br-0'),
          wire('boot', 'br-1'),
          wire('boot', 'br-2'),
          wire(ext ? 'ext' : 'app', 'boot'),
        );
        k.b.unwire(ext ? 'app>boot' : 'ext>boot');
        k.draw();
      };
      /** 1. metadata via le bootstrap ; 2. connexion directe au leader. */
      const play = (): void => {
        const m = mode;
        const client = m === 'interne' ? 'app' : 'ext';
        w.fly(client, 'boot', {
          kind: 'req',
          color: K.req,
          text: 'metadata ?',
          dur: 0.7,
          pop: false,
          onArrive: () => {
            if (m !== mode) return; // on a changé de cas entre-temps
            w.pulse('boot');
            w.fly('boot', client, {
              kind: 'ack',
              color: COL.purple,
              text: 'leader P0 : ' + addr(m, LEADER),
              dur: 0.8,
              pop: false,
              onArrive: () => {
                if (m !== mode) return;
                if (m === 'un-lb') {
                  w.fly(client, 'br-' + LEADER, {
                    kind: 'req',
                    color: COL.red,
                    text: 'connexion à ' + addr(m, LEADER),
                    dur: 1,
                    failAt: 0.45,
                    onFail: () =>
                      w.flash('ext', 'adresse interne : injoignable', COL.pink, { ms: 1800 }),
                  });
                  return;
                }
                const first = m === 'loadbalancer' ? 'lb-' + LEADER : 'br-' + LEADER;
                w.fly(client, first, {
                  kind: 'req',
                  color: K.req,
                  text: 'produce → broker ' + LEADER,
                  dur: 0.8,
                  pop: false,
                  onArrive: () => {
                    if (m !== mode) return;
                    const done = (): void => {
                      w.flash('br-' + LEADER, 'écrit sur le leader', COL.green, { ms: 1400 });
                    };
                    if (m === 'loadbalancer')
                      w.fly('lb-' + LEADER, 'br-' + LEADER, {
                        kind: 'req',
                        color: K.req,
                        dur: 0.4,
                        pop: false,
                        onArrive: done,
                      });
                    else done();
                  },
                });
              },
            });
          },
        });
      };
      const show = (m: Mode): void => {
        mode = m;
        draw();
        play();
      };
      draw();
      k.b.draw(true);
      w.after(600, play);
      const ORDER: readonly Mode[] = ['interne', 'un-lb', 'loadbalancer'];
      w.every(
        6000,
        () => {
          if (touched) play();
          else show(ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length] ?? 'interne');
        },
        6000,
      );
      const pick = (m: Mode) => (): void => {
        touched = true;
        show(m);
      };
      w.controls([
        { label: 'App interne', on: () => mode === 'interne', fn: pick('interne') },
        {
          label: 'Client externe, un seul LB',
          danger: true,
          on: () => mode === 'un-lb',
          fn: pick('un-lb'),
        },
        {
          label: 'Listener loadbalancer',
          on: () => mode === 'loadbalancer',
          fn: pick('loadbalancer'),
        },
      ]);
    },
  },
});
