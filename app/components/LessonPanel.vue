<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button';
/* Panneau de droite : le texte de l'étape, ce qui a changé, navigation. */
import { useBase } from '../composables/useBase';
import { TYPES, type Lesson, type Step } from '../utils/course';

defineProps<{
  lesson: Lesson;
  step: Step;
  total: number;
  animated: boolean;
  hasNextLesson: boolean;
  hasPreviousLesson: boolean;
}>();
defineEmits<{ prev: []; next: [] }>();
const { rebaseHtml } = useBase();
</script>

<template>
  <section class="panel card">
    <Transition name="guide" mode="out-in">
      <div :key="lesson.slug + step.id" class="guide">
        <div class="guide__head">
          <span class="muted">Étape {{ step.index + 1 }} / {{ total }}</span>
          <span class="badge" :class="'badge--' + step.type">{{ TYPES[step.type] }}</span>
        </div>
        <h2>{{ step.titre }}</h2>
        <div class="prose" v-html="rebaseHtml(step.html)"></div>
        <div v-for="(c, i) in step.callouts" :key="i" class="callout" :class="'callout--' + c.cls">
          <b>{{ c.titre }}</b>
          <p v-html="rebaseHtml(c.html)"></p>
        </div>
        <div v-if="step.change.length" class="changes">
          <div class="changes__t">Ce qui change</div>
          <div v-for="(c, i) in step.change" :key="i" class="change" :style="{ '--i': i }">
            <span class="change__s" :class="'s' + '+~-'.indexOf(c.sign)">{{ c.sign }}</span
            >{{ c.text }}
          </div>
        </div>
      </div>
    </Transition>
    <div class="nav">
      <Button class="btn" :disabled="step.index === 0 && !hasPreviousLesson" @click="$emit('prev')">
        ← Retour
      </Button>
      <Button v-if="step.index < total - 1" class="btn btn--next" @click="$emit('next')">
        Suivant : {{ lesson.steps[step.index + 1]?.court }} →
      </Button>
      <Button v-else-if="hasNextLesson" class="btn btn--next" @click="$emit('next')">
        Leçon suivante →
      </Button>
      <span v-else class="done">✓ Leçon terminée</span>
    </div>
    <div class="keys muted">
      <kbd>←</kbd> <kbd>→</kbd> étapes ·
      <template v-if="animated"><kbd>R</kbd> rejouer · <kbd>Espace</kbd> pause · </template>
      <kbd>Ctrl/⌘ B</kbd> sommaire · <kbd>G</kbd> guide
    </div>
  </section>
</template>
