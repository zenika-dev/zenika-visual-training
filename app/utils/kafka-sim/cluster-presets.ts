/*
 * Configuration par défaut et presets du simulateur « Cluster » (brokers, réplication, KRaft).
 */
import type { ClusterConfig, ClusterPreset } from './types';

export function createDefaultClusterConfig(): ClusterConfig {
  return {
    brokerCount: 3,
    partitions: 3,
    replicationFactor: 3,
    minInsyncReplicas: 2,
    acks: 'all',
    replicaLagTimeMaxMs: 4000,
    uncleanLeaderElectionEnable: false,
    writeRatePerSec: 1.5,
  };
}

export const CLUSTER_PRESETS: readonly ClusterPreset[] = [
  {
    id: 'nominal',
    label: 'Nominal',
    description: 'Configuration recommandée en production : tolère 1 panne de broker sans perte.',
    config: createDefaultClusterConfig(),
  },
  {
    id: 'not-enough-replicas',
    label: 'NotEnoughReplicas',
    description: 'RF=3, min.insync.replicas=2 : si 2 brokers tombent, les écritures sont rejetées.',
    config: {
      ...createDefaultClusterConfig(),
      brokerCount: 3,
      replicationFactor: 3,
      minInsyncReplicas: 2,
      acks: 'all',
    },
    initialFaults: [
      { brokerId: 2, status: 'crashed' },
      { brokerId: 3, status: 'crashed' },
    ],
  },
  {
    id: 'acks-1-loss',
    label: 'acks=1 : perte au crash',
    description:
      'Le leader acquitte avant la réplication et un follower traîne : crashez le leader de P0 (broker 1) pour perdre des messages acquittés.',
    config: {
      ...createDefaultClusterConfig(),
      acks: '1',
      minInsyncReplicas: 1,
      writeRatePerSec: 3,
    },
    initialFaults: [{ brokerId: 2, status: 'slow' }],
  },
  {
    id: 'unclean-election',
    label: 'Élection impure',
    description:
      'Un follower lent sort de l’ISR ; crashez les autres réplicas : avec unclean.leader.election.enable=true, le réplica en retard devient leader.',
    config: {
      ...createDefaultClusterConfig(),
      uncleanLeaderElectionEnable: true,
      acks: '1',
      minInsyncReplicas: 1,
      replicaLagTimeMaxMs: 2500,
    },
    initialFaults: [{ brokerId: 3, status: 'slow' }],
  },
  {
    id: 'kraft-controller',
    label: 'Bascule du contrôleur',
    description:
      'Cluster de 5 brokers : coupez le contrôleur actif pour observer l’élection dans le quorum KRaft.',
    config: {
      ...createDefaultClusterConfig(),
      brokerCount: 5,
      partitions: 4,
      replicationFactor: 3,
      minInsyncReplicas: 2,
    },
  },
];
