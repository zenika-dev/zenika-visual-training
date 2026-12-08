import { defineOgImage } from '#og-image/app';
import type { Formation } from '../utils/course';

/** Les mêmes options donnent le même fichier pré-rendu sur la formation et ses étapes. */
export function useFormationOgImage(formation?: Formation): void {
  if (formation?.slug === 'kafka') {
    defineOgImage(
      'Formation.takumi',
      {
        title: formation.titre,
        description: 'Suivre les événements du producteur au consumer.',
        diagram: 'kafka',
      },
      {
        alt: 'Kafka : le producteur écrit dans une partition du broker et le consumer lit les messages par offset.',
      },
    );
  } else if (formation?.slug === 'kubernetes') {
    defineOgImage(
      'Formation.takumi',
      {
        title: formation.titre,
        description: 'Voir comment un cluster place et remplace ses pods.',
        diagram: 'kubernetes',
      },
      {
        alt: 'Kubernetes : le déploiement demande trois réplicas, puis un pod est recréé sur un nœud disponible après une panne.',
      },
    );
  } else {
    defineOgImage(
      'Formation.takumi',
      {
        title: 'Formations interactives',
        description: 'Comprendre Kafka et Kubernetes, une animation à la fois.',
        diagram: 'index',
      },
      { alt: 'Schémas des formations interactives Kafka et Kubernetes de Zenika.' },
    );
  }
}
