/* Formation Kafka : ce que l'accueil et la barre latérale affichent. */
import { defineFormation } from '~/utils/course';

export default defineFormation({
  slug: 'kafka',
  titre: 'Kafka en mouvement',
  sousTitre: 'Formation développeur · Zenika',
  logo: 'K',
  accroche:
    'Commit log, partitions, réplication, garanties de livraison, groupes de consumers et diagnostic du lag.',
  apercu: '/kafka/apercu-kafka.png',
  credits: {
    texte: 'Visuels et animations inspirés du cours interactif',
    lien: 'https://designed-to-scale.vercel.app/',
    libelle: 'System Design (Designed to Scale)',
  },
});
