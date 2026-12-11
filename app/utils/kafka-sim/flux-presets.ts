/*
 * Configuration par défaut et presets du simulateur « Flux » (producers, topic, consumer groups).
 */
import type { FluxConfig, FluxGroupConfig, FluxPreset } from './types';

export function createDefaultGroup(index: number): FluxGroupConfig {
  return {
    id: index === 0 ? 'facturation' : index === 1 ? 'analytics' : `groupe-${index + 1}`,
    consumerCount: index === 0 ? 3 : 2,
    protocol: 'classic',
    assignmentStrategy: 'cooperative-sticky',
    autoOffsetReset: 'earliest',
    enableAutoCommit: true,
    autoCommitIntervalMs: 2500,
    sessionTimeoutMs: 4500,
    heartbeatIntervalMs: 1000,
    maxPollIntervalMs: 6000,
    staticMembership: false,
    processingRate: 2.5,
  };
}

export function createDefaultFluxConfig(): FluxConfig {
  return {
    producer: {
      count: 1,
      ratePerSec: 2,
      keyMode: 'varied',
      partitioner: 'key-hash',
      acks: 'all',
      lingerMs: 150,
      batchSize: 4,
      compressionType: 'lz4',
      enableIdempotence: true,
      maxInFlight: 5,
      networkLatencyMs: 0,
      burstActive: false,
    },
    topic: {
      partitions: 4,
      cleanupPolicy: 'delete',
      retentionMs: 45000,
      segmentBytes: 5,
    },
    groups: [createDefaultGroup(0)],
  };
}

export const FLUX_PRESETS: readonly FluxPreset[] = [
  {
    id: 'nominal',
    label: 'Nominal',
    description: 'Flux équilibré avec clés variées, 4 partitions et 3 consumers.',
    config: createDefaultFluxConfig(),
  },
  {
    id: 'lag',
    label: 'Lag qui grandit',
    description: 'Débit producer élevé face à des consumers lents : le lag grandit en continu.',
    config: {
      ...createDefaultFluxConfig(),
      producer: {
        ...createDefaultFluxConfig().producer,
        count: 2,
        ratePerSec: 4,
        burstActive: true,
      },
      groups: [
        {
          ...createDefaultGroup(0),
          id: 'traitement-lent',
          consumerCount: 2,
          processingRate: 1,
        },
      ],
    },
  },
  {
    id: 'hotkey',
    label: 'Clé chaude',
    description:
      'Une même clé concentre 80 % du trafic sur une seule partition et un seul consumer.',
    config: {
      ...createDefaultFluxConfig(),
      producer: {
        ...createDefaultFluxConfig().producer,
        ratePerSec: 4,
        keyMode: 'hotkey',
        partitioner: 'key-hash',
      },
      topic: { ...createDefaultFluxConfig().topic, partitions: 4 },
      groups: [{ ...createDefaultGroup(0), consumerCount: 4, processingRate: 2 }],
    },
  },
  {
    id: 'rebalance',
    label: 'Stop-the-world vs KIP-848',
    description:
      'Deux groupes côte à côte : classic + Range (tout s’arrête) et consumer KIP-848 (incrémental). Ajoutez ou crashez un consumer dans chacun.',
    config: {
      ...createDefaultFluxConfig(),
      groups: [
        {
          ...createDefaultGroup(0),
          id: 'classic-stw',
          consumerCount: 3,
          protocol: 'classic',
          assignmentStrategy: 'range',
          sessionTimeoutMs: 3000,
        },
        {
          ...createDefaultGroup(1),
          id: 'kip-848',
          consumerCount: 3,
          protocol: 'consumer',
          assignmentStrategy: 'cooperative-sticky',
          sessionTimeoutMs: 3000,
        },
      ],
    },
  },
  {
    id: 'compaction',
    label: 'Compaction',
    description: 'Seule la dernière valeur par clé est conservée dans chaque partition.',
    config: {
      ...createDefaultFluxConfig(),
      producer: {
        ...createDefaultFluxConfig().producer,
        ratePerSec: 3,
        keyMode: 'varied',
        partitioner: 'key-hash',
      },
      topic: {
        partitions: 3,
        cleanupPolicy: 'compact',
        retentionMs: 45000,
        segmentBytes: 4,
      },
      groups: [{ ...createDefaultGroup(0), consumerCount: 2 }],
    },
  },
  {
    id: 'static-membership',
    label: 'Membres statiques',
    description: 'Un consumer qui crash et redémarre avant session.timeout.ms évite le rebalance.',
    config: {
      ...createDefaultFluxConfig(),
      groups: [
        {
          ...createDefaultGroup(0),
          id: 'static-group',
          consumerCount: 3,
          staticMembership: true,
          sessionTimeoutMs: 6000,
        },
      ],
    },
  },
];
