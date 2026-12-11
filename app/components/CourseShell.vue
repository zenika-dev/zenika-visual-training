<script setup lang="ts">
/*
 * Coquille d'une formation : bandeau collant, sommaire fixe à gauche, scène au centre,
 * guide fixe à droite. Les préférences locales (progression, barres repliées, largeur
 * d'écran) ne sont lues qu'après le montage, pour que le HTML pré-généré reste identique.
 */
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { navigateTo } from '#app';
import { NuxtLink } from '#components';
import { Button } from '@ui-sdk/vue/button';
import { Drawer, DrawerBackdrop, DrawerContent, DrawerTitle } from '@ui-sdk/vue/drawer';
import { useShortcut } from '@ui-sdk/vue/shortcuts';
import type { StageApi } from '@zenika-visual-training/engine/types';
import type { Lesson, Step } from '../utils/course';
import { useCourse } from '../composables/useCourse';
import { formationPath, stepPath } from '../utils/paths';
import SceneStage from './SceneStage.vue';
import SequenceDiagram from './SequenceDiagram.vue';
import LessonPanel from './LessonPanel.vue';
import CourseNav from './CourseNav.vue';
import CourseSearch from './CourseSearch.vue';

const props = defineProps<{ lesson: Lesson; step: Step }>();
const course = useCourse();
const { lessons, totalSteps } = course;
const sequence = computed(() => course.sequences?.[props.lesson.scene]?.[props.step.id]);

/* ---- navigation ---- */
const lessonIndex = computed(() =>
  lessons.findIndex((lesson) => lesson.slug === props.lesson.slug),
);
const previousLesson = computed(() => lessons[lessonIndex.value - 1]);
const nextLesson = computed(() =>
  lessonIndex.value < 0 ? undefined : lessons[lessonIndex.value + 1],
);
const go = (i: number, lesson = props.lesson): void => {
  // navigateTo ne renvoie une promesse que pour une navigation réelle : on normalise.
  Promise.resolve(navigateTo(stepPath(course, lesson, i))).catch((e: unknown) => {
    console.error('Navigation impossible', e);
  });
};
const prev = (): void => {
  if (props.step.index > 0) go(props.step.index - 1);
  else if (previousLesson.value) go(previousLesson.value.steps.length - 1, previousLesson.value);
};
const next = (): void => {
  if (props.step.index < props.lesson.steps.length - 1) go(props.step.index + 1);
  else if (nextLesson.value) go(0, nextLesson.value);
};

/* ---- stockage local, propre à chaque formation ---- */
function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
const SEEN_KEY = `${course.slug}-vus`;
const SIDEBAR_KEY = `${course.slug}-barres`;

/* ---- progression ---- */
const seen = ref<ReadonlySet<string>>(new Set());
const seenKey = (l: Lesson, s: Step): string => `${l.slug}/${s.id}`;
function markSeen(): void {
  seen.value = new Set([...seen.value, seenKey(props.lesson, props.step)]);
  localStorage.setItem(SEEN_KEY, JSON.stringify([...seen.value]));
}
const goals = computed(() => props.lesson.steps.filter((s) => s.apprendre));

/* ---- barres latérales ---- */
interface Bars {
  nav: boolean;
  guide: boolean;
}
const bars = ref<Bars>({ nav: true, guide: true });
function loadBars(): Bars {
  const v = readJson(SIDEBAR_KEY);
  const closed = (k: keyof Bars): boolean =>
    typeof v === 'object' && v !== null && k in v && Reflect.get(v, k) === false;
  return { nav: !closed('nav'), guide: !closed('guide') };
}

/** Sous ce seuil, le sommaire passe dans un tiroir et le guide sous la scène. */
const MOBILE = '(max-width: 1050px)';
const mobile = ref(false);
const onMedia = (e: MediaQueryListEvent): void => {
  mobile.value = e.matches;
};
const drawerOpen = ref(false);
const ready = ref(false);

const navCollapsed = computed(() => !mobile.value && !bars.value.nav);
function toggleNav(): void {
  if (mobile.value) drawerOpen.value = !drawerOpen.value;
  else bars.value.nav = !bars.value.nav;
}
function toggleGuide(): void {
  bars.value.guide = !bars.value.guide;
}

/* ---- largeurs : on tire la poignée de bord pour redimensionner, un clic replie ---- */
type Side = keyof Bars;
const WIDTHS_KEY = 'zenika-visual-training-largeurs';
const DEFAULT_WIDTHS: Readonly<Record<Side, number>> = { nav: 272, guide: 400 };
const LIMITS: Readonly<Record<Side, { min: number; max: number }>> = {
  nav: { min: 200, max: 480 },
  guide: { min: 300, max: 640 },
};
/** La scène garde au moins cette largeur entre les deux barres. */
const MAIN_MIN = 420;
const widths = ref<Record<Side, number>>({ ...DEFAULT_WIDTHS });
function loadWidths(): Record<Side, number> {
  const v = readJson(WIDTHS_KEY);
  const read = (k: Side): number => {
    const n: unknown = typeof v === 'object' && v !== null ? Reflect.get(v, k) : null;
    return typeof n === 'number' && Number.isFinite(n)
      ? Math.min(LIMITS[k].max, Math.max(LIMITS[k].min, n))
      : DEFAULT_WIDTHS[k];
  };
  return { nav: read('nav'), guide: read('guide') };
}
const shellStyle = computed(() => ({
  '--nav-w': `${widths.value.nav}px`,
  '--guide-w': `${widths.value.guide}px`,
}));

/** Le geste en cours sur une poignée : un glissement redimensionne, sinon c'est un clic. */
interface Drag {
  side: Side;
  x: number;
  start: number;
  /** La barre était dépliée au début du geste. */
  open: boolean;
  moved: boolean;
}
let drag: Drag | null = null;
const resizing = ref(false);
/** Distance en dessous de laquelle le geste reste un clic. */
const CLICK_SLOP = 4;
/** Tirée sous cette largeur, la barre se replie. */
const SNAP = 0.6;

function onRailDown(side: Side, e: PointerEvent): void {
  if (e.button !== 0 || !(e.currentTarget instanceof HTMLElement)) return;
  // sans cela, le navigateur lance une sélection ou un glisser-déposer natif et annule le geste
  e.preventDefault();
  e.currentTarget.setPointerCapture(e.pointerId);
  const open = bars.value[side];
  // une barre repliée repart de zéro (le guide) ou de son rail d'icônes (le sommaire)
  const start = open ? widths.value[side] : side === 'nav' ? 52 : 0;
  drag = { side, x: e.clientX, start, open, moved: false };
}
function onRailMove(e: PointerEvent): void {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  if (!drag.moved && Math.abs(dx) < CLICK_SLOP) return;
  drag.moved = true;
  resizing.value = true;
  const { side } = drag;
  const other = side === 'nav' ? 'guide' : 'nav';
  const otherW = bars.value[other] ? widths.value[other] : 0;
  const room = window.innerWidth - otherW - MAIN_MIN;
  const want = drag.start + (side === 'nav' ? dx : -dx);
  const { min, max } = LIMITS[side];
  if (want < min * SNAP) {
    // repliée en tirant : elle se rouvrira à sa largeur d'avant le geste
    bars.value[side] = false;
    widths.value[side] = drag.open ? drag.start : widths.value[side];
    return;
  }
  bars.value[side] = true;
  widths.value[side] = Math.round(Math.max(min, Math.min(max, room, want)));
}
function onRailUp(e: PointerEvent): void {
  if (!drag) return;
  // la position de relâchement compte aussi, même sans mouvement intermédiaire
  if (drag.moved) onRailMove(e);
  const { side, moved } = drag;
  drag = null;
  resizing.value = false;
  if (e.currentTarget instanceof HTMLElement && e.currentTarget.hasPointerCapture(e.pointerId))
    e.currentTarget.releasePointerCapture(e.pointerId);
  if (!moved) {
    if (side === 'nav') toggleNav();
    else toggleGuide();
    return;
  }
  localStorage.setItem(WIDTHS_KEY, JSON.stringify(widths.value));
}
function onRailCancel(): void {
  drag = null;
  resizing.value = false;
}

/* ---- clavier ---- */
const stage = ref<StageApi | null>(null);
const canNavigateWithArrows = (): boolean => !document.activeElement?.closest('[role="tablist"]');
useShortcut('arrowleft', prev, { repeat: true, when: canNavigateWithArrows });
useShortcut('arrowright', next, { repeat: true, when: canNavigateWithArrows });
useShortcut('r shift+r', () => stage.value?.replay(), { when: () => !sequence.value });
useShortcut('mod+b', toggleNav, { description: 'Replier le sommaire' });
useShortcut('g shift+g', toggleGuide, { description: 'Replier le guide' });
useShortcut('space', () => stage.value?.togglePause(), {
  when: () =>
    !sequence.value && !document.activeElement?.closest('button, a[href], [role="button"]'),
});

let media: MediaQueryList | null = null;
onMounted(() => {
  const stored = readJson(SEEN_KEY);
  seen.value = new Set(
    Array.isArray(stored) ? stored.filter((x): x is string => typeof x === 'string') : [],
  );
  markSeen();
  bars.value = loadBars();
  widths.value = loadWidths();
  media = matchMedia(MOBILE);
  mobile.value = media.matches;
  media.addEventListener('change', onMedia);
  ready.value = true;
  watch(bars, (b) => localStorage.setItem(SIDEBAR_KEY, JSON.stringify(b)), { deep: true });
  watch(() => props.step, markSeen);
});
onBeforeUnmount(() => {
  media?.removeEventListener('change', onMedia);
});
</script>

<template>
  <div
    class="shell"
    :style="shellStyle"
    :data-ready="ready || undefined"
    :data-resizing="resizing || undefined"
    :data-nav="bars.nav ? 'expanded' : 'collapsed'"
    :data-guide="bars.guide ? 'open' : 'closed'"
  >
    <header class="site-header">
      <Button
        class="icon-btn"
        :aria-label="
          mobile ? 'Ouvrir le sommaire' : bars.nav ? 'Replier le sommaire' : 'Déplier le sommaire'
        "
        :aria-expanded="mobile ? drawerOpen : bars.nav"
        title="Sommaire (Ctrl/⌘ B)"
        @click="toggleNav"
      >
        <span class="panel-icon panel-icon--left" aria-hidden="true"></span>
      </Button>
      <span class="site-header__sep" aria-hidden="true"></span>
      <nav class="crumbs" aria-label="Fil d'Ariane">
        <NuxtLink to="/" class="crumbs__link">Formations</NuxtLink>
        <span class="crumbs__muted" aria-hidden="true">›</span>
        <NuxtLink :to="formationPath(course)" class="crumbs__link">{{ course.titre }}</NuxtLink>
        <span class="crumbs__muted" aria-hidden="true">›</span>
        <span class="crumbs__muted"
          >{{ String(lesson.numero).padStart(2, '0') }}. {{ lesson.titre }}</span
        >
        <span class="crumbs__muted" aria-hidden="true">›</span>
        <span aria-current="page">{{ step.titre }}</span>
      </nav>
      <CourseSearch class="site-header__search" :course="course" />
      <Button
        class="icon-btn guide-toggle"
        :aria-label="bars.guide ? 'Replier le guide' : 'Déplier le guide'"
        :aria-expanded="bars.guide"
        aria-controls="guide"
        title="Guide (G)"
        @click="toggleGuide"
      >
        <span class="panel-icon panel-icon--right" aria-hidden="true"></span>
      </Button>
    </header>

    <aside v-if="!mobile" class="sidebar" :data-state="bars.nav ? 'expanded' : 'collapsed'">
      <NuxtLink :to="formationPath(course)" class="sidebar__head" title="Page de la formation">
        <span class="logo" aria-hidden="true">{{ course.logo }}</span>
        <span class="sidebar__brand">
          <b>{{ course.titre }}</b>
          <small>{{ course.sousTitre }}</small>
        </span>
      </NuxtLink>
      <CourseNav
        class="sidebar__body"
        :lesson="lesson"
        :step="step"
        :seen="seen"
        :collapsed="navCollapsed"
      />
      <div
        class="sidebar__foot progress"
        :style="{ '--p': Math.min(100, (seen.size / totalSteps) * 100) + '%' }"
      >
        <span>Progression</span>
        <b>{{ Math.min(seen.size, totalSteps) }} / {{ totalSteps }}</b>
        <div class="progress__bar">
          <i :style="{ width: (seen.size / totalSteps) * 100 + '%' }"></i>
        </div>
      </div>
    </aside>
    <!-- poignées de bord : hors des barres, pour ne pas être rognées par leur découpe -->
    <Button
      class="rail rail--nav"
      tabindex="-1"
      :aria-label="bars.nav ? 'Replier le sommaire' : 'Déplier le sommaire'"
      title="Glisser pour redimensionner, cliquer pour replier"
      @pointerdown="onRailDown('nav', $event)"
      @pointermove="onRailMove"
      @pointerup="onRailUp"
      @pointercancel="onRailCancel"
    />
    <Button
      class="rail rail--guide"
      tabindex="-1"
      :aria-label="bars.guide ? 'Replier le guide' : 'Déplier le guide'"
      title="Glisser pour redimensionner, cliquer pour replier"
      @pointerdown="onRailDown('guide', $event)"
      @pointermove="onRailMove"
      @pointerup="onRailUp"
      @pointercancel="onRailCancel"
    />

    <Drawer v-if="mobile" v-model:open="drawerOpen" side="left">
      <DrawerBackdrop class="nav-drawer__backdrop" />
      <DrawerContent class="nav-drawer" initial-focus="content">
        <div class="sidebar__head">
          <span class="logo" aria-hidden="true">{{ course.logo }}</span>
          <DrawerTitle class="sidebar__brand">
            <b>{{ course.titre }}</b>
            <small>{{ course.sousTitre }}</small>
          </DrawerTitle>
        </div>
        <CourseNav
          class="sidebar__body"
          :lesson="lesson"
          :step="step"
          :seen="seen"
          :collapsed="false"
          @navigate="drawerOpen = false"
        />
      </DrawerContent>
    </Drawer>

    <div class="inset">
      <div class="inset__body">
        <main class="main card">
          <div class="eyebrow">
            {{ String(lesson.numero).padStart(2, '0') }}. {{ lesson.chapitre }}
            <span>/ Leçon {{ lesson.numero }} sur {{ lessons.length }}</span>
          </div>
          <div class="titlerow">
            <h1>{{ lesson.titre }}</h1>
            <span class="chip chip--y">◷ {{ lesson.duree }}</span>
            <span class="chip chip--g">▮ {{ lesson.niveau }}</span>
            <span class="chip chip--p">☰ {{ lesson.steps.length }} étapes</span>
          </div>
          <p class="resume">{{ lesson.resume }}</p>

          <SequenceDiagram
            v-if="sequence"
            :key="lesson.slug + '/' + step.id"
            :sequence="sequence"
          />
          <SceneStage v-else ref="stage" :lesson="lesson" :step="step" />

          <div class="stepper">
            <div class="stepper__head">
              <b>Dans cette leçon</b
              ><span class="muted">Étape {{ step.index + 1 }} sur {{ lesson.steps.length }}</span>
            </div>
            <div class="stepper__track">
              <div
                class="stepper__fill"
                :style="{ width: (step.index / Math.max(1, lesson.steps.length - 1)) * 100 + '%' }"
              ></div>
              <NuxtLink
                v-for="s in lesson.steps"
                :key="s.id"
                :to="stepPath(course, lesson, s.index)"
                class="dot"
                :class="{ on: s.index === step.index, past: s.index < step.index }"
                :aria-current="s.index === step.index ? 'step' : undefined"
              >
                <span class="dot__n">{{ s.index + 1 }}</span>
                <span class="dot__l">{{ s.court }}</span>
              </NuxtLink>
            </div>
          </div>
        </main>

        <aside id="guide" class="guidebar" aria-label="Guide de la leçon">
          <LessonPanel
            :lesson="lesson"
            :step="step"
            :total="lesson.steps.length"
            :animated="!sequence"
            :has-next-lesson="Boolean(nextLesson)"
            :has-previous-lesson="Boolean(previousLesson)"
            @prev="prev"
            @next="next"
          />
          <section class="card goals">
            <div class="side__t">Vous allez apprendre</div>
            <NuxtLink
              v-for="s in goals"
              :key="s.id"
              :to="stepPath(course, lesson, s.index)"
              class="goal"
              :class="{ ok: seen.has(seenKey(lesson, s)) }"
            >
              <span class="goal__box">{{ seen.has(seenKey(lesson, s)) ? '✓' : '' }}</span
              >{{ s.apprendre }}
            </NuxtLink>
          </section>
        </aside>

        <footer class="credits">
          {{ course.credits.texte }}
          <a :href="course.credits.lien">{{ course.credits.libelle }}</a>.
        </footer>
      </div>
    </div>
  </div>
</template>
