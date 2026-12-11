<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/vue/collapsible';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { assign, createActor, setup } from 'xstate';
import type {
  SequenceMessage,
  SequenceParticipant,
  SequenceScenario,
  SequenceZone,
} from '../utils/sequence';

const props = defineProps<{
  scenario: SequenceScenario;
  interactive?: boolean;
}>();
const participants = computed(() => props.scenario.participants);
const rejected = ref(false);
const attempt = computed(() => (rejected.value && props.scenario.rejection) || props.scenario);
const authenticationOpen = ref(false);
const authenticationCount = computed(() =>
  authenticationOpen.value ? (props.scenario.authentication?.length ?? 0) : 0,
);
const exchangeCount = computed(() => authenticationCount.value + attempt.value.messages.length);
const sequence = ref<HTMLDivElement | null>(null);

const player = setup({
  types: {
    context: {} as { index: number; total: number },
    events: {} as
      | { type: 'PLAY' | 'PAUSE' | 'NEXT' | 'PREVIOUS' }
      | { type: 'RESET'; total: number },
  },
  actions: {
    start: assign({ index: 0 }),
    next: assign({ index: ({ context }) => context.index + 1 }),
    previous: assign({ index: ({ context }) => context.index - 1 }),
  },
  guards: {
    hasNext: ({ context }) => context.index + 1 < context.total,
    hasPrevious: ({ context }) => context.index > 0,
  },
}).createMachine({
  initial: 'ready',
  context: { index: -1, total: exchangeCount.value },
  on: {
    NEXT: { guard: 'hasNext', target: '.paused', actions: 'next' },
    PREVIOUS: { guard: 'hasPrevious', target: '.paused', actions: 'previous' },
    RESET: {
      target: '.ready',
      actions: assign(({ event }) => ({ index: -1, total: event.total })),
    },
  },
  states: {
    ready: { on: { PLAY: { target: 'playing', actions: 'start' } } },
    playing: {
      on: { PAUSE: 'paused' },
      after: {
        1800: [
          { guard: 'hasNext', target: 'playing', reenter: true, actions: 'next' },
          { target: 'done' },
        ],
      },
    },
    paused: { on: { PLAY: 'playing' } },
    done: { on: { PLAY: { target: 'playing', actions: 'start' } } },
  },
});
const actor = createActor(player);
const playback = shallowRef(actor.getSnapshot());
const current = computed(() => playback.value.context.index);
const playing = computed(() => playback.value.matches('playing'));
const paused = computed(() => playback.value.matches('paused'));
const actionLabel = computed(() => {
  if (playing.value) return '❚❚ Pause';
  if (paused.value) return '▶ Reprendre';
  if (playback.value.matches('done')) return '▶ Rejouer';
  return '▶ Animer le flux';
});
function togglePlayback(): void {
  actor.send({ type: playing.value ? 'PAUSE' : 'PLAY' });
}
function reset(): void {
  actor.send({ type: 'RESET', total: exchangeCount.value });
}
function selectOutcome(value: boolean): void {
  if (rejected.value === value) return;
  rejected.value = value;
  reset();
}
onMounted(() => {
  if (!props.interactive) return;
  actor.subscribe((snapshot) => {
    playback.value = snapshot;
  });
  actor.start();
});
onBeforeUnmount(() => actor.stop());
watch(authenticationOpen, reset);
watch(
  current,
  (index) => {
    if (index >= 0)
      sequence.value?.querySelector('[aria-current="step"]')?.scrollIntoView({
        block: 'nearest',
        behavior: 'instant',
      });
  },
  { flush: 'post' },
);

const zones = computed(() => {
  const groups: { zone: SequenceZone; label: string; start: number; columns: number }[] = [];
  const labels = {
    external: 'Autre site',
    client: participants.value.every(({ zone, key }) => zone !== 'client' || key === 'front')
      ? 'Côté navigateur'
      : 'Côté client',
    server: 'Côté serveur',
    identity: 'Services d’identité',
    delivery: 'Envoi',
  };
  for (const [index, { zone }] of participants.value.entries()) {
    const last = groups.at(-1);
    if (last?.zone === zone) last.columns++;
    else groups.push({ zone, label: labels[zone], start: index + 1, columns: 1 });
  }
  return groups;
});

const groups = computed(() => {
  const columns = new Map(participants.value.map((participant, index) => [participant, index + 1]));
  const column = (participant: SequenceParticipant): number => {
    const index = columns.get(participant);
    if (index === undefined) throw new Error(`Participant inconnu : ${participant.label}`);
    return index;
  };

  const rows = (messages: readonly SequenceMessage[], start: number) =>
    messages.map((message, index) => {
      const from = column(message.from);
      const to = column(message.to);
      const first = Math.min(from, to);
      const last = Math.max(from, to);
      return {
        ...message,
        index: start + index,
        fromColumn: from,
        toColumn: to,
        placement: {
          gridColumn: `${first} / ${last + 1}`,
          '--inset': `${50 / (last - first + 1)}%`,
        },
        notes: message.notes.map((note) => {
          const index = column(note.participant);
          const zone = zones.value.find(
            ({ start, columns }) => index >= start && index < start + columns,
          );
          return {
            ...note,
            gridColumn: zone ? `${zone.start} / span ${zone.columns}` : String(index),
          };
        }),
      };
    });

  const main = {
    kind: 'main',
    label: props.scenario.label,
    rows: rows(attempt.value.messages, authenticationCount.value),
  };
  const authentication = props.scenario.authentication;
  if (!authentication) return [main];
  return [
    { kind: 'authentication', label: 'Authentification initiale', rows: rows(authentication, 0) },
    main,
  ];
});
</script>

<template>
  <div
    ref="sequence"
    class="sequence"
    :class="{ 'is-playing': playing }"
    :style="{ '--participants': participants.length }"
  >
    <Collapsible v-if="interactive" class="sequence-context">
      <div class="sequence-context__controls">
        <div
          v-if="scenario.rejection"
          class="controls"
          role="group"
          aria-label="Résultat du scénario"
        >
          <Button
            class="ctl"
            :class="{ on: !rejected }"
            :aria-pressed="!rejected"
            @click="selectOutcome(false)"
          >
            Réussite
          </Button>
          <Button
            class="ctl danger"
            :class="{ on: rejected }"
            :aria-pressed="rejected"
            @click="selectOutcome(true)"
          >
            Refus
          </Button>
        </div>
        <CollapsibleTrigger class="btn initial-trigger">État initial</CollapsibleTrigger>
      </div>
      <CollapsiblePanel>
        <dl class="initial-states">
          <div v-for="participant in participants" :key="participant.key">
            <dt>{{ participant.label }} · {{ participant.initial.title }}</dt>
            <dd>{{ participant.initial.lines.join(' · ') }}</dd>
          </div>
        </dl>
      </CollapsiblePanel>
    </Collapsible>
    <div v-if="interactive" class="hud playback">
      <div
        class="controls exchange-controls"
        role="group"
        aria-label="Navigation entre les échanges"
      >
        <Button
          class="btn"
          aria-label="Étape précédente"
          :disabled="current <= 0"
          @click="actor.send({ type: 'PREVIOUS' })"
          >← Précédent</Button
        >
        <span class="exchange-count muted" role="status">
          <template v-if="current >= 0">{{ current + 1 }} / {{ exchangeCount }}</template>
          <template v-else>{{ exchangeCount }} échanges</template>
        </span>
        <Button
          class="btn"
          aria-label="Étape suivante"
          :disabled="current >= exchangeCount - 1"
          @click="actor.send({ type: 'NEXT' })"
          >Suivant →</Button
        >
      </div>
      <div class="hud__btns" role="group" aria-label="Lecture du diagramme">
        <Button
          class="btn overview-button"
          aria-label="Vue d’ensemble"
          title="Effacer le surlignage et retrouver la vue d’ensemble"
          :disabled="current < 0"
          @click="reset"
          >↺</Button
        >
        <Button class="btn play-button" :class="{ on: paused }" @click="togglePlayback">{{
          actionLabel
        }}</Button>
      </div>
    </div>
    <div class="zone-grid zone-headings">
      <div
        v-for="({ zone, label, columns }, index) in zones"
        :key="index"
        class="zone-heading"
        :class="zone"
        :style="{ gridColumn: 'span ' + columns }"
      >
        {{ label }}
      </div>
    </div>
    <div class="participants">
      <div
        v-for="participant in participants"
        :key="participant.key"
        class="participant"
        :class="participant.zone"
      >
        <img :src="participant.model" alt="" width="58" height="48" />
        <span>{{ participant.label }}</span>
      </div>
    </div>

    <Collapsible v-model:open="authenticationOpen" class="timeline-body">
      <div class="zone-grid zone-tracks" aria-hidden="true">
        <div
          v-for="({ zone, columns }, index) in zones"
          :key="index"
          class="zone-track"
          :class="zone"
          :style="{ gridColumn: 'span ' + columns }"
        ></div>
      </div>
      <CollapsibleTrigger v-if="scenario.authentication" class="authentication-trigger">
        Authentification initiale
        <span class="authentication-chevron" aria-hidden="true">▸</span>
      </CollapsibleTrigger>
      <component
        :is="group.kind === 'authentication' ? CollapsiblePanel : 'div'"
        v-for="group in groups"
        :key="group.kind"
      >
        <ol class="timeline" role="list" :aria-label="group.label">
          <li
            v-for="row in group.rows"
            :key="row.index"
            class="exchange"
            :class="[
              row.tone,
              {
                'is-active': row.index === current && (group.kind === 'main' || authenticationOpen),
              },
            ]"
            :aria-current="
              row.index === current && (group.kind === 'main' || authenticationOpen)
                ? 'step'
                : undefined
            "
          >
            <div v-if="row.section" class="exchange-section">{{ row.section }}</div>
            <span class="exchange__number" aria-hidden="true">{{ row.index + 1 }}</span>
            <div class="exchange__lanes">
              <div class="message" :style="row.placement">
                <div class="message__header">
                  <span class="visually-hidden">
                    {{
                      row.fromColumn === row.toColumn
                        ? row.from.label
                        : `${row.from.label} vers ${row.to.label}`
                    }}
                  </span>
                  <img
                    v-if="row.illustration"
                    :src="row.illustration"
                    alt=""
                    width="18"
                    height="15"
                  />
                  <span class="message__label">{{ row.label }}</span>
                </div>
                <svg
                  v-if="row.fromColumn === row.toColumn"
                  aria-hidden="true"
                  class="loop"
                  :class="{ 'loop--end': row.fromColumn === participants.length }"
                  width="26"
                  height="19"
                  viewBox="0 0 26 19"
                  fill="none"
                >
                  <path d="M1 3h18q4 0 4 4v4q0 4-4 4H2m0 0 5-4m-5 4 5 3" />
                </svg>
                <div
                  v-else
                  class="arrow"
                  :class="{ 'arrow--left': row.fromColumn > row.toColumn }"
                  aria-hidden="true"
                ></div>
              </div>
              <div v-if="row.notes.length" class="notes">
                <div
                  v-for="{ participant, lines, gridColumn } in row.notes"
                  :key="participant.key"
                  class="note"
                  :style="{ gridColumn, '--note-accent': participant.color }"
                >
                  <strong>{{ participant.label }}</strong>
                  <span>{{ lines.join(' · ') }}</span>
                </div>
              </div>
            </div>
          </li>
        </ol>
      </component>
    </Collapsible>

    <div class="sequence-result" :class="attempt.outcome[1]">
      <strong>Résultat</strong>
      <span>{{ attempt.outcome[0] }}</span>
    </div>
  </div>
</template>

<style scoped>
.sequence {
  --gutter: 2rem;
  --lane-size: calc(100% / var(--participants));
  --rail: #cad3e2;
  min-width: 0;
  color: #23304a;
}
.sequence-context {
  margin-bottom: 5px;
}
.sequence-context__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.initial-trigger {
  margin-left: auto;
}
.initial-states {
  display: grid;
  gap: 6px;
  margin: 6px 0 0;
  padding: 8px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--raised);
  color: var(--text);
  font-size: 0.8rem;
}
.initial-states dt {
  font-weight: 800;
}
.initial-states dd {
  margin: 0;
}
.playback {
  position: sticky;
  z-index: 1;
  top: var(--head-h, 56px);
  align-items: center;
  margin-bottom: 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
  background: #fafafb;
}
.exchange-controls {
  align-items: center;
}
.exchange-count {
  min-width: 5.2rem;
  text-align: center;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
.hud__btns {
  flex-wrap: wrap;
}
.overview-button {
  min-width: 32px;
  padding-inline: 8px;
}
.play-button {
  min-width: 112px;
}
.zone-grid,
.participants {
  display: grid;
  grid-template-columns: repeat(var(--participants), minmax(0, 1fr));
  margin-left: var(--gutter);
}
.client {
  --zone-surface: #eff3fe;
  --zone-heading: #e0e8fc;
  --zone-ink: #304577;
}
.external {
  --zone-surface: #fcf0f3;
  --zone-heading: #f4e0e7;
  --zone-ink: #75364f;
}
.server {
  --zone-surface: #eef5f2;
  --zone-heading: #dcece4;
  --zone-ink: #285346;
}
.identity {
  --zone-surface: #f5effa;
  --zone-heading: #eee1f7;
  --zone-ink: #5b3b73;
}
.delivery {
  --zone-surface: #faf2e7;
  --zone-heading: #f3e5ce;
  --zone-ink: #684927;
}
.zone-heading {
  padding: 4px 3px;
  border-radius: 6px 6px 0 0;
  background: var(--zone-heading);
  color: var(--zone-ink);
  font-size: 0.73rem;
  font-weight: 850;
  text-align: center;
  overflow-wrap: anywhere;
}
.zone-heading + .zone-heading,
.zone-track + .zone-track {
  border-inline-start: 1px solid #9faec4;
}
.participant {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 4px;
  padding: 6px 3px 10px;
  background: var(--zone-surface);
  text-align: center;
  font-size: 0.78rem;
  font-weight: 850;
  line-height: 1.15;
  overflow-wrap: anywhere;
}
.participant.external + .participant.client,
.participant.client + .participant.server,
.participant.client + .participant.identity,
.participant.server + .participant.identity,
.participant.server + .participant.delivery {
  border-inline-start: 1px solid #9faec4;
}
.participant img {
  width: min(100%, 58px);
  height: 48px;
  object-fit: contain;
}
.timeline-body {
  position: relative;
}
.authentication-trigger {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  border: 0;
  padding-inline-start: calc(var(--gutter) + 8px);
  text-align: start;
  cursor: pointer;
}
.authentication-trigger:hover {
  background: var(--hover);
}
.authentication-trigger:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}
.authentication-trigger[data-open] .authentication-chevron {
  transform: rotate(90deg);
}
.zone-tracks {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.zone-track {
  background: var(--zone-surface);
}
.timeline {
  position: relative;
  margin: 0;
  padding: 4px 0 12px;
  list-style: none;
  border-top: 1px solid #e8ecf3;
}
.timeline::before {
  position: absolute;
  inset: 0 0 0 var(--gutter);
  pointer-events: none;
  background: linear-gradient(
      90deg,
      transparent calc(50% - 0.5px),
      var(--rail) 0 calc(50% + 0.5px),
      transparent 0
    )
    0 0 / var(--lane-size) 100%;
  content: '';
}
.exchange {
  --signal: #475b81;
  position: relative;
  display: grid;
  grid-template-columns: var(--gutter) minmax(0, 1fr);
  padding-block: 9px;
  scroll-margin-top: calc(var(--head-h, 56px) + 108px);
}
.exchange.is-active {
  background: #cdd9f354;
  box-shadow: inset 3px 0 var(--signal);
}
.exchange-section {
  grid-column: 2 / -1;
  margin-bottom: 8px;
}
.exchange-section,
.authentication-trigger {
  padding-block: 5px;
  padding-inline-end: 8px;
  border-block: 1px solid var(--line);
  background: #fafafb;
  color: var(--text);
  font-size: 0.79rem;
  font-weight: 800;
}
.exchange-section {
  padding-inline-start: 8px;
}
.exchange.is-active .message__label {
  color: var(--signal);
}
.exchange.bad {
  --signal: #a42543;
}
.exchange.good {
  --signal: #286e57;
}
.exchange__number {
  justify-self: center;
  margin-top: 2px;
  color: #53617b;
  font: 700 0.73rem/1.5 var(--mono);
  font-variant-numeric: tabular-nums;
}
.exchange__lanes {
  display: grid;
  grid-template-columns: repeat(var(--participants), minmax(0, 1fr));
}
.message {
  min-width: 0;
  padding-bottom: 4px;
}
.message__header {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: fit-content;
  max-width: 100%;
  box-sizing: border-box;
  margin: 0 auto 5px;
  padding: 1px 5px;
  background: #f9fafd;
}
.message__header img {
  flex: none;
  object-fit: contain;
}
.message__label {
  color: #283550;
  font: 600 0.79rem/1.45 var(--mono);
  text-align: center;
  overflow-wrap: anywhere;
}
.bad .message__label {
  color: var(--signal);
}
.arrow {
  position: relative;
  height: 2px;
  margin: 0 var(--inset);
  background: var(--signal);
}
.arrow::after {
  position: absolute;
  top: -3px;
  right: 0;
  width: 0;
  height: 0;
  border-block: 4px solid transparent;
  border-left: 7px solid var(--signal);
  content: '';
}
.arrow--left::after {
  right: auto;
  left: 0;
  transform: rotate(180deg);
}
.is-active .arrow::before {
  position: absolute;
  z-index: 1;
  top: 50%;
  inset-inline-start: 0;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--signal);
  transform: translate(-50%, -50%);
  animation: sequence-packet 1.4s linear both;
  animation-play-state: paused;
  content: '';
}
.is-active .arrow--left::before {
  animation-direction: reverse;
}
.is-playing .is-active .arrow::before {
  animation-play-state: running;
}
@keyframes sequence-packet {
  to {
    inset-inline-start: 100%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .is-active .arrow::before {
    animation: none;
  }
}
.loop {
  position: relative;
  display: block;
  margin-left: 50%;
  color: var(--signal);
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.loop--end {
  translate: -100% 0;
  transform: scaleX(-1);
}
.notes {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(var(--participants), minmax(0, 1fr));
  row-gap: 5px;
  padding-top: 6px;
}
.note {
  justify-self: start;
  align-self: start;
  min-width: 0;
  margin-inline: 5px;
  padding: 3px 7px;
  border-inline-start: 3px solid var(--note-accent);
  border-radius: 0 5px 5px 0;
  background: #eff2f8;
  color: #40506a;
  font-size: 0.77rem;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.note strong {
  margin-inline-end: 6px;
  color: #263650;
  font-weight: 800;
}
.sequence-result {
  display: flex;
  flex-wrap: wrap;
  gap: 0 8px;
  padding: 8px 12px;
  border-radius: 8px;
  background: #eef1f7;
  color: #243650;
  font-size: 0.83rem;
}
.sequence-result.good {
  background: #e8f4ed;
  color: #234e40;
}
.sequence-result.bad {
  background: #faeaf0;
  color: #7e2542;
}
.sequence-result.warn {
  background: #faf0db;
  color: #613f17;
}
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
