<script setup lang="ts">
/*
 * Simulateur « Cluster » : brokers, réplicas, ISR, high watermark et quorum KRaft, animés comme
 * dans les leçons sur la réplication. Les réglages s'appliquent en direct ; changer la topologie
 * (brokers, partitions, facteur de réplication) relance la simulation. Configuration dans l'adresse.
 */
import { onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from '#imports';
import type { World } from '@zenika-visual-training/engine/world';
import KafkaSimLayout from './KafkaSimLayout.vue';
import KafkaSimStage from './KafkaSimStage.vue';
import SimChoice from './SimChoice.vue';
import SimRange from './SimRange.vue';
import SimToggle from './SimToggle.vue';
import { clusterSim, type ClusterSim } from '../../utils/kafka-sim/cluster-sim';
import { CLUSTER_PRESETS, createDefaultClusterConfig } from '../../utils/kafka-sim/cluster-presets';
import { decodeClusterConfigFromQuery, encodeConfigToQuery } from '../../utils/kafka-sim/url-codec';
import type {
  AcksMode,
  BrokerFault,
  ClusterConfig,
  SimEvent,
  SimSeverity,
} from '../../utils/kafka-sim/types';

const route = useRoute();
const router = useRouter();

const cfg = reactive<ClusterConfig>(createDefaultClusterConfig());
const events = ref<SimEvent[]>([]);
const preset = ref('nominal');
const stage = ref<InstanceType<typeof KafkaSimStage> | null>(null);
const sim = shallowRef<ClusterSim | null>(null);
/** Pannes du scénario choisi, rejouées à chaque relance. */
let faults: readonly { readonly brokerId: number; readonly status: BrokerFault }[] = [];
let mounted = false;
// dernière valeur de `?cfg=` écrite par la page, pour ne pas la recharger
let written = '';
let applying = false;
let timer: number | null = null;
let seq = 0;

const topology = (): string => `${cfg.brokerCount}/${cfg.partitions}/${cfg.replicationFactor}`;
let builtFor = topology();

/* ---- simulation ---- */
function start(w: World): void {
  events.value = [];
  builtFor = topology();
  const t0 = w.now();
  const log = (severity: SimSeverity, title: string, detail?: string): void => {
    events.value = [
      { id: ++seq, timeMs: w.now() - t0, severity, title, detail: detail ?? '' },
      ...events.value,
    ].slice(0, 60);
  };
  const s = clusterSim(w, cfg, log);
  sim.value = s;
  faults.forEach((f, i) => {
    w.after(1800 + i * 900, () => {
      s.fault(f.brokerId, f.status);
    });
  });
}
function replay(): void {
  stage.value?.replay();
}
function load(next: ClusterConfig): void {
  applying = true;
  Object.assign(cfg, { ...next });
  replay();
  applying = false;
}
function selectPreset(id: string): void {
  const p = CLUSTER_PRESETS.find((x) => x.id === id);
  if (!p) return;
  preset.value = id;
  faults = p.initialFaults ?? [];
  load(p.config);
  writeUrl();
}

/* ---- adresse partageable ---- */
function writeUrl(): void {
  if (!mounted) return;
  written = encodeConfigToQuery(cfg);
  router.replace({ query: { ...route.query, cfg: written } }).catch((e: unknown) => {
    console.error('Adresse du simulateur non mise à jour', e);
  });
}
function share(): void {
  const url = `${window.location.origin}${window.location.pathname}?cfg=${encodeConfigToQuery(cfg)}`;
  navigator.clipboard.writeText(url).catch((e: unknown) => {
    console.error('Copie du lien impossible', e);
  });
}

watch(
  cfg,
  () => {
    if (applying) return;
    // des bornes qui dépendent les unes des autres
    if (cfg.replicationFactor > cfg.brokerCount) cfg.replicationFactor = cfg.brokerCount;
    if (cfg.minInsyncReplicas > cfg.replicationFactor)
      cfg.minInsyncReplicas = cfg.replicationFactor;
    preset.value = '';
    faults = [];
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      if (topology() !== builtFor) replay();
      else sim.value?.refresh();
      writeUrl();
    }, 250);
  },
  // synchrone : un chargement complet (scénario, adresse) se repère avec `applying`
  { deep: true, flush: 'sync' },
);

onMounted(() => {
  mounted = true;
  // À l'hydratation, la route est d'abord celle du HTML pré-généré (sans query) :
  // la vraie adresse arrive juste après, puis à chaque précédent / suivant.
  watch(
    () => route.query['cfg'],
    (raw) => {
      const encoded = Array.isArray(raw) ? raw[0] : raw;
      if (typeof encoded !== 'string' || !encoded || encoded === written) return;
      written = encoded;
      preset.value = '';
      load(decodeClusterConfigFromQuery(encoded, createDefaultClusterConfig()));
    },
    { immediate: true },
  );
});
onBeforeUnmount(() => {
  if (timer !== null) window.clearTimeout(timer);
});

const ms = (v: number): string => `${v} ms`;
const ACKS: readonly { value: AcksMode; label: string }[] = [
  { value: '0', label: '0' },
  { value: '1', label: '1' },
  { value: 'all', label: 'all' },
];
</script>

<template>
  <KafkaSimLayout
    tab="cluster"
    titre="Simulateur · réplication et pannes"
    resume="Un cluster KRaft en direct : coupez un broker, isolez-le du réseau, arrêtez le contrôleur actif, et observez l'ISR, le high watermark et les élections de leader."
    :presets="CLUSTER_PRESETS"
    :preset="preset"
    :events="events"
    @preset="selectPreset"
    @share="share"
  >
    <template #stage>
      <KafkaSimStage
        ref="stage"
        :start="start"
        hint="Cliquez sur un broker pour le cibler, une 2ᵉ fois pour le crasher ou le redémarrer · sur un contrôleur pour l'arrêter"
      />
    </template>

    <template #panel>
      <section class="sim-section">
        <div class="sim-section__head">
          <h2 class="sim-section__t">Topologie</h2>
        </div>
        <SimRange v-model="cfg.brokerCount" label="Brokers" :min="3" :max="5" :step="1" />
        <SimRange
          v-model="cfg.partitions"
          label="Partitions"
          code="num.partitions"
          :min="1"
          :max="6"
          :step="1"
        />
        <SimRange
          v-model="cfg.replicationFactor"
          label="Copies de chaque partition"
          code="replication.factor"
          :min="1"
          :max="cfg.brokerCount"
          :step="1"
          help="Changer la topologie relance la simulation. Le quorum KRaft compte toujours 3 contrôleurs."
        />
      </section>

      <section class="sim-section">
        <div class="sim-section__head">
          <h2 class="sim-section__t">Écritures</h2>
        </div>
        <SimRange
          v-model="cfg.writeRatePerSec"
          label="Débit du producer"
          :min="0"
          :max="6"
          :step="0.5"
          :format="(v) => `${v} msg/s`"
        />
        <SimChoice
          v-model="cfg.acks"
          label="Acquittement"
          code="acks"
          :options="ACKS"
          help="1 : acquitté dès que le leader a écrit (perte possible) · all : quand l'ISR a répliqué."
        />
        <SimRange
          v-model="cfg.minInsyncReplicas"
          label="Copies minimum à jour"
          code="min.insync.replicas"
          :min="1"
          :max="cfg.replicationFactor"
          :step="1"
          help="Avec acks=all, le leader refuse d'écrire si l'ISR compte moins de copies (NotEnoughReplicas)."
        />
      </section>

      <section class="sim-section">
        <div class="sim-section__head">
          <h2 class="sim-section__t">Tolérance aux pannes</h2>
        </div>
        <SimRange
          v-model="cfg.replicaLagTimeMaxMs"
          label="Retard toléré d'un follower"
          code="replica.lag.time.max.ms"
          :min="1500"
          :max="15000"
          :step="500"
          :format="ms"
          help="Un follower qui n'a pas rattrapé le leader depuis ce délai sort de l'ISR."
        />
        <SimToggle
          v-model="cfg.uncleanLeaderElectionEnable"
          label="Élection impure"
          code="unclean.leader.election.enable"
          help="Si aucun réplica de l'ISR ne survit, élire quand même un réplica en retard : disponible, mais des messages acquittés sont perdus."
        />
        <p class="sim-note">
          Sous la scène : <b>Crash</b>, <b>Arrêt propre</b>, <b>Isoler du réseau</b>,
          <b>Ralentir la réplication</b> et <b>Redémarrer</b> visent le broker ciblé (encadré en
          rouge). <b>Rééquilibrer les leaders</b> rétablit la répartition initiale sur les réplicas
          préférés disponibles et à jour, sans redémarrer la simulation. La panne du contrôleur
          actif déclenche une élection dans le quorum KRaft.
        </p>
      </section>
    </template>
  </KafkaSimLayout>
</template>
