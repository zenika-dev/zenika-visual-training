<script setup lang="ts">
/*
 * Page d'une formation : /<formation>. Présente les leçons, par partie, avec la
 * progression lue dans le navigateur une fois la page montée (le HTML pré-généré reste neutre).
 */
import { computed, onMounted, ref } from 'vue';
import { NuxtLink } from '#components';
import { createError, useHead, useRoute, useSeoMeta } from '#imports';
import { useJsonld } from '#jsonld';
import { createSitePathResolver } from '#site-config/app';
import { loadCourse } from '../../composables/useCourse';
import { LESSON_SECTIONS, type Lesson } from '../../utils/course';
import { favicon } from '../../utils/favicon';
import { formationPath, routeParam, stepPath } from '../../utils/paths';
import { courseSchema } from '../../utils/course-schema';
import { useFormationOgImage } from '../../composables/useFormationOgImage';
import CourseSearch from '../../components/CourseSearch.vue';
import CourseDiagram from '../../components/CourseDiagram.vue';
import SequenceTimeline from '../../components/SequenceTimeline.vue';

const route = useRoute();
const loading = loadCourse(routeParam(route.params['formation']));
if (!loading)
  throw createError({ statusCode: 404, statusMessage: 'Formation introuvable', fatal: true });
const course = await loading;
const firstLesson = course.lessons[0];
const firstStep = firstLesson?.steps[0];
const preview = firstLesson && firstStep && course.sequences?.[firstLesson.scene]?.[firstStep.id];

const sections = LESSON_SECTIONS.map(({ id, title }) => ({
  id,
  title,
  lessons: course.lessons.filter((l) => l.section === id),
})).filter((s) => s.lessons.length > 0);

/** Durée totale, à partir des « 45 min » ou « 1 h 30 » des leçons. */
const minutes = (d: string): number => {
  const h = /(\d+)\s*h/.exec(d);
  const m = /(\d+)\s*min/.exec(d);
  return Number(h?.[1] ?? 0) * 60 + Number(m?.[1] ?? 0);
};
const total = course.lessons.reduce((n, l) => n + minutes(l.duree), 0);
const duree = `${Math.floor(total / 60)} h${total % 60 ? ' ' + String(total % 60).padStart(2, '0') : ''}`;

/* ---- progression, propre au navigateur ---- */
const seen = ref<ReadonlySet<string>>(new Set());
onMounted(() => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(`${course.slug}-vus`) ?? '[]');
    if (Array.isArray(v)) seen.value = new Set(v.filter((x): x is string => typeof x === 'string'));
  } catch {
    // progression illisible : on repart de zéro
  }
});
const done = (l: Lesson): number =>
  l.steps.filter((s) => seen.value.has(`${l.slug}/${s.id}`)).length;
/** Première étape pas encore vue, pour le bouton « Reprendre ». */
const resume = computed(() => {
  for (const l of course.lessons)
    for (const s of l.steps) if (!seen.value.has(`${l.slug}/${s.id}`)) return { l, s };
  return null;
});
const first = course.lessons[0];
const start = computed((): string | null => {
  if (resume.value) return stepPath(course, resume.value.l, resume.value.s.index);
  return first ? stepPath(course, first, 0) : null;
});
const started = computed(() => seen.value.size > 0);

useHead({ link: [{ rel: 'icon', href: favicon(course.logo) }] });
useFormationOgImage(course);
const resolveUrl = createSitePathResolver({ absolute: true, withBase: true });
useJsonld({
  '@context': 'https://schema.org',
  ...courseSchema(course, resolveUrl(formationPath(course)).value),
});
useSeoMeta({
  title: `${course.titre} · Zenika`,
  description: course.accroche,
  ogTitle: course.titre,
  ogDescription: course.accroche,
  ogType: 'website',
  ogLocale: 'fr_FR',
  ogSiteName: 'Formations interactives · Zenika',
});
</script>

<template>
  <div class="site">
    <header class="site-hero">
      <div class="site-wrap">
        <div class="site-hero__toolbar">
          <nav class="site-eyebrow" aria-label="Fil d'Ariane">
            <NuxtLink to="/">Formations</NuxtLink> · {{ course.sousTitre }}
          </nav>
          <CourseSearch :key="course.slug" :course="course" />
        </div>
        <div class="course-hero-grid">
          <div class="course-hero-copy">
            <div class="site-title">
              <span class="logo logo--lg" aria-hidden="true">{{ course.logo }}</span>
              <h1>{{ course.titre }}</h1>
            </div>
            <p>{{ course.accroche }}</p>
            <div class="site-stats">
              <span><b>{{ course.lessons.length }}</b> leçons</span>
              <span
                ><b>{{ course.totalSteps }}</b>
                {{ course.sequences ? 'étapes' : 'étapes animées' }}</span
              >
              <span><b>{{ duree }}</b> environ</span>
            </div>
            <NuxtLink v-if="start" :to="start" class="site-cta">
              {{ started ? 'Reprendre' : 'Commencer' }} →
            </NuxtLink>
          </div>
          <figure v-if="preview" class="sequence-preview">
            <figcaption>{{ preview.scenarios[0].label }}</figcaption>
            <SequenceTimeline :scenario="preview.scenarios[0]" />
          </figure>
          <CourseDiagram v-else :variant="course.slug" />
        </div>
      </div>
    </header>
    <main class="site-wrap">
      <section v-for="section in sections" :key="section.id" class="site-section">
        <h2>{{ section.title }}</h2>
        <ol class="site-lessons">
          <li v-for="l in section.lessons" :key="l.slug">
            <NuxtLink :to="stepPath(course, l, 0)" class="site-lesson">
              <span class="site-lesson__n">{{ String(l.numero).padStart(2, '0') }}</span>
              <span class="site-lesson__body">
                <small>{{ l.chapitre }}</small>
                <b>{{ l.titre }}</b>
                <span class="site-lesson__resume">{{ l.resume }}</span>
              </span>
              <span class="site-lesson__meta">
                <span>{{ l.duree }}</span>
                <span>{{ l.niveau }}</span>
                <span
                  class="site-lesson__progress"
                  :class="{ 'is-done': done(l) === l.steps.length }"
                  >{{ done(l) }} / {{ l.steps.length }}</span
                >
              </span>
            </NuxtLink>
          </li>
        </ol>
      </section>
    </main>
    <footer class="site-wrap site-foot">
      {{ course.credits.texte }}
      <a :href="course.credits.lien">{{ course.credits.libelle }}</a>.
    </footer>
  </div>
</template>

<style scoped>
.sequence-preview {
  min-width: 0;
  margin: 0;
  padding: 14px;
  border: 1px solid #dfe5ef;
  border-radius: 14px;
  background: #f9fafd;
}
.sequence-preview figcaption {
  margin-bottom: 6px;
  color: #293650;
  font-weight: 800;
}
</style>
