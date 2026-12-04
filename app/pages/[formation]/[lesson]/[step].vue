<script setup lang="ts">
/*
 * Une étape d'une leçon : /<formation>/<leçon>/<étape>. Chaque étape est pré-générée en HTML,
 * avec son propre titre et sa propre description pour les aperçus de partage.
 */
import { computed } from 'vue';
import { createError, definePageMeta, useHead, useRoute, useSeoMeta } from '#imports';
import CourseShell from '../../../components/CourseShell.vue';
import { loadCourse, provideCourse } from '../../../composables/useCourse';
import type { Lesson, Step } from '../../../utils/course';
import { routeParam } from '../../../utils/paths';
import { favicon } from '../../../utils/favicon';
import { useBase } from '../../../composables/useBase';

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

const { withBase } = useBase();
useHead({ link: [{ rel: 'icon', href: favicon(course.logo) }] });
useSeoMeta({
  title: () => `${current.value.step.titre} · ${current.value.lesson.titre} · ${course.titre}`,
  description: () => current.value.lesson.resume,
  ogTitle: () => `${current.value.lesson.titre} · ${course.titre}`,
  ogDescription: () => current.value.lesson.resume,
  ogType: 'website',
  ogLocale: 'fr_FR',
  ogSiteName: course.titre,
  ...(course.apercu
    ? { ogImage: withBase(course.apercu), twitterCard: 'summary_large_image' as const }
    : {}),
});
</script>

<template>
  <CourseShell :lesson="current.lesson" :step="current.step" />
</template>
