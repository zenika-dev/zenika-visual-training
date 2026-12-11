/*
 * Sérialisation et validation stricte des configurations Flux et Cluster dans l'URL (?cfg=...).
 * Toute donnée issue de l'URL est traitée comme `unknown` et bornée avant utilisation.
 */
import type {
  AcksMode,
  AssignmentStrategy,
  AutoOffsetReset,
  CleanupPolicy,
  ClusterConfig,
  CompressionType,
  FluxConfig,
  FluxGroupConfig,
  GroupProtocol,
  KeyMode,
  PartitionerMode,
} from './types';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Math.round(v)));
}

function clampFloat(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Number(v.toFixed(2))));
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function asEnum<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  if (typeof v !== 'string') return fallback;
  for (const item of allowed) {
    if (item === v) return item;
  }
  return fallback;
}

const KEY_MODES: readonly KeyMode[] = ['none', 'varied', 'hotkey'];
const PARTITIONERS: readonly PartitionerMode[] = ['sticky', 'round-robin', 'key-hash'];
const ACKS_MODES: readonly AcksMode[] = ['0', '1', 'all'];
const COMPRESSIONS: readonly CompressionType[] = ['none', 'gzip', 'snappy', 'lz4', 'zstd'];
const CLEANUPS: readonly CleanupPolicy[] = ['delete', 'compact'];
const PROTOCOLS: readonly GroupProtocol[] = ['classic', 'consumer'];
const STRATEGIES: readonly AssignmentStrategy[] = [
  'range',
  'round-robin',
  'sticky',
  'cooperative-sticky',
];
const OFFSET_RESETS: readonly AutoOffsetReset[] = ['earliest', 'latest'];

export function encodeConfigToQuery(config: FluxConfig | ClusterConfig): string {
  const json = JSON.stringify(config);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Json(encoded: string): unknown {
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json) as unknown;
}

function validateGroup(raw: unknown, index: number, fallback: FluxGroupConfig): FluxGroupConfig {
  if (!isRecord(raw)) return { ...fallback };
  const rawId = typeof raw['id'] === 'string' ? raw['id'].trim().slice(0, 24) : '';
  return {
    id: rawId || `group-${index + 1}`,
    consumerCount: clampInt(raw['consumerCount'], 0, 8, fallback.consumerCount),
    protocol: asEnum(raw['protocol'], PROTOCOLS, fallback.protocol),
    assignmentStrategy: asEnum(raw['assignmentStrategy'], STRATEGIES, fallback.assignmentStrategy),
    autoOffsetReset: asEnum(raw['autoOffsetReset'], OFFSET_RESETS, fallback.autoOffsetReset),
    enableAutoCommit: asBool(raw['enableAutoCommit'], fallback.enableAutoCommit),
    autoCommitIntervalMs: clampInt(
      raw['autoCommitIntervalMs'],
      500,
      10000,
      fallback.autoCommitIntervalMs,
    ),
    sessionTimeoutMs: clampInt(raw['sessionTimeoutMs'], 1500, 15000, fallback.sessionTimeoutMs),
    heartbeatIntervalMs: clampInt(
      raw['heartbeatIntervalMs'],
      300,
      5000,
      fallback.heartbeatIntervalMs,
    ),
    maxPollIntervalMs: clampInt(raw['maxPollIntervalMs'], 2000, 20000, fallback.maxPollIntervalMs),
    staticMembership: asBool(raw['staticMembership'], fallback.staticMembership),
    processingRate: clampFloat(raw['processingRate'], 0.5, 10, fallback.processingRate),
  };
}

export function decodeFluxConfigFromQuery(encoded: unknown, fallback: FluxConfig): FluxConfig {
  if (typeof encoded !== 'string' || encoded.length === 0 || encoded.length > 8000) {
    return structuredClone(fallback);
  }
  try {
    const parsed = decodeBase64Json(encoded);
    if (!isRecord(parsed)) return structuredClone(fallback);
    const p = isRecord(parsed['producer']) ? parsed['producer'] : {};
    const t = isRecord(parsed['topic']) ? parsed['topic'] : {};
    const rawGroups = Array.isArray(parsed['groups']) ? parsed['groups'] : [];
    const defaultGroup = fallback.groups[0];
    const groups: FluxGroupConfig[] =
      rawGroups.length > 0 && defaultGroup
        ? rawGroups.slice(0, 3).map((g, i) => validateGroup(g, i, defaultGroup))
        : structuredClone(fallback.groups);

    return {
      producer: {
        count: clampInt(p['count'], 1, 3, fallback.producer.count),
        ratePerSec: clampFloat(p['ratePerSec'], 0, 10, fallback.producer.ratePerSec),
        keyMode: asEnum(p['keyMode'], KEY_MODES, fallback.producer.keyMode),
        partitioner: asEnum(p['partitioner'], PARTITIONERS, fallback.producer.partitioner),
        acks: asEnum(p['acks'], ACKS_MODES, fallback.producer.acks),
        lingerMs: clampInt(p['lingerMs'], 0, 2000, fallback.producer.lingerMs),
        batchSize: clampInt(p['batchSize'], 1, 16, fallback.producer.batchSize),
        compressionType: asEnum(
          p['compressionType'],
          COMPRESSIONS,
          fallback.producer.compressionType,
        ),
        enableIdempotence: asBool(p['enableIdempotence'], fallback.producer.enableIdempotence),
        maxInFlight: clampInt(p['maxInFlight'], 1, 5, fallback.producer.maxInFlight),
        networkLatencyMs: clampInt(
          p['networkLatencyMs'],
          0,
          2500,
          fallback.producer.networkLatencyMs,
        ),
        burstActive: asBool(p['burstActive'], false),
      },
      topic: {
        partitions: clampInt(t['partitions'], 1, 8, fallback.topic.partitions),
        cleanupPolicy: asEnum(t['cleanupPolicy'], CLEANUPS, fallback.topic.cleanupPolicy),
        retentionMs: clampInt(t['retentionMs'], 5000, 120000, fallback.topic.retentionMs),
        segmentBytes: clampInt(t['segmentBytes'], 2, 16, fallback.topic.segmentBytes),
      },
      groups,
    };
  } catch {
    return structuredClone(fallback);
  }
}

export function decodeClusterConfigFromQuery(
  encoded: unknown,
  fallback: ClusterConfig,
): ClusterConfig {
  if (typeof encoded !== 'string' || encoded.length === 0 || encoded.length > 4000) {
    return { ...fallback };
  }
  try {
    const parsed = decodeBase64Json(encoded);
    if (!isRecord(parsed)) return { ...fallback };
    const brokerCount = clampInt(parsed['brokerCount'], 3, 5, fallback.brokerCount);
    const replicationFactor = clampInt(
      parsed['replicationFactor'],
      1,
      brokerCount,
      Math.min(fallback.replicationFactor, brokerCount),
    );
    const minInsyncReplicas = clampInt(
      parsed['minInsyncReplicas'],
      1,
      replicationFactor,
      Math.min(fallback.minInsyncReplicas, replicationFactor),
    );
    return {
      brokerCount,
      partitions: clampInt(parsed['partitions'], 1, 6, fallback.partitions),
      replicationFactor,
      minInsyncReplicas,
      acks: asEnum(parsed['acks'], ACKS_MODES, fallback.acks),
      replicaLagTimeMaxMs: clampInt(
        parsed['replicaLagTimeMaxMs'],
        1500,
        15000,
        fallback.replicaLagTimeMaxMs,
      ),
      uncleanLeaderElectionEnable: asBool(
        parsed['uncleanLeaderElectionEnable'],
        fallback.uncleanLeaderElectionEnable,
      ),
      writeRatePerSec: clampFloat(parsed['writeRatePerSec'], 0, 8, fallback.writeRatePerSec),
    };
  } catch {
    return { ...fallback };
  }
}
