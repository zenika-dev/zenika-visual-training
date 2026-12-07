<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button';
/*
 * La scène animée : métriques, SVG isométrique, contrôles, vitesse.
 * Le moteur ne tourne que dans le navigateur : au pré-rendu, la carte est vide mais a sa taille finale.
 */
import { ref, shallowRef, onMounted, onBeforeUnmount, watch } from 'vue';
import { World } from '@zenika-visual-training/engine/world';
import type { Control, SceneDef, StageApi, WorldUi } from '@zenika-visual-training/engine/types';
import type { Lesson, Step } from '../utils/course';
import { useCourse } from '../composables/useCourse';

const props = defineProps<{ lesson: Lesson; step: Step }>();
const course = useCourse();

const svg = ref<SVGSVGElement | null>(null);
const world = shallowRef<World | null>(null);
const ui = ref<WorldUi>({ metrics: [], controls: [], legend: null, tick: 0 });
const paused = ref(false);
const speed = ref(1);
const dragging = ref(false);
let drag: { id: number; x: number; y: number } | null = null;
const SPEEDS = [0.5, 1, 2] as const;
const current = shallowRef<SceneDef | undefined>(undefined);
const scene = (): SceneDef | undefined => current.value;

/** Charge le module de scène de la leçon s'il a changé, puis joue l'étape. */
async function load(): Promise<void> {
  const name = props.lesson.scene;
  const def = await course.loadScene(name);
  if (name !== props.lesson.scene) return; // une navigation plus récente a pris le relais
  current.value = def;
  run();
}

function run(): void {
  const w = world.value;
  if (!w) return;
  w.reset();
  const fn = scene()?.steps[props.step.id];
  if (fn) fn(w);
  else {
    w.scene([]);
    if (import.meta.env.DEV)
      console.warn(`Aucune scène pour ${props.lesson.slug} / ${props.step.id}`);
  }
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
function startPan(event: PointerEvent): void {
  if (event.button !== 0 || drag || !svg.value) return;
  svg.value.focus();
  svg.value.setPointerCapture(event.pointerId);
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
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
  drag = null;
  dragging.value = false;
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
function click(c: Control): void {
  const w = world.value;
  if (!w) return;
  c.fn(w);
  w.refresh();
}
const isOn = (c: Control, _tick: number): boolean => c.on?.() ?? false;
defineExpose<StageApi>({ replay: run, togglePause });

const reportLoadError = (e: unknown): void => {
  console.error(`Scène introuvable pour ${props.lesson.slug}`, e);
};

onMounted(() => {
  if (!svg.value) return;
  world.value = new World(svg.value);
  ui.value = world.value.ui;
  load().catch(reportLoadError);
});
onBeforeUnmount(() => {
  world.value?.destroy();
});
watch(
  () => props.lesson.scene,
  () => {
    load().catch(reportLoadError);
  },
);
watch(
  () => props.step.id,
  () => {
    if (current.value) run();
  },
);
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
        <Button class="btn" title="Rejouer l'étape (R)" @click="run">↺ Rejouer</Button>
        <Button class="btn" :class="{ on: paused }" title="Pause (Espace)" @click="togglePause">
          {{ paused ? '▶ Reprendre' : '❚❚ Pause' }}
        </Button>
      </div>
    </div>
    <div class="stage">
      <svg
        ref="svg"
        class="world"
        :class="{ paused, dragging }"
        preserveAspectRatio="xMidYMid meet"
        tabindex="0"
        aria-label="Grille de la simulation. Utiliser les flèches pour déplacer la vue."
        @pointerdown="startPan"
        @pointermove="movePan"
        @lostpointercapture="stopPan"
        @wheel="wheelZoom"
        @keydown="panFromKeyboard"
      ></svg>
    </div>
    <div class="stage-foot">
      <div class="legend">
        <span v-for="[c, l] in ui.legend || scene()?.legend || []" :key="l"
          ><i :style="{ background: c }"></i>{{ l }}</span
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
      <div class="speed">
        <Button v-for="k in SPEEDS" :key="k" :class="{ on: speed === k }" @click="setSpeed(k)">
          ×{{ k }}
        </Button>
      </div>
    </div>
  </section>
</template>
