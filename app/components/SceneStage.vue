<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button';
/*
 * La scène animée : métriques, SVG isométrique, contrôles, vitesse.
 * Le moteur ne tourne que dans le navigateur : au pré-rendu, la carte est vide mais a sa taille finale.
 */
import { ref, shallowRef, onMounted, onBeforeUnmount, watch } from 'vue';
import { World } from '@en-mouvement/engine/world';
import type { Control, SceneDef, StageApi, WorldUi } from '@en-mouvement/engine/types';
import type { Lesson, Step } from '../utils/course';
import { useCourse } from '../composables/useCourse';

const props = defineProps<{ lesson: Lesson; step: Step }>();
const course = useCourse();

const svg = ref<SVGSVGElement | null>(null);
const world = shallowRef<World | null>(null);
const ui = ref<WorldUi>({ metrics: [], controls: [], legend: null, tick: 0 });
const paused = ref(false);
const speed = ref(1);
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
      <svg ref="svg" class="world" :class="{ paused }" preserveAspectRatio="xMidYMid meet"></svg>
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
      <div class="speed">
        <Button v-for="k in SPEEDS" :key="k" :class="{ on: speed === k }" @click="setSpeed(k)">
          ×{{ k }}
        </Button>
      </div>
    </div>
  </section>
</template>
