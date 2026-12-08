<script setup lang="ts">
/*
 * Une étape d'une leçon : /<formation>/<leçon>/<étape>. Chaque étape est pré-générée en HTML,
 * avec son propre titre et sa propre description pour les aperçus de partage.
 */
import { computed } from 'vue';
import { createError, definePageMeta, useHead, useRoute, useSeoMeta } from '#imports';
import { defineOgImage } from '#og-image/app';
import { useJsonld } from '#jsonld';
import { createSitePathResolver } from '#site-config/app';
import CourseShell from '../../../components/CourseShell.vue';
import { loadCourse, provideCourse } from '../../../composables/useCourse';
import type { Lesson, Step } from '../../../utils/course';
import { formationPath, routeParam } from '../../../utils/paths';
import { favicon } from '../../../utils/favicon';
import { courseSchema } from '../../../utils/course-schema';
import { sceneKind } from '../../../utils/og-scene';

// Même instance d'une étape à l'autre d'une formation : la scène, le sommaire et le guide
// ne se remontent pas. Changer de formation recrée la page.
definePageMeta({ key: (r) => routeParam(r.params['formation']) });

const route = useRoute();
const loading = loadCourse(routeParam(route.params['formation']));
if (!loading)
  throw createError({ statusCode: 404, statusMessage: 'Formation introuvable', fatal: true });
const course = await loading;
provideCourse(course);

const current = computed((): { lesson: Lesson; step: Step } => {
  const lesson = course.lessons.find((l) => l.slug === routeParam(route.params['lesson']));
  const step = lesson?.steps[Number(routeParam(route.params['step'])) - 1];
  if (!lesson || !step)
    throw createError({ statusCode: 404, statusMessage: 'Étape introuvable', fatal: true });
  return { lesson, step };
});

useHead({ link: [{ rel: 'icon', href: favicon(course.logo) }] });
const imageKind = sceneKind(course.slug);
defineOgImage(
  'Formation.takumi',
  {
    title: () => current.value.step.titre,
    category: () => `${course.titre} · ${current.value.lesson.titre}`,
    description: () => current.value.step.apprendre ?? current.value.lesson.resume,
    imageKind,
  },
  {
    alt: () => `Illustration de ${current.value.step.titre}`,
  },
);
const resolveUrl = createSitePathResolver({ absolute: true, withBase: true });
const courseUrl = resolveUrl(formationPath(course));
const stepUrl = resolveUrl(computed(() => route.path));
useJsonld(() => ({
  '@context': 'https://schema.org',
  '@type': 'LearningResource',
  name: current.value.step.titre,
  description: current.value.step.apprendre ?? current.value.lesson.resume,
  inLanguage: 'fr',
  url: stepUrl.value,
  isPartOf: courseSchema(course, courseUrl.value),
}));
useSeoMeta({
  title: () => `${current.value.step.titre} · ${current.value.lesson.titre} · ${course.titre}`,
  description: () => current.value.step.apprendre ?? current.value.lesson.resume,
  ogTitle: () => `${current.value.step.titre} · ${course.titre}`,
  ogDescription: () => current.value.step.apprendre ?? current.value.lesson.resume,
  ogType: 'article',
  ogLocale: 'fr_FR',
  ogSiteName: 'Formations interactives · Zenika',
});
</script>

<template>
  <CourseShell :lesson="current.lesson" :step="current.step" />
</template>
