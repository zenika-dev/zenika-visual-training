<script setup lang="ts">
/*
 * La scène d'un simulateur : même carte que les leçons (SceneStage) — métriques, SVG isométrique,
 * légende, contrôles, caméra, vitesse — et les fiches du glossaire Kafka au clic.
 * `start` pose la simulation dans le monde ; « Rejouer » la relance avec la configuration courante.
 * Le moteur ne tourne que dans le navigateur : au pré-rendu, la carte est vide mais a sa taille finale.
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { NuxtLink } from '#components';
import { Button } from '@ui-sdk/vue/button';
import { World } from '@zenika-visual-training/engine/world';
import type { Control, WorldUi } from '@zenika-visual-training/engine/types';
import glossaire from '~~/formations/kafka/glossaire';
import type { Fiche } from '../../utils/glossary';

const props = defineProps<{
  start: (w: World) => void;
  hint: string;
}>();

const svg = ref<SVGSVGElement | null>(null);
const stage = ref<HTMLElement | null>(null);
const world = shallowRef<World | null>(null);
const ui = ref<WorldUi>({ metrics: [], controls: [], legend: null, tick: 0 });
const paused = ref(false);
const speed = ref(1);
const dragging = ref(false);
const showHint = ref(true);
const SPEEDS = [0.25, 0.5, 1, 2, 4] as const;

let drag: {
  id: number;
  x: number;
  y: number;
  x0: number;
  y0: number;
  info: string | null;
  pick: string | null;
} | null = null;

/* ---- fiches du glossaire ---- */
const fiche = shallowRef<{ f: Fiche; x: number; y: number } | null>(null);
const FICHE_W = 280;
const ficheLink = computed(() => {
  const slug = fiche.value?.f.lecon;
  return slug ? `/kafka/${slug}/1` : null;
});
function openFiche(key: string, clientX: number, clientY: number): void {
  const f = glossaire.fiche(key);
  const box = stage.value?.getBoundingClientRect();
  if (!f || !box) return;
  const x = Math.min(Math.max(clientX - box.left - FICHE_W / 2, 8), box.width - FICHE_W - 8);
  const below = clientY - box.top < box.height / 2;
  fiche.value = { f, x, y: below ? clientY - box.top + 14 : clientY - box.top - 14 };
}
function closeFiche(): void {
  fiche.value = null;
}
function closeOnEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape' && fiche.value) closeFiche();
}

/* ---- simulation ---- */
function replay(): void {
  const w = world.value;
  if (!w) return;
  closeFiche();
  w.reset();
  props.start(w);
  w.resetCamera();
}
function togglePause(): void {
  paused.value = !paused.value;
  world.value?.setPaused(paused.value);
}
function setSpeed(k: number): void {
  speed.value = k;
  world.value?.setSpeed(k);
}
function click(c: Control): void {
  const w = world.value;
  if (!w) return;
  c.fn(w);
  w.refresh();
}
const isOn = (c: Control, _tick: number): boolean => c.on?.() ?? false;

/* ---- caméra : glisser, molette, flèches ---- */
function startPan(event: PointerEvent): void {
  if (event.button !== 0 || !svg.value) return;
  const target = event.target instanceof Element ? event.target : null;
  const info = target?.closest<SVGElement>('[data-info]')?.dataset['info'] ?? null;
  const pick = target?.closest<SVGElement>('[data-pick]')?.dataset['pick'] ?? null;
  closeFiche();
  svg.value.focus();
  svg.value.setPointerCapture(event.pointerId);
  const { clientX: x, clientY: y } = event;
  drag = { id: event.pointerId, x, y, x0: x, y0: y, info, pick };
  dragging.value = true;
}
function movePan(event: PointerEvent): void {
  if (drag?.id !== event.pointerId) return;
  world.value?.panBy(event.clientX - drag.x, event.clientY - drag.y);
  drag.x = event.clientX;
  drag.y = event.clientY;
}
function stopPan(event: PointerEvent): void {
  if (drag?.id !== event.pointerId) return;
  const { x, y, x0, y0, info, pick } = drag;
  drag = null;
  dragging.value = false;
  if (Math.hypot(x - x0, y - y0) >= 5) return;
  // un clic sans glissement : d'abord l'action de la simulation, sinon la fiche
  if (pick && world.value?.pick(pick)) {
    showHint.value = false;
    return;
  }
  if (info) openFiche(info, x, y);
}
function wheelZoom(event: WheelEvent): void {
  const w = world.value;
  if (!w || event.deltaY === 0) return;
  event.preventDefault();
  const units = event.deltaMode;
  const pixelsPerUnit =
    units === WheelEvent.DOM_DELTA_LINE
      ? 16
      : units === WheelEvent.DOM_DELTA_PAGE
        ? (svg.value?.clientHeight ?? 360)
        : 1;
  const delta = Math.max(-120, Math.min(120, event.deltaY * pixelsPerUnit));
  w.zoomBy(Math.exp(-delta / 300), event.clientX, event.clientY);
}
const panKeys = new Map([
  ['ArrowLeft', [32, 0]],
  ['ArrowRight', [-32, 0]],
  ['ArrowUp', [0, 32]],
  ['ArrowDown', [0, -32]],
] as const);
function panFromKeyboard(event: KeyboardEvent): void {
  for (const [key, [x, y]] of panKeys) {
    if (event.key !== key) continue;
    event.preventDefault();
    event.stopPropagation();
    world.value?.panBy(x, y);
    break;
  }
}

defineExpose({ replay, togglePause, world });

onMounted(() => {
  if (!svg.value) return;
  const w = new World(svg.value);
  w.packetStyle = 'requests';
  w.setInfoResolver((spec) => glossaire.resolve(spec));
  w.setPaused(false);
  w.setSpeed(1);
  world.value = w;
  ui.value = w.ui;
  window.addEventListener('keydown', closeOnEscape);
  replay();
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', closeOnEscape);
  world.value?.destroy();
  world.value = null;
});
</script>

<template>
  <section class="stage-card">
    <div class="hud">
      <dl class="metrics">
        <div v-for="m in ui.metrics" :key="m.key" class="metric" :class="m.tone">
          <dt class="metric__l">{{ m.label }}</dt>
          <dd class="metric__v">{{ m.value }}</dd>
        </div>
      </dl>
      <div class="hud__btns">
        <Button class="btn" title="Relancer avec la configuration courante" @click="replay"
          >↺ Rejouer</Button
        >
        <Button
          class="btn pause-toggle"
          :class="{ on: paused }"
          :title="paused ? 'Reprendre' : 'Pause'"
          :aria-label="paused ? 'Reprendre' : 'Pause'"
          @click="togglePause"
        >
          <span :class="{ 'pause-toggle__visible': !paused }" aria-hidden="true">❚❚ Pause</span>
          <span :class="{ 'pause-toggle__visible': paused }" aria-hidden="true">▶ Reprendre</span>
        </Button>
      </div>
    </div>
    <div ref="stage" class="stage ksim-stage">
      <svg
        ref="svg"
        class="world"
        :class="{ paused, dragging }"
        preserveAspectRatio="xMidYMid meet"
        tabindex="0"
        aria-label="Grille de la simulation. Utiliser les flèches pour déplacer la vue."
        @pointerdown="startPan"
        @pointermove="movePan"
        @pointerup="stopPan"
        @pointercancel="stopPan"
        @lostpointercapture="stopPan"
        @wheel="wheelZoom"
        @keydown="panFromKeyboard"
      ></svg>
      <aside
        v-if="fiche"
        class="fiche"
        :class="{ 'fiche--up': fiche.y > (stage?.clientHeight ?? 0) / 2 }"
        :style="{ left: fiche.x + 'px', top: fiche.y + 'px', width: FICHE_W + 'px' }"
        role="dialog"
        :aria-label="fiche.f.titre"
      >
        <header class="fiche__head">
          <strong>{{ fiche.f.titre }}</strong>
          <button class="fiche__close" type="button" aria-label="Fermer" @click="closeFiche">
            ×
          </button>
        </header>
        <p class="fiche__text" v-html="fiche.f.html"></p>
        <NuxtLink v-if="ficheLink" class="fiche__more" :to="ficheLink">Voir la leçon →</NuxtLink>
      </aside>
      <p v-if="showHint && !fiche" class="stage-hint">{{ hint }}</p>
    </div>
    <div class="stage-foot">
      <div class="legend">
        <span v-for="[c, l, shape] in ui.legend || []" :key="l"
          ><i :class="shape" :style="{ background: c }"></i>{{ l }}</span
        >
      </div>
      <TransitionGroup name="ctl" tag="div" class="controls">
        <Button
          v-for="c in ui.controls"
          :key="c.label"
          class="ctl"
          :class="{ danger: c.danger, on: isOn(c, ui.tick) }"
          :aria-pressed="c.on ? isOn(c, ui.tick) : undefined"
          @click="click(c)"
        >
          {{ c.label }}
        </Button>
      </TransitionGroup>
      <div class="speed" role="group" aria-label="Caméra de la simulation">
        <Button aria-label="Dézoomer" title="Dézoomer" @click="world?.zoomBy(1 / 1.25)">−</Button>
        <Button aria-label="Zoomer" title="Zoomer" @click="world?.zoomBy(1.25)">+</Button>
        <Button @click="world?.resetCamera()">Recentrer</Button>
      </div>
      <div class="speed" role="group" aria-label="Vitesse de la simulation">
        <Button v-for="k in SPEEDS" :key="k" :class="{ on: speed === k }" @click="setSpeed(k)">
          ×{{ k }}
        </Button>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Les deux libellés réservent leur place pour conserver la même largeur dans les deux états. */
.pause-toggle {
  display: inline-grid;
  white-space: nowrap;
}
.pause-toggle > span {
  grid-area: 1 / 1;
  visibility: hidden;
}
.pause-toggle > .pause-toggle__visible {
  visibility: visible;
}

/* plus de hauteur que dans une leçon : il n'y a pas de guide à côté de la scène */
.ksim-stage {
  height: clamp(420px, 64vh, 760px);
}
</style>
