import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
import { createActor, setup } from 'xstate';
import {
  diagram,
  journeyPlayer,
  panel,
  STREAM_LEGEND,
  topic,
  op,
  store,
  table,
} from './lib/streams';

type Ville = 'Lille' | 'Lyon';
interface Vente {
  ville: Ville;
  montant: number;
}

export default defineScene({
  legend: STREAM_LEGEND,
  steps: {
    agreger(w) {
      diagram(
        w,
        [
          topic('in', 'ventes', -1.5, 0, 'source', 'clé : id de vente'),
          op('group', 'groupBy(ville)', -0.5, 0, 'key', 'change la clé'),
          topic('repartition', 'topic de repartition', 0.5, 0, 'internal', 'clé : ville'),
          store('store', 'CA par ville', 1.5, 0, 'additionne'),
          topic('out', 'ca', 1.5, 1.6, 'sink', 'total à jour'),
          panel('totals', 'Total courant', -245, 100, ['Lille · 0 €', 'Lyon · 0 €']),
        ],
        [
          ['in', 'group'],
          ['group', 'repartition'],
          ['repartition', 'store'],
          ['store', 'out'],
        ],
      );
      const play = journeyPlayer(w);
      const totals: Record<Ville, number> = { Lille: 0, Lyon: 0 };
      let id = 0;
      const add = (ville: Ville, montant: number): void => {
        const nextTotal = totals[ville] + montant;
        const sale = `v-${id + 1} · ${montant} €`;
        const key = `${ville} · ${montant} €`;
        play(
          [
            ['in', 'group', sale],
            ['group', 'repartition', key],
            ['repartition', 'store', key],
            ['store', 'out', `${ville} · ${nextTotal} €`, COL.green],
          ],
          () => {
            totals[ville] = nextTotal;
            id++;
            w.set('totals', { lines: [`Lille · ${totals.Lille} €`, `Lyon · ${totals.Lyon} €`] });
          },
        );
      };
      w.controls([
        { label: 'Lille +40 €', fn: () => add('Lille', 40) },
        { label: 'Lyon +25 €', fn: () => add('Lyon', 25) },
      ]);
      w.watch([
        ['sales', 'Ventes traitées', () => id],
        ['lille', 'CA Lille', () => totals.Lille + ' €'],
        ['lyon', 'CA Lyon', () => totals.Lyon + ' €'],
      ]);
    },

    corriger(w) {
      diagram(
        w,
        [
          table('in', 'KTable ventes', -1.5, 0, 'dernière version'),
          op('group', 'groupBy(ville)', -0.45, 0, 'key', 'change la clé'),
          store('store', 'agrégat', 0.55, 0, 'retire puis ajoute'),
          topic('out', 'CA par ville', 1.5, 0, 'sink'),
          panel(
            'delta',
            'Contributions',
            -270,
            102,
            ['v-42 · Lille · 40 €', 'Lille 40 € · Lyon 0 €'],
            290,
          ),
        ],
        [
          ['in', 'group'],
          ['group', 'store'],
          ['store', 'out'],
        ],
      );
      const play = journeyPlayer(w);
      let current: Vente | null = { ville: 'Lille', montant: 40 };
      const update = (sale: Vente | null): void => {
        const removed = current ? `−${current.montant} € à ${current.ville}` : 'pas de retrait';
        const added = sale ? `+${sale.montant} € à ${sale.ville}` : 'pas d’ajout';
        play(
          [
            ['in', 'group', sale ? `v-42 · ${sale.ville} · ${sale.montant} €` : 'v-42 · null'],
            ['group', 'store', removed, COL.pink],
            ['store', 'out', added, COL.green],
          ],
          () => {
            current = sale;
            const lille = sale?.ville === 'Lille' ? sale.montant : 0;
            const lyon = sale?.ville === 'Lyon' ? sale.montant : 0;
            w.set('delta', {
              lines: [`${removed} · ${added}`, `Lille ${lille} € · Lyon ${lyon} €`],
            });
          },
        );
      };
      w.controls([
        { label: 'Corriger à 55 €', fn: () => update({ ville: 'Lille', montant: 55 }) },
        {
          label: 'Déplacer à Lyon',
          fn: () => update({ ville: 'Lyon', montant: current?.montant ?? 55 }),
        },
        { label: 'Supprimer la vente', fn: () => update(null) },
      ]);
    },

    vues(w) {
      diagram(
        w,
        [
          topic('price', 'prix', -1.5, 0, 'source'),
          table('products', 'produits', -1.5, -1.4),
          op('join', 'Flux–table', 0, 0, 'join', 'prix + fiche'),
          topic('out', 'fiches enrichies', 1.5, 0, 'sink'),
          panel('view', 'Dernière publication', -125, 110, ['Aucune fiche envoyée']),
        ],
        [
          ['price', 'join'],
          ['products', 'join'],
          ['join', 'out'],
        ],
      );
      const play = journeyPlayer(w);
      let modeTable = false;
      let product = 'Téléviseur 55″';
      let published = 0;
      const mode = (table: boolean): void => {
        modeTable = table;
        w.set('join', { label: table ? 'Table–table' : 'Flux–table' });
      };
      const publish = (name: string): void => {
        published++;
        w.set('view', { lines: [name + ' · 600 € TTC'] });
      };
      const changeProduct = (): void => {
        const next = product === 'Téléviseur 55″' ? 'Téléviseur 65″' : 'Téléviseur 55″';
        const tableJoin = modeTable;
        play(
          [
            ['products', 'join', next, COL.purple],
            ...(tableJoin ? [['join', 'out', 'Vue recalculée', COL.green] as const] : []),
          ],
          () => {
            product = next;
            if (tableJoin) publish(next);
            else w.flash('join', 'Catalogue mis à jour', COL.purple);
          },
        );
      };
      w.controls([
        { label: 'Flux–table', on: () => !modeTable, fn: () => mode(false) },
        { label: 'Table–table', on: () => modeTable, fn: () => mode(true) },
        { label: 'Modifier la fiche', fn: changeProduct },
        {
          label: 'Envoyer le prix',
          fn: () =>
            play(
              [
                ['price', 'join', '500 € HT'],
                ['join', 'out', '600 € TTC', COL.green],
              ],
              () => publish(product),
            ),
        },
      ]);
      w.watch([['published', 'Fiches publiées', () => published]]);
    },

    restaurer(w) {
      diagram(
        w,
        [
          topic('in', 'ventes', -1.35, 0, 'source'),
          op('task', 'tâche active', 0, 0, 'task', 'additionne'),
          store('store', 'store local', 1.35, 0, '40 €'),
          topic('journal', 'changelog', 1.35, -1.6, 'internal', 'Dernière valeur : 40 €'),
          panel('status', 'Restauration', -160, 110, ['Store disponible']),
        ],
        [
          ['in', 'task'],
          ['task', 'store'],
          ['store', 'journal'],
        ],
      );
      const play = journeyPlayer(w);
      type StoreEvent = { type: 'SALE' | 'SAVED' | 'STORE_LOST' | 'RESTORED' };
      const recovery = setup<{ persisted: number }, StoreEvent>({});
      const machine = recovery.createMachine({
        context: { persisted: 40 },
        initial: 'ready',
        states: {
          ready: { on: { SALE: 'updating', STORE_LOST: 'restoring' } },
          updating: {
            entry: ({ context, self }) => {
              const amount = context.persisted + 25;
              play(
                [
                  ['in', 'task', 'Lille · 25 €'],
                  ['task', 'store', amount + ' €'],
                  ['store', 'journal', amount + ' €', COL.purple],
                ],
                () => self.send({ type: 'SAVED' }),
              );
            },
            on: {
              SAVED: {
                target: 'ready',
                actions: [
                  recovery.assign({ persisted: ({ context }) => context.persisted + 25 }),
                  ({ context }) => {
                    w.set('store', { note: context.persisted + ' €' });
                    w.set('journal', { note: 'Dernière valeur : ' + context.persisted + ' €' });
                  },
                ],
              },
            },
          },
          restoring: {
            entry: ({ context, self }) => {
              w.set('store', { down: true, note: 'Copie perdue' });
              w.set('status', { lines: ['Relecture du changelog', 'Traitement suspendu'] });
              w.after(1050, () =>
                play([['journal', 'store', context.persisted + ' €', COL.purple]], () =>
                  self.send({ type: 'RESTORED' }),
                ),
              );
            },
            on: {
              SALE: { actions: () => w.flash('task', 'Restauration en cours', COL.yellow) },
              RESTORED: {
                target: 'ready',
                actions: ({ context }) => {
                  w.set('store', { down: false, note: context.persisted + ' €' });
                  w.set('status', { lines: ['Store restauré', 'Le traitement reprend'] });
                },
              },
            },
          },
        },
      });
      const actor = createActor(machine).start();
      w.onReset(() => actor.stop());
      w.controls([
        { label: 'Ajouter une vente de 25 €', fn: () => actor.send({ type: 'SALE' }) },
        { label: 'Perdre le store', danger: true, fn: () => actor.send({ type: 'STORE_LOST' }) },
      ]);
      w.watch([
        [
          'local',
          'Total local',
          () => {
            const snapshot = actor.getSnapshot();
            return snapshot.matches('restoring')
              ? 'Indisponible'
              : snapshot.context.persisted + ' €';
          },
        ],
      ]);
    },
  },
});
