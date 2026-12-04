/*
 * Pictogrammes des entités, dessinés au trait dans un carré de 24 × 24.
 * Ils se posent bien droits sur le dessus d'un bloc ou d'un cylindre, pour qu'on reconnaisse
 * d'un coup d'œil une base, une application, un contrôleur… sans lire de texte incliné.
 */
const circle = (cx: number, cy: number, r: number): string =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

export const ICONS = {
  /** Base de données. */
  database: [
    'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z',
    'M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6',
    'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  ],
  /** Application, interface web. */
  app: ['M3 5h18v14H3z', 'M3 9h18', 'M6 7h.01', 'M9 7h.01', 'M7 13h6', 'M7 16h10'],
  /** Mémoire vive, cache. */
  memory: ['M2 7h20v10h-3l-2 2-2-2H2z', 'M5 10h3v4H5z', 'M10.5 10h3v4h-3z', 'M16 10h3v4h-3z'],
  /** Conteneur, pod. */
  box: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z', 'M4 7.5l8 4.5 8-4.5', 'M12 12v9'],
  /** Attente. */
  hourglass: ['M6 3h12', 'M6 21h12', 'M7 3c0 5 5 6 5 9s-5 4-5 9', 'M17 3c0 5-5 6-5 9s5 4 5 9'],
  /** Migrations, couches de schéma. */
  layers: ['M12 3l9 5-9 5-9-5z', 'M3 12.5l9 5 9-5', 'M3 17l9 5 9-5'],
  /** Utilisateur, client. */
  user: [circle(12, 8, 4), 'M4 21c0-4 3.6-6 8-6s8 2 8 6'],
  /** Utilisateurs. */
  users: [
    circle(9, 8, 3.5),
    'M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5',
    'M16 4.5a3.5 3.5 0 0 1 0 7',
    'M18 14.8c2.4.6 4 2.4 4 5.2',
  ],
  /** Composant du control plane, serveur d'API. */
  server: ['M4 4h16v6H4z', 'M4 14h16v6H4z', 'M8 7h.01', 'M8 17h.01', 'M12 7h4', 'M12 17h4'],
  /** Contrôleur, boucle de réconciliation. */
  sync: [
    'M20 11a8 8 0 0 0-14.6-4.4L4 8',
    'M4 3v5h5',
    'M4 13a8 8 0 0 0 14.6 4.4L20 16',
    'M20 21v-5h-5',
  ],
  /** Réglage, opérateur. */
  gear: [
    circle(12, 12, 3),
    'M12 2v3',
    'M12 19v3',
    'M2 12h3',
    'M19 12h3',
    'M4.9 4.9l2.1 2.1',
    'M17 17l2.1 2.1',
    'M4.9 19.1L7 17',
    'M17 7l2.1-2.1',
  ],
  /** Réseau, Service. */
  globe: [
    circle(12, 12, 9),
    'M3 12h18',
    'M12 3c3.5 3.5 3.5 14.5 0 18',
    'M12 3c-3.5 3.5-3.5 14.5 0 18',
  ],
  /** Aiguillage : Ingress, passerelle, load balancer. */
  route: [
    circle(5, 12, 2.5),
    'M7.5 12H12',
    'M12 12l7-6',
    'M12 12l7 6',
    'M12 12h8',
    'M17 4h3v3',
    'M17 20h3v-3',
  ],
  /** Fichier de configuration. */
  file: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M9 12h6', 'M9 16h6'],
  /** Secret. */
  key: [circle(7.5, 15.5, 4), 'M10.5 12.5L20 3', 'M16 7l3 3', 'M14 9l2 2'],
  /** Sécurité, politique. */
  shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', 'M9 12l2 2 4-4'],
  /** Verrou, accès. */
  lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4', 'M12 15v2'],
  /** Terminal, kubectl. */
  terminal: ['M3 4h18v16H3z', 'M7 9l3 3-3 3', 'M12 15h5'],
  /** Git, dépôt. */
  git: [
    circle(6, 18, 2.5),
    circle(6, 6, 2.5),
    circle(18, 8, 2.5),
    'M6 8.5v7',
    'M18 10.5c0 4-6 3-11 6',
  ],
  /** Nuage, fournisseur. */
  cloud: ['M7 19h10a4.5 4.5 0 0 0 .5-9A6 6 0 0 0 6 11a4 4 0 0 0 1 8z'],
  /** Métriques. */
  chart: ['M3 21h18', 'M6 21v-7', 'M11 21V5', 'M16 21v-10', 'M21 21v-4'],
  /** Mise à l'échelle. */
  scale: ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'],
  /** Événement, déclencheur. */
  bolt: ['M13 2L4 14h7l-1 8 9-12h-7z'],
  /** Horloge, tâche planifiée. */
  clock: [circle(12, 12, 9), 'M12 7v5l3 2'],
  /** Stockage, disque. */
  disk: ['M3 7l3-4h12l3 4v12H3z', 'M3 7h18', 'M7 14h.01', 'M11 14h6'],
  /** Chart Helm, gouvernail. */
  helm: [
    circle(12, 12, 6),
    circle(12, 12, 2),
    'M12 2v4',
    'M12 18v4',
    'M2 12h4',
    'M18 12h4',
    'M5 5l2.8 2.8',
    'M16.2 16.2L19 19',
    'M5 19l2.8-2.8',
    'M16.2 7.8L19 5',
  ],
  /** File de messages, topic. */
  queue: ['M3 6h18', 'M3 12h18', 'M3 18h18', 'M7 4v4', 'M12 10v4', 'M17 16v4'],
  /** Observation, surveillance. */
  eye: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', circle(12, 12, 3)],
  /** Seau de stockage objet. */
  bucket: ['M4 6h16l-2 15H6z', 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3', 'M5 11h14'],
  /** Ordonnanceur : répartition. */
  grid: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h6v6h-6z'],
  /** Calcul, nœud de travail. */
  cpu: [
    'M6 6h12v12H6z',
    'M9 9h6v6H9z',
    'M9 2v4',
    'M15 2v4',
    'M9 18v4',
    'M15 18v4',
    'M2 9h4',
    'M2 15h4',
    'M18 9h4',
    'M18 15h4',
  ],
  /** Danger, attaque. */
  alert: ['M12 3l10 18H2z', 'M12 10v5', 'M12 18h.01'],
  /** Envoi : producer. */
  send: ['M22 2L11 13', 'M22 2l-7 20-4-9-9-4z'],
  /** Réception : consumer. */
  inbox: ['M3 13h5l2 3h4l2-3h5', 'M6 5h12l3 8v6H3v-6z'],
  /** Code, (dé)sérialisation. */
  code: ['M8 7l-5 5 5 5', 'M16 7l5 5-5 5', 'M14 4l-4 16'],
  /** Copie, réplication. */
  copy: ['M8 8h12v12H8z', 'M4 16V4h12'],
  /** Compression, compaction. */
  compress: ['M4 14h6v6', 'M20 10h-6V4', 'M14 10l7-7', 'M3 21l7-7'],
  /** Filtre : entonnoir. */
  filter: ['M3 4h18l-7 8.5V19l-4 2v-8.5z'],
  /** Jointure : deux flux qui se rejoignent. */
  merge: ['M5 3v4c0 4 7 5 7 9v5', 'M19 3v4c0 4-7 5-7 9', 'M9 18l3 3 3-3'],
  /** Agrégat : somme. */
  sum: ['M18 4H6l6 8-6 8h12'],
  /** Aiguillage vers plusieurs sorties. */
  split: ['M12 21v-6c0-4-7-5-7-9V3', 'M12 15c0-4 7-5 7-9V3', 'M2 6l3-3 3 3', 'M16 6l3-3 3 3'],
  /** Transformation d'une valeur. */
  swap: ['M4 8h15', 'M15 4l4 4-4 4', 'M20 16H5', 'M9 12l-4 4 4 4'],
  /** Validation, assertion. */
  check: [circle(12, 12, 9), 'M8 12l3 3 5-6'],
} as const satisfies Record<string, readonly string[]>;

export type IconName = keyof typeof ICONS;
