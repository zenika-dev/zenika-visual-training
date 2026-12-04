<script setup lang="ts">
/*
 * Sommaire du cours, partagé par la barre latérale fixe et le tiroir mobile.
 * Replié, il ne montre que le numéro de chaque leçon, avec son titre en infobulle.
 * Chaque entrée est un vrai lien : nouvel onglet, partage et pré-rendu fonctionnent.
 */
import { NuxtLink } from '#components';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip';
import type { Lesson, LessonSection, Step } from '../utils/course';
import { useCourse } from '../composables/useCourse';
import { stepPath } from '../utils/paths';

const props = defineProps<{
  lesson: Lesson;
  step: Step;
  seen: ReadonlySet<string>;
  collapsed: boolean;
}>();
const emit = defineEmits<{ navigate: [] }>();

const course = useCourse();
const { lessons } = course;
const SECTIONS: readonly { id: LessonSection; title: string }[] = [
  { id: 'cours', title: 'Cours' },
  { id: 'pratique', title: 'En pratique' },
];
const sections = SECTIONS.map(({ id, title }) => ({
  id,
  title,
  lessons: lessons.filter((entry) => entry.section === id),
})).filter((section) => section.lessons.length > 0);

const seenKey = (l: Lesson, s: Step): string => `${l.slug}/${s.id}`;
const doneOf = (l: Lesson): number => l.steps.filter((s) => props.seen.has(seenKey(l, s))).length;
const num = (l: Lesson): string => String(l.numero).padStart(2, '0');
/** Les props du déclencheur d'infobulle, sans `type="button"` qui n'a pas de sens sur un lien. */
const linkProps = (p: Record<string, unknown>): Record<string, unknown> => {
  const { type: _type, ...rest } = p;
  return rest;
};
</script>

<template>
  <nav class="nav-tree" aria-label="Sommaire du cours">
    <section
      v-for="section in sections"
      :key="section.id"
      class="nav-group"
      :aria-labelledby="`nav-${section.id}`"
    >
      <h2 :id="`nav-${section.id}`" class="nav-group__label">{{ section.title }}</h2>
      <ul class="nav-menu">
        <li v-for="entry in section.lessons" :key="entry.slug" class="nav-item">
          <Tooltip :disabled="!collapsed" :delay="150">
            <TooltipTrigger>
              <template #render="{ props: trigger }">
                <NuxtLink
                  v-bind="linkProps(trigger)"
                  :to="stepPath(course, entry, 0)"
                  class="nav-item__btn"
                  :class="{ on: entry.slug === lesson.slug }"
                  :aria-current="entry.slug === lesson.slug ? 'page' : undefined"
                  @click="emit('navigate')"
                >
                  <span class="nav-item__n">{{ num(entry) }}</span>
                  <span class="nav-item__t">{{ entry.titre }}</span>
                  <span class="nav-item__c">{{ doneOf(entry) }}/{{ entry.steps.length }}</span>
                </NuxtLink>
              </template>
            </TooltipTrigger>
            <TooltipContent class="nav-tip" side="right">{{ entry.titre }}</TooltipContent>
          </Tooltip>
          <div
            v-if="entry.slug === lesson.slug"
            class="nav-sub-wrap"
            :data-hidden="collapsed || undefined"
            :inert="collapsed || undefined"
          >
            <ul class="nav-sub">
              <li v-for="s in entry.steps" :key="s.id">
                <NuxtLink
                  :to="stepPath(course, entry, s.index)"
                  class="nav-sub__btn"
                  :class="{ on: s.index === step.index, vu: seen.has(seenKey(entry, s)) }"
                  :aria-current="s.index === step.index ? 'step' : undefined"
                  @click="emit('navigate')"
                >
                  {{ s.titre }}
                </NuxtLink>
              </li>
            </ul>
          </div>
        </li>
      </ul>
    </section>
  </nav>
</template>
