import { COL } from '@zenika-visual-training/engine/iso';
import { defineScene } from '@zenika-visual-training/engine/types';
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

export default defineScene({
  legend: STREAM_LEGEND,
  steps: {
    headers(w) {
      diagram(
        w,
        [
          topic('in', 'commandes', -1.5, 0, 'source'),
          op('processor', 'processValues', 0, 0, 'process', 'lit les métadonnées'),
          topic('out', 'commandes enrichies', 1.5, 0, 'sink'),
          panel('record', 'Dernier record', -155, 106, ['Clé : commande-42', 'Origine : à lire']),
        ],
        [
          ['in', 'processor'],
          ['processor', 'out'],
        ],
      );
      const play = journeyPlayer(w);
      const send = (header: string | null): void => {
        const origin = header ?? 'inconnue';
        play(
          [
            ['in', 'processor', header ? 'origine=' + header : 'header absent'],
            ['processor', 'out', 'commande-42 · ' + origin, COL.green],
          ],
          () => {
            w.set('record', { lines: ['Clé : commande-42', 'Origine : ' + origin] });
          },
        );
      };
      w.controls([
        { label: 'Avec header', fn: () => send('web') },
        { label: 'Sans header', fn: () => send(null) },
      ]);
    },

    ponctuer(w) {
      diagram(
        w,
        [
          op('clock', 'horloge système', -1.4, -0.85, 'clock', 'avance seule'),
          topic('input', 'ventes', -1.4, 0.85, 'source', 'font avancer le flux'),
          op('system', 'WALL_CLOCK_TIME', 0, -0.85, 'clock', 'toutes les minutes'),
          op('stream', 'STREAM_TIME', 0, 0.85, 'clock', 'au rythme des ventes'),
          topic('report', 'rapports', 1.4, 0, 'sink'),
          panel(
            'times',
            'Horloges de la simulation',
            -155,
            156,
            ['Système : 00 min', 'Flux : 00 min'],
            300,
          ),
        ],
        [
          ['clock', 'system'],
          ['input', 'stream'],
          ['system', 'report'],
          ['stream', 'report'],
        ],
      );
      const play = journeyPlayer(w);
      let wall = 0;
      let stream = 0;
      const draw = (): void => {
        w.set('times', { lines: [`Système : ${wall} min`, `Flux : ${stream} min`] });
      };
      w.controls([
        {
          label: 'Avancer le système de 5 min',
          fn: () =>
            play(
              [
                ['clock', 'system', '+5 min'],
                ['system', 'report', 'ponctuation système', COL.green],
              ],
              () => {
                wall += 5;
                draw();
              },
            ),
        },
        {
          label: 'Avancer le timestamp de 5 min',
          fn: () =>
            play(
              [
                ['input', 'stream', 'timestamp +5 min'],
                ['stream', 'report', 'ponctuation flux', COL.green],
              ],
              () => {
                stream += 5;
                draw();
              },
            ),
        },
      ]);
      w.watch([
        ['wall', 'Ponctuations système', () => wall / 5],
        ['stream', 'Ponctuations flux', () => stream / 5],
      ]);
    },

    dlq(w) {
      diagram(
        w,
        [
          topic('xml', 'ventes-xml', -1.5, 0, 'source'),
          op('convert', 'convertir', -0.5, 0, 'convert', 'XML → Avro'),
          op('split', 'split', 0.5, 0, 'branch', 'tri : ok ou erreur'),
          topic('ok', 'ventes-avro', 1.5, -0.8, 'sink'),
          topic('dlq', 'ventes-dlq', 1.5, 0.9, 'error', 'messages en erreur'),
          panel('last', 'Conversion', -200, 105, ['En attente d’un record']),
        ],
        [
          ['xml', 'convert'],
          ['convert', 'split'],
          ['split', 'ok'],
          ['split', 'dlq'],
        ],
      );
      const play = journeyPlayer(w);
      let success = 0;
      let rejected = 0;
      const send = (valid: boolean): void =>
        play(
          [
            ['xml', 'convert', 'XML'],
            ['convert', 'split', valid ? 'Vente Avro' : 'Erreur XML'],
            [
              'split',
              valid ? 'ok' : 'dlq',
              valid ? 'Vente Avro' : 'XML invalide',
              valid ? COL.green : COL.pink,
            ],
          ],
          () => {
            if (valid) success++;
            else rejected++;
            w.set('last', {
              lines: valid
                ? ['Conversion réussie', 'Sortie : ventes-avro']
                : ['XML invalide', 'Sortie : ventes-dlq'],
            });
          },
        );
      w.controls([
        { label: 'XML valide', fn: () => send(true) },
        { label: 'XML invalide', danger: true, fn: () => send(false) },
      ]);
      w.watch([
        ['success', 'Conversions réussies', () => success],
        ['rejected', 'Rejets DLQ', () => rejected],
      ]);
    },

    routage(w) {
      diagram(
        w,
        [
          topic('in', 'ventes', -1.5, 0, 'source'),
          op('join', 'join', -0.5, 0, 'join', 'ajoute le pays'),
          table('lookup', 'GlobalKTable', -0.5, -1.55, 'référentiel pays'),
          op('select', 'TopicNameExtractor', 0.55, 0, 'route', 'choisit le topic'),
          topic('fr', 'ventes-fr', 1.65, -1.2, 'sink'),
          topic('be', 'ventes-be', 1.65, 0, 'sink'),
          topic('priority', 'ventes-fr-prioritaires', 1.65, 1.25, 'sink'),
          panel(
            'config',
            'Configuration courante',
            -280,
            110,
            ['FR → ventes-fr', 'BE → ventes-be'],
            310,
          ),
        ],
        [
          ['in', 'join'],
          ['lookup', 'join'],
          ['join', 'select'],
          ['select', 'fr'],
          ['select', 'be'],
          ['select', 'priority'],
        ],
      );
      const play = journeyPlayer(w);
      let priority = false;
      const routeFrance = (): void => {
        const next = !priority;
        const topic = next ? 'ventes-fr-prioritaires' : 'ventes-fr';
        play([['lookup', 'join', 'FR → ' + topic, COL.purple]], () => {
          priority = next;
          w.set('config', { lines: ['FR → ' + topic, 'BE → ventes-be'] });
        });
      };
      const send = (country: 'FR' | 'BE'): void => {
        const output = country === 'BE' ? 'be' : priority ? 'priority' : 'fr';
        play([
          ['in', 'join', 'Vente · ' + country],
          ['join', 'select', 'Règle ' + country],
          ['select', output, 'Vente · ' + country, COL.green],
        ]);
      };
      w.controls([
        { label: 'Vente FR', fn: () => send('FR') },
        { label: 'Vente BE', fn: () => send('BE') },
        { label: 'France vers ventes-fr-prioritaires', on: () => priority, fn: routeFrance },
      ]);
    },

    dedup(w) {
      diagram(
        w,
        [
          topic('in', 'ventes', -1.5, 0, 'source'),
          op('check', 'processValues', 0, 0, 'filter', 'écarte les doublons'),
          store('store', 'empreintes', 0, -1.5, 'v-42 : absente'),
          topic('out', 'ventes sans doublon', 1.5, 0, 'sink'),
          panel('last', 'Décision', -132, 108, ['En attente d’une vente']),
        ],
        [
          ['in', 'check'],
          ['check', 'store'],
          ['check', 'out'],
        ],
      );
      const play = journeyPlayer(w);
      let previous: number | null = null;
      let published = 0;
      let dropped = 0;
      const send = (amount: number): void => {
        const duplicate = previous === amount;
        const fingerprint = amount === 40 ? 'A' : 'B';
        play(
          [
            ['in', 'check', `v-42 · ${amount} €`],
            ['check', 'store', 'Empreinte ' + fingerprint, COL.purple],
            ...(duplicate ? [] : [['check', 'out', `v-42 · ${amount} €`, COL.green] as const]),
          ],
          () => {
            if (duplicate) {
              dropped++;
              w.set('last', { lines: ['Empreinte inchangée', 'Aucune sortie'] });
              w.flash('check', 'Doublon', COL.pink);
            } else {
              published++;
              previous = amount;
              w.set('store', { note: 'v-42 : ' + fingerprint });
              w.set('last', { lines: ['Nouvelle empreinte : ' + fingerprint, 'Record publié'] });
            }
          },
        );
      };
      w.controls([
        { label: 'v-42 à 40 €', fn: () => send(40) },
        { label: 'v-42 à 55 €', fn: () => send(55) },
      ]);
      w.watch([
        ['published', 'Ventes publiées', () => published],
        ['dropped', 'Doublons filtrés', () => dropped],
      ]);
    },
  },
});
