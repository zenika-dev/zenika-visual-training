<script setup lang="ts">
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/vue/tabs';
import { computed, ref } from 'vue';
import type { Sequence } from '../utils/sequence';
import SequenceTimeline from './SequenceTimeline.vue';

const props = defineProps<{ sequence: Sequence }>();
const selected = ref(props.sequence.scenarios[0].label);
const active = computed(
  () =>
    props.sequence.scenarios.find(({ label }) => label === selected.value) ??
    props.sequence.scenarios[0],
);
</script>

<template>
  <section class="stage-card sequence-card" aria-label="Diagramme de séquence">
    <Tabs v-if="sequence.scenarios.length > 1" v-model:value="selected">
      <TabsList class="controls scenarios" aria-label="Scénarios">
        <TabsTab
          v-for="scenario in sequence.scenarios"
          :key="scenario.label"
          class="ctl"
          :class="{ on: active.label === scenario.label }"
          :value="scenario.label"
        >
          {{ scenario.label }}
        </TabsTab>
      </TabsList>
      <TabsPanel
        v-for="scenario in sequence.scenarios"
        :key="scenario.label"
        :value="scenario.label"
      >
        <SequenceTimeline v-if="active.label === scenario.label" :scenario="scenario" interactive />
      </TabsPanel>
    </Tabs>
    <template v-else>
      <p class="sequence-title">{{ sequence.scenarios[0].label }}</p>
      <SequenceTimeline :scenario="sequence.scenarios[0]" interactive />
    </template>
  </section>
</template>

<style scoped>
.stage-card.sequence-card {
  padding: 12px;
  min-width: 0;
  overflow: visible;
}
.scenarios {
  margin-bottom: 12px;
}
.scenarios .ctl {
  flex: 1 1 0;
  min-width: 0;
  text-wrap: balance;
}
.sequence-title {
  margin: 0 0 9px 7px;
  color: #293650;
  font-weight: 800;
}
</style>
