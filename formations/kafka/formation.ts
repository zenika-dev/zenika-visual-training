/* Formation Kafka : ce que l'accueil et la barre latérale affichent. */
import { defineFormation } from '~/utils/course';

export default defineFormation({
  slug: 'kafka',
  titre: 'Kafka',
  sousTitre: 'Formation développeur · Zenika',
  logo: 'K',
  accroche:
    'Comprendre les partitions, la réplication et les groupes de consumers, puis traiter les événements en temps réel avec Kafka Streams.',
  credits: {
    texte: 'Visuels et animations inspirés du cours interactif',
    lien: 'https://designed-to-scale.vercel.app/',
    libelle: 'System Design (Designed to Scale)',
  },
});
