/*
 * Types partagés par les deux simulateurs Kafka (Flux et Cluster).
 * Seule la configuration est sérialisée dans l'URL ; l'état vivant appartient aux simulations.
 */

export type SimSeverity = 'info' | 'good' | 'warn' | 'bad';

export interface SimEvent {
  readonly id: number;
  readonly timeMs: number;
  readonly severity: SimSeverity;
  readonly title: string;
  readonly detail: string;
}

/** Ajoute une ligne au journal de la simulation. */
export type SimLogger = (severity: SimSeverity, title: string, detail?: string) => void;

/* =========================== FLUX =========================== */

export type KeyMode = 'none' | 'varied' | 'hotkey';
export type PartitionerMode = 'sticky' | 'round-robin' | 'key-hash';
export type AcksMode = '0' | '1' | 'all';
export type CompressionType = 'none' | 'gzip' | 'snappy' | 'lz4' | 'zstd';
export type CleanupPolicy = 'delete' | 'compact';
export type GroupProtocol = 'classic' | 'consumer';
export type AssignmentStrategy = 'range' | 'round-robin' | 'sticky' | 'cooperative-sticky';
export type AutoOffsetReset = 'earliest' | 'latest';

export interface FluxProducerConfig {
  count: number;
  ratePerSec: number;
  keyMode: KeyMode;
  partitioner: PartitionerMode;
  acks: AcksMode;
  lingerMs: number;
  batchSize: number;
  compressionType: CompressionType;
  enableIdempotence: boolean;
  maxInFlight: number;
  networkLatencyMs: number;
  burstActive: boolean;
}

export interface FluxTopicConfig {
  partitions: number;
  cleanupPolicy: CleanupPolicy;
  retentionMs: number;
  segmentBytes: number;
}

export interface FluxGroupConfig {
  id: string;
  consumerCount: number;
  protocol: GroupProtocol;
  assignmentStrategy: AssignmentStrategy;
  autoOffsetReset: AutoOffsetReset;
  enableAutoCommit: boolean;
  autoCommitIntervalMs: number;
  sessionTimeoutMs: number;
  heartbeatIntervalMs: number;
  maxPollIntervalMs: number;
  staticMembership: boolean;
  processingRate: number;
}

export interface FluxConfig {
  producer: FluxProducerConfig;
  topic: FluxTopicConfig;
  groups: FluxGroupConfig[];
}

export interface FluxPreset {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly config: FluxConfig;
}

/* =========================== CLUSTER =========================== */

/** Panne appliquée à un broker au lancement d'un preset. */
export type BrokerFault = 'crashed' | 'isolated' | 'slow';

export interface ClusterConfig {
  brokerCount: number;
  partitions: number;
  replicationFactor: number;
  minInsyncReplicas: number;
  acks: AcksMode;
  replicaLagTimeMaxMs: number;
  uncleanLeaderElectionEnable: boolean;
  writeRatePerSec: number;
}

export interface ClusterPreset {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly config: ClusterConfig;
  readonly initialFaults?: readonly { readonly brokerId: number; readonly status: BrokerFault }[];
}
