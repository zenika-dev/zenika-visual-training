import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import { diagram, journeyPlayer, panel, STREAM_LEGEND, topic, op, table } from './lib/streams';

export default defineScene({
  legend: STREAM_LEGEND,
  steps: {
    topologie(w) {
      diagram(
        w,
        [
          topic('in', 'prix-ht', -1.5, 0, 'source', 'prix hors taxes'),
          op('filter', 'filter', -0.5, 0, 'filter', 'garde Lille'),
          op('join', 'join', 0.5, 0, 'join', 'ajoute nom + TVA'),
          topic('out', 'prix-ttc', 1.5, 0, 'sink'),
          table('catalog', 'produits (KTable)', 0.5, -1.45, 'TV → Téléviseur'),
          panel('result', 'Fiche enrichie', -145, 105, ['En attente d’un prix']),
        ],
        [
          ['in', 'filter'],
          ['filter', 'join'],
          ['catalog', 'join'],
          ['join', 'out'],
        ],
      );
      const play = journeyPlayer(w);
      let published = 0;
      let filtered = 0;
      const lille = (): void =>
        play(
          [
            ['in', 'filter', 'TV · Lille · 500 €'],
            ['filter', 'join', 'TV · 500 €'],
            ['join', 'out', 'TV · 600 € TTC', COL.green],
          ],
          () => {
            published++;
            w.set('result', { lines: ['Téléviseur · Lille', '500 € HT → 600 € TTC'] });
          },
        );
      const lyon = (): void =>
        play([['in', 'filter', 'TV · Lyon · 480 €']], () => {
          filtered++;
          w.flash('filter', 'Lyon écarté', COL.pink);
        });
      w.controls([
        { label: 'Prix de Lille', fn: lille },
        { label: 'Prix de Lyon', fn: lyon },
      ]);
      w.watch([
        ['published', 'Fiches publiées', () => published],
        ['filtered', 'Prix écartés', () => filtered],
      ]);
    },

    stateless(w) {
      diagram(
        w,
        [
          topic('in', 'prix-ht', -1.5, 0, 'source', 'clé (TV, Lille)'),
          op('operator', 'opérateur', -0.5, 0, 'map', 'mapValues ou selectKey'),
          topic('repartition', 'topic de repartition', 0.5, 1.2, 'internal', 'redistribue par clé'),
          op('output', 'join (aval)', 1.5, 0, 'join', 'attend la clé TV'),
          panel('result', 'Clé à la sortie', -180, -145, ['(TV, Lille)']),
        ],
        [
          ['in', 'operator'],
          ['operator', 'output'],
          ['operator', 'repartition'],
          ['repartition', 'output'],
        ],
      );
      const play = journeyPlayer(w);
      w.controls([
        {
          label: 'mapValues',
          fn: () =>
            play(
              [
                ['in', 'operator', '(TV, Lille) · 500 €'],
                ['operator', 'output', '(TV, Lille) · 600 €'],
              ],
              () => {
                w.set('result', {
                  lines: ['(TV, Lille) · valeur transformée', 'Chemin direct dans cette branche'],
                });
              },
            ),
        },
        {
          label: 'selectKey',
          fn: () =>
            play(
              [
                ['in', 'operator', '(TV, Lille) · 500 €'],
                ['operator', 'repartition', 'TV · 500 €'],
                ['repartition', 'output', 'TV · 500 €'],
              ],
              () => {
                w.set('result', {
                  lines: ['TV · nouvelle clé', 'Repartition avant la jointure par produit'],
                });
              },
            ),
        },
      ]);
    },

    jointure(w) {
      diagram(
        w,
        [
          topic('catalog', 'produits', -1.5, -1.4, 'source', 'fiches produit'),
          table('table', 'KTable produits', 0, -1.4, 'TV : absente'),
          topic('price', 'prix-ht', -1.5, 0, 'source', 'prix hors taxes'),
          op('join', 'inner join', 0, 0, 'join', 'prix + fiche'),
          topic('out', 'prix-ttc', 1.5, 0, 'sink'),
          panel('result', 'Sortie du dernier prix', -125, 112, ['En attente']),
        ],
        [
          ['catalog', 'table'],
          ['table', 'join'],
          ['price', 'join'],
          ['join', 'out'],
        ],
      );
      const play = journeyPlayer(w);
      let product: string | null = null;
      const update = (name: string | null): void =>
        play([['catalog', 'table', name ?? 'TV → null', COL.purple]], () => {
          product = name;
          w.set('table', { note: name ?? 'TV : absente' });
        });
      w.controls([
        {
          label: 'Envoyer le prix',
          fn: () => {
            const match = product;
            if (match) {
              play(
                [
                  ['price', 'join', 'TV · 500 €'],
                  ['join', 'out', 'TV · 600 € TTC', COL.green],
                ],
                () => {
                  w.set('result', { lines: [match, '600 € TTC'] });
                },
              );
            } else {
              play([['price', 'join', 'TV · 500 €']], () => {
                w.set('result', { lines: ['Aucune fiche pour TV', 'Aucun résultat publié'] });
                w.flash('join', 'clé absente', COL.pink);
              });
            }
          },
        },
        { label: 'Mettre à jour la fiche', fn: () => update('Téléviseur 55″') },
        { label: 'Supprimer la fiche', fn: () => update(null) },
      ]);
    },

    taches(w) {
      let split = false;
      const draw = (): void => {
        diagram(
          w,
          [
            topic('source0', 'partition P0', -1.4, -0.55, 'source', 'prix + produits'),
            topic('source1', 'partition P1', -1.4, 0.75, 'source', 'prix + produits'),
            op('task0', 'tâche 0', 0, -0.55, 'task', 'instance 1'),
            op('task1', 'tâche 1', 0, 0.75, 'task', split ? 'instance 2' : 'instance 1'),
            topic('out0', 'prix-ttc · P0', 1.4, -0.55, 'sink'),
            topic('out1', 'prix-ttc · P1', 1.4, 0.75, 'sink'),
            panel(
              'ownership',
              'Affectation',
              -140,
              150,
              split
                ? ['Instance 1 → tâche 0', 'Instance 2 → tâche 1']
                : ['Instance 1 → tâches 0 et 1', 'Instance 2 à ajouter'],
              280,
            ),
          ],
          [
            ['source0', 'task0'],
            ['source1', 'task1'],
            ['task0', 'out0'],
            ['task1', 'out1'],
          ],
        );
      };
      draw();
      w.every(
        1800,
        () => {
          for (const partition of [0, 1]) {
            w.fly('source' + partition, 'task' + partition, {
              text: 'P' + partition,
              color: COL.blue,
              dur: 0.58,
              onArrive: () => {
                w.fly('task' + partition, 'out' + partition, {
                  text: 'TTC',
                  color: COL.green,
                  dur: 0.62,
                });
              },
            });
          }
        },
        550,
      );
      w.controls([
        {
          label: 'Deux instances',
          on: () => split,
          fn: () => {
            split = !split;
            draw();
          },
        },
      ]);
      w.watch([
        ['tasks', 'Tâches', () => 2],
        ['instances', 'Instances', () => (split ? 2 : 1)],
      ]);
    },
  },
});
