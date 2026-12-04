/* Formation Kubernetes : ce que l'accueil et la barre latérale affichent. */
import { defineFormation } from '~/utils/course';

export default defineFormation({
  slug: 'kubernetes',
  titre: 'Kubernetes en mouvement',
  sousTitre: 'Formation utilisateur · Zenika',
  logo: 'K8',
  accroche:
    "Architecture d'un cluster, pods, scheduler, déploiements, réseau, stockage, autoscaling, opérateurs et GitOps, puis CloudNativePG et Strimzi en pratique.",
});
