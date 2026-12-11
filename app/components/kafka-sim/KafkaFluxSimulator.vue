<script setup lang="ts">
/*
 * Simulateur « Flux » : producers, topic et consumer groups, animés comme dans les leçons.
 * Les réglages s'appliquent en direct ; la configuration est gardée dans l'adresse (?cfg=…)
 * pour être partagée ou mise en favori. Lue seulement après le montage (page pré-générée).
 */
import { onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from '#imports';
import { Button } from '@ui-sdk/vue/button';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/vue/tabs';
import type { World } from '@zenika-visual-training/engine/world';
import KafkaSimLayout from './KafkaSimLayout.vue';
import KafkaSimStage from './KafkaSimStage.vue';
import SimChoice from './SimChoice.vue';
import SimRange from './SimRange.vue';
import SimToggle from './SimToggle.vue';
import { colorOfKey, fluxSim, type FluxSim } from '../../utils/kafka-sim/flux-sim';
import {
  createDefaultFluxConfig,
  createDefaultGroup,
  FLUX_PRESETS,
} from '../../utils/kafka-sim/flux-presets';
import { decodeFluxConfigFromQuery, encodeConfigToQuery } from '../../utils/kafka-sim/url-codec';
import type {
  AcksMode,
  AssignmentStrategy,
  AutoOffsetReset,
  CleanupPolicy,
  CompressionType,
  FluxConfig,
  GroupProtocol,
  KeyMode,
  PartitionerMode,
  SimEvent,
  SimSeverity,
} from '../../utils/kafka-sim/types';

const route = useRoute();
const router = useRouter();

const cfg = reactive<FluxConfig>(createDefaultFluxConfig());
const events = ref<SimEvent[]>([]);
const preset = ref('nominal');
const level = ref<'essentiel' | 'avance'>('essentiel');
const manualKey = ref('');
const stage = ref<InstanceType<typeof KafkaSimStage> | null>(null);
const sim = shallowRef<FluxSim | null>(null);
let mounted = false;
// dernière valeur de `?cfg=` écrite par la page, pour ne pas la recharger
let written = '';
let applying = false;
let syncTimer: number | null = null;
let seq = 0;

/* ---- simulation ---- */
function start(w: World): void {
  events.value = [];
  const t0 = w.now();
  const log = (severity: SimSeverity, title: string, detail?: string): void => {
    events.value = [
      { id: ++seq, timeMs: w.now() - t0, severity, title, detail: detail ?? '' },
      ...events.value,
    ].slice(0, 60);
  };
  sim.value = fluxSim(w, cfg, log);
}
function replay(): void {
  stage.value?.replay();
}
function load(next: FluxConfig): void {
  applying = true;
  Object.assign(cfg, structuredClone(next));
  replay();
  applying = false;
}
function selectPreset(id: string): void {
  const p = FLUX_PRESETS.find((x) => x.id === id);
  if (!p) return;
  preset.value = id;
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
    if (syncTimer !== null) window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => {
      syncTimer = null;
      sim.value?.sync();
      writeUrl();
    }, 140);
    preset.value = '';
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
      load(decodeFluxConfigFromQuery(encoded, createDefaultFluxConfig()));
    },
    { immediate: true },
  );
});
onBeforeUnmount(() => {
  if (syncTimer !== null) window.clearTimeout(syncTimer);
});

/* ---- groupes ---- */
const GROUP_NAMES = ['facturation', 'analytics', 'audit', 'stock', 'alertes'] as const;
function addGroup(): void {
  if (cfg.groups.length >= 3) return;
  const id = GROUP_NAMES.find((n) => !cfg.groups.some((g) => g.id === n)) ?? `groupe-${Date.now()}`;
  cfg.groups.push({ ...createDefaultGroup(cfg.groups.length), id, consumerCount: 2 });
}
function removeGroup(i: number): void {
  if (cfg.groups.length > 1) cfg.groups.splice(i, 1);
}
function consumers(i: number, delta: number): void {
  const g = cfg.groups[i];
  if (g) g.consumerCount = Math.max(0, Math.min(8, g.consumerCount + delta));
}
function sendManual(withKey: boolean): void {
  const k = manualKey.value.trim();
  sim.value?.sendOne(withKey ? k || undefined : null);
}

/* ---- options ---- */
const ms = (v: number): string => `${v} ms`;
const sec = (v: number): string => `${Math.round(v / 1000)} s`;
const KEY_MODES: readonly { value: KeyMode; label: string; description: string }[] = [
  {
    value: 'varied',
    label: 'variées',
    description:
      'Les messages automatiques alternent entre plusieurs clés. Avec hash(clé), une même clé rejoint toujours la même partition tant que leur nombre reste identique.',
  },
  {
    value: 'hotkey',
    label: 'clé chaude',
    description:
      '80 % des messages automatiques utilisent la clé nora. Avec hash(clé), sa partition concentre la charge.',
  },
  {
    value: 'none',
    label: 'sans clé',
    description:
      'Les messages automatiques ne portent aucune clé : leur partition dépend du partitioner, sans garantie d’ordre par clé.',
  },
];
const PARTITIONERS: readonly { value: PartitionerMode; label: string; description: string }[] = [
  {
    value: 'key-hash',
    label: 'hash(clé)',
    description:
      'Avec une clé, hash(clé) % partitions fixe la destination et conserve l’ordre par clé. Sans clé, les lots suivent le mode sticky.',
  },
  {
    value: 'sticky',
    label: 'sticky',
    description:
      'Les messages sont regroupés sur une partition jusqu’à l’envoi du lot, puis le producer en choisit une autre. Dans ce mode du simulateur, la clé ne fixe pas la destination.',
  },
  {
    value: 'round-robin',
    label: 'round-robin',
    description:
      'Chaque nouveau message passe à la partition suivante, même avec une clé. Une même clé peut donc se retrouver sur plusieurs partitions.',
  },
];
const ACKS: readonly { value: AcksMode; label: string; description: string }[] = [
  {
    value: '0',
    label: '0',
    description:
      'Le producer n’attend aucun acquittement : il ne sait pas si le broker a reçu le message.',
  },
  {
    value: '1',
    label: '1',
    description:
      'Le leader acquitte dès son écriture locale, avant la réplication : une panne peut faire perdre un message acquitté.',
  },
  {
    value: 'all',
    label: 'all',
    description:
      'Le leader attend la réplication par l’ISR avant d’acquitter. Avec l’idempotence activée, les renvois en double sont écartés.',
  },
];
const CODECS: readonly { value: CompressionType; label: string; description: string }[] = [
  {
    value: 'none',
    label: 'none',
    description: 'Aucune compression : les lots sont transmis à leur taille initiale.',
  },
  {
    value: 'gzip',
    label: 'gzip',
    description:
      'Compression GZIP : réduit fortement la taille des lots, avec un coût CPU plus élevé.',
  },
  {
    value: 'snappy',
    label: 'snappy',
    description:
      'Compression Snappy : privilégie la rapidité avec une réduction modérée de la taille des lots.',
  },
  {
    value: 'lz4',
    label: 'lz4',
    description: 'Compression LZ4 : privilégie une compression et une décompression rapides.',
  },
  {
    value: 'zstd',
    label: 'zstd',
    description: 'Compression Zstandard : combine un bon taux de compression et une bonne vitesse.',
  },
];
const CLEANUPS: readonly { value: CleanupPolicy; label: string; description: string }[] = [
  {
    value: 'delete',
    label: 'delete',
    description:
      'Les segments fermés dont les messages dépassent la rétention sont supprimés. Un consumer en retard peut perdre sa position.',
  },
  {
    value: 'compact',
    label: 'compact',
    description:
      'La compaction des segments fermés conserve la dernière valeur de chaque clé. Les messages sans clé ne sont pas compactés.',
  },
];
const PROTOCOLS: readonly { value: GroupProtocol; label: string; description: string }[] = [
  {
    value: 'classic',
    label: 'classic',
    description:
      'Les consumers rejoignent le groupe via le protocole classique ; la stratégie d’assignation détermine comment se déroule le rebalance.',
  },
  {
    value: 'consumer',
    label: 'consumer (KIP-848)',
    description:
      'Le coordinateur pilote une assignation incrémentale : seules les partitions qui changent de consumer sont transférées.',
  },
];
const STRATEGIES: readonly { value: AssignmentStrategy; label: string; description: string }[] = [
  {
    value: 'range',
    label: 'Range',
    description:
      'Les partitions contiguës sont réparties entre les consumers. Un rebalance suspend tout le groupe.',
  },
  {
    value: 'round-robin',
    label: 'RoundRobin',
    description:
      'Les partitions sont distribuées tour à tour aux consumers. Un rebalance suspend tout le groupe.',
  },
  {
    value: 'sticky',
    label: 'Sticky',
    description:
      'L’assignation conserve autant que possible les partitions déjà attribuées, mais suspend le groupe pendant le rebalance.',
  },
  {
    value: 'cooperative-sticky',
    label: 'CoopSticky',
    description:
      'L’assignation conserve les partitions existantes et ne révoque que celles à transférer, par étapes.',
  },
];
const RESETS: readonly { value: AutoOffsetReset; label: string; description: string }[] = [
  {
    value: 'earliest',
    label: 'earliest',
    description:
      'Sans offset committé valide, le consumer repart du plus ancien message encore conservé.',
  },
  {
    value: 'latest',
    label: 'latest',
    description:
      'Sans offset committé valide, le consumer démarre à la fin du log et attend les nouveaux messages.',
  },
];
const LEVELS: readonly { value: 'essentiel' | 'avance'; label: string; description: string }[] = [
  {
    value: 'essentiel',
    label: 'Essentiel',
    description: 'Affiche les réglages principaux pour explorer le flux des messages.',
  },
  {
    value: 'avance',
    label: 'Avancé',
    description:
      'Affiche aussi les réglages de lots, compression, rétention, commits et délais des consumers.',
  },
];
</script>

<template>
  <KafkaSimLayout
    tab="flux"
    titre="Simulateur · le flux des messages"
    resume="Producers, partitions et consumer groups en direct : changez un réglage, ajoutez un consumer, provoquez une panne, et regardez la scène réagir comme en production."
    :presets="FLUX_PRESETS"
    :preset="preset"
    :events="events"
    @preset="selectPreset"
    @share="share"
  >
    <template #stage>
      <KafkaSimStage
        ref="stage"
        :start="start"
        hint="Cliquez sur un consumer pour le cibler, une 2ᵉ fois pour le crasher · sur un producer pour envoyer un message"
      />
    </template>

    <template #panel>
      <div class="sim-section__head">
        <h2 class="sim-section__t">Réglages</h2>
      </div>
      <SimChoice v-model="level" label="Niveau de détail" :options="LEVELS" />

      <Tabs default-value="producer">
        <TabsList class="sim-tabs-list" aria-label="Réglages du flux">
          <TabsTab class="sim-tab" value="producer">Producer</TabsTab>
          <TabsTab class="sim-tab" value="topic">Topic</TabsTab>
          <TabsTab class="sim-tab" value="groupes">Consumers</TabsTab>
        </TabsList>

        <TabsPanel value="producer">
          <SimRange v-model="cfg.producer.count" label="Producers" :min="1" :max="3" :step="1" />
          <SimRange
            v-model="cfg.producer.ratePerSec"
            label="Débit par producer"
            :min="0"
            :max="8"
            :step="0.5"
            :format="(v) => `${v} msg/s`"
            help="Le bouton « Pic de charge » sous la scène le multiplie par 5."
          />
          <SimChoice
            v-model="cfg.producer.keyMode"
            label="Clés des messages"
            :options="KEY_MODES"
            help="Une clé chaude envoie 80 % du trafic vers une seule partition."
          />
          <SimChoice
            v-model="cfg.producer.partitioner"
            label="Partitioner"
            code="partitioner.class"
            :options="PARTITIONERS"
            help="Avec une clé, hash(clé) % partitions garde l'ordre par clé. Sans clé, le sticky remplit un lot par partition."
          />
          <SimChoice
            v-model="cfg.producer.acks"
            label="Acquittement"
            code="acks"
            :options="ACKS"
            help="0 : aucun retour · 1 : le leader a écrit · all : l'ISR a répliqué."
          />
          <template v-if="level === 'avance'">
            <SimRange
              v-model="cfg.producer.lingerMs"
              label="Attente avant envoi"
              code="linger.ms"
              :min="0"
              :max="1500"
              :step="50"
              :format="ms"
              help="Le producer attend de remplir un lot : moins de requêtes, un peu plus de latence."
            />
            <SimRange
              v-model="cfg.producer.batchSize"
              label="Taille d'un lot"
              code="batch.size"
              :min="1"
              :max="16"
              :step="1"
              :format="(v) => `${v} msg`"
            />
            <SimChoice
              v-model="cfg.producer.compressionType"
              label="Compression"
              code="compression.type"
              :options="CODECS"
            />
            <SimToggle
              v-model="cfg.producer.enableIdempotence"
              label="Producer idempotent"
              code="enable.idempotence"
              help="Sous chaque cube, m… identifie le message ; le nombre sur le cube est son offset. L’identifiant reste identique lors d’un renvoi. Sans idempotence, un renvoi peut créer le même m… à deux offsets. Avec idempotence et acks=all, il est écarté. Pour comparer les deux modes, le simulateur perd volontairement un acquittement tous les trois lots (avec acks=1 ou all), même à latence zéro."
            />
            <SimRange
              v-model="cfg.producer.maxInFlight"
              label="Requêtes en vol"
              code="max.in.flight.requests.per.connection"
              :min="1"
              :max="5"
              :step="1"
            />
            <SimRange
              v-model="cfg.producer.networkLatencyMs"
              label="Latence réseau"
              :min="0"
              :max="2000"
              :step="100"
              :format="ms"
              help="Au-delà de 0, des requêtes et des acks se perdent : le producer renvoie."
            />
          </template>
          <div class="sim-field">
            <span class="sim-field__label">Envoyer un message</span>
            <form class="sim-manual" @submit.prevent="sendManual(true)">
              <input
                v-model="manualKey"
                type="text"
                placeholder="clé (alice, bob…)"
                aria-label="Clé du message"
                maxlength="16"
              />
              <Button class="btn" type="submit">Envoyer</Button>
              <Button class="btn" type="button" @click="sendManual(false)">Sans clé</Button>
            </form>
            <p class="sim-field__help">
              <span
                class="sim-key-color"
                :style="{ backgroundColor: colorOfKey(manualKey.trim() || null) }"
                aria-hidden="true"
              ></span>
              {{
                manualKey.trim()
                  ? 'Cette clé garde cette couleur à chaque envoi.'
                  : 'Saisissez une clé pour voir sa couleur. « Sans clé » utilise une couleur neutre.'
              }}
            </p>
          </div>
        </TabsPanel>

        <TabsPanel value="topic">
          <SimRange
            v-model="cfg.topic.partitions"
            label="Partitions"
            code="num.partitions"
            :min="1"
            :max="8"
            :step="1"
            help="Ajouter des partitions déclenche un rebalance et change la partition de certaines clés."
          />
          <p v-if="cfg.topic.partitions < 4" class="sim-note">
            En vrai, Kafka ne sait pas <b>réduire</b> le nombre de partitions d'un topic : il faut
            le recréer. Le simulateur l'autorise pour la démonstration.
          </p>
          <SimChoice
            v-model="cfg.topic.cleanupPolicy"
            label="Nettoyage du log"
            code="cleanup.policy"
            :options="CLEANUPS"
            help="delete : les vieux segments expirent · compact : on garde la dernière valeur de chaque clé."
          />
          <template v-if="level === 'avance'">
            <SimRange
              v-model="cfg.topic.retentionMs"
              label="Rétention (temps accéléré)"
              code="retention.ms"
              :min="5000"
              :max="90000"
              :step="5000"
              :format="sec"
              help="Un segment fermé plus vieux que la rétention est supprimé ; un groupe en retard perd des messages."
            />
            <SimRange
              v-model="cfg.topic.segmentBytes"
              label="Taille d'un segment"
              code="segment.bytes"
              :min="2"
              :max="16"
              :step="1"
              :format="(v) => `${v} msg`"
              help="Rétention et compaction ne touchent que les segments fermés."
            />
          </template>
        </TabsPanel>

        <TabsPanel value="groupes">
          <div v-for="(g, i) in cfg.groups" :key="i" class="sim-group">
            <div class="sim-group__head">
              <span class="sim-group__name">group.id = {{ g.id }}</span>
              <Button
                class="btn sim-group__rm"
                :disabled="cfg.groups.length <= 1"
                :aria-label="`Supprimer le groupe ${g.id}`"
                @click="removeGroup(i)"
                >Supprimer</Button
              >
            </div>
            <div class="sim-field">
              <div class="sim-field__row">
                <span class="sim-field__label">Consumers</span>
                <div class="sim-stepper">
                  <Button
                    class="btn"
                    :disabled="g.consumerCount <= 0"
                    aria-label="Retirer un consumer"
                    @click="consumers(i, -1)"
                    >−</Button
                  >
                  <output class="sim-field__value">{{ g.consumerCount }}</output>
                  <Button
                    class="btn"
                    :disabled="g.consumerCount >= 8"
                    aria-label="Ajouter un consumer"
                    @click="consumers(i, 1)"
                    >+</Button
                  >
                </div>
              </div>
              <p class="sim-field__help">
                Plus de consumers que de partitions : les derniers restent inactifs.
              </p>
            </div>
            <SimChoice
              v-model="g.protocol"
              label="Protocole"
              code="group.protocol"
              :options="PROTOCOLS"
            />
            <SimChoice
              v-if="g.protocol === 'classic'"
              v-model="g.assignmentStrategy"
              label="Assignation"
              code="partition.assignment.strategy"
              :options="STRATEGIES"
              help="Range, RoundRobin, Sticky : rebalance stop-the-world. CooperativeSticky : incrémental."
            />
            <SimRange
              v-model="g.processingRate"
              label="Vitesse de traitement"
              :min="0.5"
              :max="10"
              :step="0.5"
              :format="(v) => `${v} msg/s`"
            />
            <SimToggle
              v-model="g.staticMembership"
              label="Membres statiques"
              code="group.instance.id"
              help="Un consumer qui redémarre avant session.timeout.ms retrouve ses partitions sans rebalance."
            />
            <template v-if="level === 'avance'">
              <SimChoice
                v-model="g.autoOffsetReset"
                label="Sans offset committé"
                code="auto.offset.reset"
                :options="RESETS"
              />
              <SimToggle
                v-model="g.enableAutoCommit"
                label="Commit automatique"
                code="enable.auto.commit"
                help="Sinon, commitSync après chaque lot traité."
              />
              <SimRange
                v-if="g.enableAutoCommit"
                v-model="g.autoCommitIntervalMs"
                label="Intervalle de commit"
                code="auto.commit.interval.ms"
                :min="500"
                :max="10000"
                :step="250"
                :format="ms"
              />
              <SimRange
                v-model="g.sessionTimeoutMs"
                label="Délai sans heartbeat"
                code="session.timeout.ms"
                :min="1500"
                :max="15000"
                :step="500"
                :format="ms"
              />
              <SimRange
                v-model="g.heartbeatIntervalMs"
                label="Heartbeats"
                code="heartbeat.interval.ms"
                :min="300"
                :max="5000"
                :step="100"
                :format="ms"
              />
              <SimRange
                v-model="g.maxPollIntervalMs"
                label="Délai max entre deux poll()"
                code="max.poll.interval.ms"
                :min="2000"
                :max="20000"
                :step="500"
                :format="ms"
              />
            </template>
          </div>
          <Button class="btn" :disabled="cfg.groups.length >= 3" @click="addGroup"
            >+ Ajouter un groupe</Button
          >
        </TabsPanel>
      </Tabs>
    </template>
  </KafkaSimLayout>
</template>

<style scoped>
.sim-key-color {
  display: inline-block;
  width: 12px;
  height: 12px;
  margin-inline-end: 4px;
  border: 1px solid var(--ink);
  border-radius: 50%;
  vertical-align: middle;
}
</style>
