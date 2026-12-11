<script setup lang="ts">
/*
 * Page d'un simulateur Kafka, dans la charte des leçons : bandeau collant avec le fil d'Ariane
 * et les deux simulateurs, carte principale (titre, scénarios, scène, journal) et réglages à droite.
 */
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { NuxtLink } from '#components';
import { Button } from '@ui-sdk/vue/button';
import {
  Resizable,
  ResizablePanel,
  ResizableHandle,
  createResizableController,
} from '@ui-sdk/vue/resizable';
import { useShortcut } from '@ui-sdk/vue/shortcuts';
import type { SimEvent, SimSeverity } from '../../utils/kafka-sim/types';

defineProps<{
  tab: 'flux' | 'cluster';
  titre: string;
  resume: string;
  presets: readonly { readonly id: string; readonly label: string; readonly description: string }[];
  preset: string;
  events: readonly SimEvent[];
}>();
const emit = defineEmits<{
  (e: 'preset', id: string): void;
  (e: 'share'): void;
}>();

const panelController = createResizableController();
const panelOpen = ref(true);
const mobile = ref(false);
const PANEL_ID = 'kafka-sim-settings';
const STORAGE_KEY = 'kafka-sim-panel';
function togglePanel(): void {
  if (mobile.value) panelOpen.value = !panelOpen.value;
  else if (panelController.isCollapsed(PANEL_ID)) panelController.expand(PANEL_ID);
  else panelController.collapse(PANEL_ID);
}
function onLayoutChange(): void {
  panelOpen.value = !panelController.isCollapsed(PANEL_ID);
}
function saveLayout(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(panelController.getLayout()));
  } catch {
    // Le panneau reste utilisable lorsque le stockage est indisponible.
  }
}
let media: MediaQueryList | null = null;
function onMediaChange(event: MediaQueryListEvent): void {
  mobile.value = event.matches;
  if (mobile.value) {
    panelController.expand(PANEL_ID);
    panelOpen.value = true;
  } else onLayoutChange();
}
onMounted(() => {
  media = matchMedia('(max-width: 1050px)');
  mobile.value = media.matches;
  media.addEventListener('change', onMediaChange);
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (
      Array.isArray(stored) &&
      stored.length === 2 &&
      stored.every(
        (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100,
      )
    ) {
      const layout = stored.filter((n: unknown): n is number => typeof n === 'number');
      if (Math.abs(layout.reduce((sum, n) => sum + n, 0) - 100) < 0.1)
        panelController.setLayout(layout);
    }
  } catch {
    // Une préférence invalide conserve les dimensions par défaut.
  }
  if (mobile.value) {
    panelController.expand(PANEL_ID);
    panelOpen.value = true;
  }
});
onBeforeUnmount(() => media?.removeEventListener('change', onMediaChange));
useShortcut('g shift+g', togglePanel, { description: 'Replier ou déplier les réglages' });

const copied = ref(false);
function share(): void {
  emit('share');
  copied.value = true;
  window.setTimeout(() => {
    copied.value = false;
  }, 1800);
}
const TONE: Record<SimSeverity, string> = { info: '', good: 'good', warn: 'warn', bad: 'bad' };
const time = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
</script>

<template>
  <div class="ksim">
    <header class="ksim-head">
      <NuxtLink to="/kafka" class="logo" title="Formation Kafka" aria-label="Formation Kafka"
        >K</NuxtLink
      >
      <div class="ksim-brand">
        <NuxtLink to="/kafka" class="ksim-brand__link">Formation Kafka</NuxtLink>
        <span class="ksim-brand__subtitle">Simulateurs interactifs</span>
      </div>
      <nav class="ksim-tabs" aria-label="Simulateurs">
        <NuxtLink
          to="/kafka/simulateur/flux"
          :class="{ on: tab === 'flux' }"
          :aria-current="tab === 'flux' ? 'page' : undefined"
          >Flux des messages</NuxtLink
        >
        <NuxtLink
          to="/kafka/simulateur/cluster"
          :class="{ on: tab === 'cluster' }"
          :aria-current="tab === 'cluster' ? 'page' : undefined"
          >Cluster & réplication</NuxtLink
        >
      </nav>
      <Button
        class="icon-btn"
        :aria-label="panelOpen ? 'Replier les réglages' : 'Déplier les réglages'"
        :aria-expanded="panelOpen"
        :aria-controls="PANEL_ID"
        title="Réglages (G)"
        @click="togglePanel"
      >
        <span class="panel-icon panel-icon--right" aria-hidden="true"></span>
      </Button>
    </header>

    <Resizable
      class="ksim-body"
      :controller="panelController"
      :disabled="mobile"
      @layout-change="onLayoutChange"
      @layout-commit="saveLayout"
    >
      <ResizablePanel id="kafka-sim-main" class="ksim-content" min-size="420px">
        <main class="main card ksim-main">
          <div class="titlerow">
            <h1>{{ titre }}</h1>
          </div>
          <p class="resume">{{ resume }}</p>

          <div class="ksim-presets" role="group" aria-label="Scénarios">
            <span class="ksim-presets__t">Scénarios</span>
            <Button
              v-for="p in presets"
              :key="p.id"
              class="btn"
              :class="{ on: preset === p.id }"
              :title="p.description"
              @click="emit('preset', p.id)"
              >{{ p.label }}</Button
            >
            <Button
              class="btn ksim-share"
              title="Copier l'adresse de cette configuration"
              @click="share"
            >
              {{ copied ? '✓ Lien copié' : '🔗 Partager la configuration' }}
            </Button>
          </div>

          <slot name="stage" />

          <section class="ksim-journal" aria-label="Journal de la simulation">
            <div class="side__t">Journal</div>
            <p v-if="!events.length" class="muted">
              Les événements de la simulation s'afficheront ici.
            </p>
            <TransitionGroup name="ksim-ev" tag="ol" class="ksim-journal__list">
              <li v-for="e in events" :key="e.id" class="ksim-ev" :class="TONE[e.severity]">
                <span class="ksim-ev__t">{{ time(e.timeMs) }}</span>
                <div>
                  <b>{{ e.title }}</b>
                  <p v-if="e.detail" class="ksim-ev__d">{{ e.detail }}</p>
                </div>
              </li>
            </TransitionGroup>
          </section>
        </main>
      </ResizablePanel>
      <ResizableHandle
        class="ksim-rail"
        aria-label="Redimensionner les réglages"
        title="Glisser pour redimensionner · Entrée ou double-clic pour replier"
      />
      <ResizablePanel
        :id="PANEL_ID"
        class="ksim-settings"
        default-size="400px"
        min-size="300px"
        max-size="640px"
        collapsible
        :inert="mobile && !panelOpen ? true : undefined"
        :data-mobile-closed="mobile && !panelOpen ? '' : undefined"
      >
        <aside class="ksim-panel" aria-label="Réglages">
          <slot name="panel" />
        </aside>
      </ResizablePanel>
    </Resizable>
  </div>
</template>

<style scoped>
.ksim {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100dvh;
  overflow: hidden;
}
.ksim-head {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 10px 24px;
  border-bottom: 1px solid var(--line);
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(8px);
}
.ksim-head .logo {
  flex: none;
  text-decoration: none;
}
.ksim-brand {
  display: grid;
  gap: 2px;
}
.ksim-brand__link {
  color: var(--text);
  font-size: 14px;
  font-weight: 800;
  text-decoration: none;
}
.ksim-brand__link:hover {
  text-decoration: underline;
}
.ksim-brand__subtitle {
  color: var(--muted);
  font-size: 12px;
}
.ksim-tabs {
  display: flex;
  gap: 4px;
  margin-inline-start: auto;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--raised);
}
.ksim-tabs a {
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 700;
  color: var(--muted);
  text-decoration: none;
  text-align: center;
}
.ksim-tabs a:hover {
  background: var(--hover);
  color: var(--text);
}
.ksim-tabs a.on {
  background: var(--grad-red);
  color: #fff;
}
.ksim-head a:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 3px;
}
.ksim-body {
  min-height: 0;
  height: 100%;
  width: 100%;
}
.ksim-content {
  min-height: 0;
  overscroll-behavior-y: contain;
  overflow: auto;
  scrollbar-width: thin;
  padding: 16px 20px;
}
.ksim-settings {
  min-height: 0;
  overscroll-behavior-y: contain;
  overflow: hidden auto;
  scrollbar-width: thin;
  background: var(--card);
  border-left: 1px solid var(--line);
}
.ksim-settings[data-collapsed] {
  border-left: 0;
}
.ksim-panel {
  min-width: 0;
}
.ksim-rail {
  position: relative;
  width: 1px;
  z-index: 25;
}
.ksim-rail::after {
  content: '';
  position: absolute;
  inset: 0 -1px;
  background: transparent;
}
.ksim-rail[data-hovering]::after,
.ksim-rail[data-dragging]::after,
.ksim-rail:focus-visible::after {
  background: var(--red);
}
.ksim-rail:focus-visible {
  outline: 2px solid var(--red);
}
.ksim-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0 0 12px;
}
.ksim-presets__t {
  font-size: 12px;
  font-weight: 800;
  color: var(--muted);
  margin-right: 4px;
}
.ksim-share {
  margin-inline-start: auto;
}
.ksim-journal {
  margin-top: 14px;
}
.ksim-journal .side__t {
  padding: 0 0 8px;
}
.ksim-journal__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 6px;
  max-height: 320px;
  overflow: auto;
  scrollbar-width: thin;
}
.ksim-ev {
  display: grid;
  grid-template-columns: 56px 1fr;
  gap: 10px;
  padding: 7px 12px;
  border: 1px solid var(--line);
  border-left: 4px solid var(--line-strong);
  border-radius: 10px;
  background: var(--raised);
  font-size: 13px;
  line-height: 1.4;
}
.ksim-ev.good {
  border-left-color: var(--good);
}
.ksim-ev.warn {
  border-left-color: var(--warn);
}
.ksim-ev.bad {
  border-left-color: var(--bad);
}
.ksim-ev__t {
  color: var(--muted);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  padding-top: 1px;
}
.ksim-ev__d {
  margin: 2px 0 0;
  color: var(--muted);
}
.ksim-ev-enter-active {
  transition:
    opacity 0.3s,
    transform 0.4s var(--spring);
}
.ksim-ev-enter-from {
  opacity: 0;
  transform: translateY(-6px);
}
.ksim-ev-leave-active {
  display: none;
}
@media (width <= 1050px) {
  .ksim {
    display: block;
    height: auto;
    overflow: visible;
  }
  .ksim-body {
    display: block !important;
    height: auto;
  }
  .ksim-content,
  .ksim-settings {
    flex: none !important;
    width: auto !important;
    min-width: 0 !important;
    overflow: visible;
  }
  .ksim-content {
    padding: 12px;
  }
  .ksim-settings {
    margin: 0 12px 12px;
    border: 1px solid var(--line);
    border-radius: 16px;
  }
  .ksim-settings[data-mobile-closed],
  .ksim-rail {
    display: none;
  }
}
@media (width <= 760px) {
  .ksim-head {
    flex-wrap: wrap;
    padding: 12px;
  }
  .ksim-head > .icon-btn {
    margin-inline-start: auto;
  }
  .ksim-tabs {
    order: 1;
    width: 100%;
    margin-inline-start: 0;
  }
  .ksim-tabs a {
    flex: 1;
    padding-inline: 8px;
  }
}
</style>

<style>
/* ---------- réglages des simulateurs (parties UI SDK) ---------- */
.ksim-panel {
  padding: 14px 16px 18px;
}
.ksim-panel .sim-section + .sim-section {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.ksim-panel .sim-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.ksim-panel .sim-section__t {
  margin: 0;
  font-size: 14px;
  font-weight: 800;
}
.sim-field {
  display: grid;
  gap: 6px;
  margin: 0 0 14px;
}
.sim-field__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.sim-field__label {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text);
}
.sim-field__label code {
  margin-left: 4px;
  font-size: 11px;
  font-weight: 600;
}
.sim-field__value {
  font-size: 12.5px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.sim-field__help {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.45;
  color: var(--muted);
}
.sim-seg {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-wrap: wrap;
  padding: 3px;
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  background: var(--raised);
}
.sim-seg__ind {
  position: absolute;
  z-index: -1;
  top: var(--segmented-control-indicator-top);
  left: var(--segmented-control-indicator-left);
  width: var(--segmented-control-indicator-width);
  height: var(--segmented-control-indicator-height);
  border-radius: 9px;
  background: var(--grad-red);
  transition-property: top, left, width, height;
  transition-duration: 200ms;
}
.sim-seg__ind:not([data-visible]) {
  visibility: hidden;
}
.sim-seg__ind[data-activation-direction='none'] {
  transition: none;
}
.sim-seg__item {
  flex: 1 1 auto;
  border: 0;
  background: none;
  padding: 5px 9px;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text);
  cursor: pointer;
  white-space: nowrap;
}
.sim-seg__item:hover:not([data-checked]) {
  background: var(--hover);
}
.sim-seg__item[data-checked] {
  color: #fff;
}
.sim-seg__item:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 1px;
}
.sim-slider__control {
  display: flex;
  align-items: center;
  height: 20px;
  cursor: pointer;
  touch-action: none;
}
.sim-slider__track {
  position: relative;
  width: 100%;
  height: 6px;
  border-radius: 99px;
  background: var(--hover);
}
.sim-slider__ind {
  height: 100%;
  border-radius: 99px;
  background: var(--grad-red);
}
.sim-slider__thumb {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid var(--red);
  box-shadow: 0 1px 4px rgba(18, 18, 18, 0.2);
}
.sim-slider__thumb:has(:focus-visible) {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}
.sim-switch {
  position: relative;
  flex: none;
  width: 36px;
  height: 20px;
  padding: 2px;
  border: 0;
  border-radius: 99px;
  background: var(--line-strong);
  cursor: pointer;
  transition: background 0.2s;
}
.sim-switch[data-checked] {
  background: var(--red);
}
.sim-switch:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}
.sim-switch__thumb {
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(18, 18, 18, 0.25);
  transition: translate 0.2s var(--out);
}
.sim-switch__thumb[data-checked] {
  translate: 16px 0;
}
.sim-note {
  margin: 0 0 12px;
  padding: 8px 10px;
  border-radius: 10px;
  border-left: 4px solid var(--warn);
  background: rgba(217, 138, 26, 0.08);
  font-size: 12px;
  line-height: 1.45;
}
.sim-tabs-list {
  display: flex;
  gap: 4px;
  margin: 0 0 14px;
  border-bottom: 1px solid var(--line);
}
.sim-tab {
  border: 0;
  background: none;
  padding: 8px 10px;
  margin-bottom: -1px;
  border-bottom: 2px solid transparent;
  font-size: 13px;
  font-weight: 800;
  color: var(--muted);
  cursor: pointer;
}
.sim-tab[data-selected] {
  color: var(--text);
  border-bottom-color: var(--red);
}
.sim-tab:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: -2px;
}
.sim-group {
  margin: 0 0 12px;
  padding: 10px 12px 2px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #fafafb;
}
.sim-group__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.sim-group__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.5px solid var(--ink);
}
.sim-group__name {
  font-weight: 800;
  font-size: 13px;
}
.sim-group__rm {
  margin-inline-start: auto;
}
.sim-stepper {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sim-stepper .btn {
  padding: 3px 11px;
}
.sim-manual {
  display: flex;
  gap: 6px;
}
.sim-manual input {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--line-strong);
  border-radius: 25px;
  padding: 6px 12px;
  font: inherit;
  font-size: 12.5px;
  background: #fff;
}
.sim-manual input:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 1px;
}
</style>
