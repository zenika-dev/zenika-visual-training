<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { navigateTo } from '#app';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
} from '@ui-sdk/vue/command';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogShortcut,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/vue/dialog';
import type { Course } from '../utils/course';
import {
  highlightSearch,
  indexCourse,
  searchCourse,
  type SearchEntry,
} from '../utils/course-search';

const props = defineProps<{ course: Course }>();
const open = ref(false);
const query = ref('');
const entries = shallowRef<SearchEntry[] | null>(null);
const results = computed(() =>
  searchCourse(entries.value ?? [], query.value).map((result) => ({
    ...result,
    titleParts: highlightSearch(result.title, query.value),
    lessonParts: highlightSearch(result.lesson, query.value),
    excerptParts: highlightSearch(result.excerpt ?? result.summary, query.value),
  })),
);

function buildIndex(): void {
  const template = document.createElement('template');
  entries.value = indexCourse(props.course, (html) => {
    template.innerHTML = html.replace(/<\/(?:p|li|td|th|pre|h[1-6])>|<br\s*\/?>/giu, '$& ');
    return template.content.textContent ?? '';
  });
}

function setOpen(value: boolean): void {
  if (value) {
    query.value = '';
    if (!entries.value) buildIndex();
  }
  open.value = value;
}

async function select(path: string): Promise<void> {
  open.value = false;
  await navigateTo(path);
}
</script>

<template>
  <div class="course-search">
    <Dialog :open="open" @update:open="setOpen">
      <DialogTrigger
        class="course-search__trigger"
        shortcut="mod+k"
        aria-label="Rechercher dans la formation"
        title="Rechercher dans la formation"
      >
        <span class="course-search__glass" aria-hidden="true"></span>
        <span class="course-search__trigger-text">Rechercher…</span>
        <DialogShortcut class="course-search__key" aria-hidden="true" />
      </DialogTrigger>
      <DialogBackdrop class="course-search__backdrop" />
      <DialogContent class="course-search__dialog" initial-focus=".course-search__input">
        <DialogTitle class="course-search__title">Rechercher dans {{ course.titre }}</DialogTitle>
        <Command
          v-model:query="query"
          class="course-search__command"
          :filter="false"
          @action="select"
        >
          <div class="course-search__bar">
            <span class="course-search__glass" aria-hidden="true"></span>
            <CommandInput
              class="course-search__input"
              aria-label="Rechercher une étape"
              placeholder="Rechercher dans la formation…"
            />
            <DialogClose
              class="course-search__close"
              aria-label="Fermer la recherche"
              title="Fermer la recherche"
              >×</DialogClose
            >
          </div>
          <CommandEmpty class="course-search__empty">Aucune étape trouvée.</CommandEmpty>
          <CommandList class="course-search__list">
            <CommandGroup>
              <CommandGroupLabel class="course-search__label">{{
                query.trim() ? 'Résultats' : 'Suggestions'
              }}</CommandGroupLabel>
              <CommandItem
                v-for="result in results"
                :key="result.path"
                :value="result.path"
                :label="result.title"
                class="course-search__item"
              >
                <span class="course-search__item-body">
                  <strong
                    ><template v-for="(part, index) in result.titleParts" :key="index"
                      ><mark v-if="part.match">{{ part.text }}</mark
                      ><template v-else>{{ part.text }}</template></template
                    ></strong
                  >
                  <small
                    ><template v-for="(part, index) in result.lessonParts" :key="index"
                      ><mark v-if="part.match">{{ part.text }}</mark
                      ><template v-else>{{ part.text }}</template></template
                    ></small
                  >
                  <span v-if="query.trim()" class="course-search__excerpt"
                    ><template v-for="(part, index) in result.excerptParts" :key="index"
                      ><mark v-if="part.match">{{ part.text }}</mark
                      ><template v-else>{{ part.text }}</template></template
                    ></span
                  >
                </span>
                <span class="course-search__enter" aria-hidden="true">↵</span>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  </div>
</template>

<style scoped>
.course-search {
  flex: none;
}
.course-search__trigger {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: 0 8px 0 11px;
  border: 1px solid var(--search-border, var(--line));
  border-radius: 8px;
  background: var(--search-surface, var(--raised));
  color: var(--search-text, var(--muted));
  font-size: 13px;
  cursor: pointer;
}
.course-search__trigger:hover {
  border-color: currentColor;
}
.course-search__key {
  margin-inline-start: 16px;
  padding: 1px 5px;
  border: 1px solid var(--search-border, var(--line));
  border-radius: 4px;
  font: 11px var(--mono);
  white-space: nowrap;
}
.course-search__glass {
  position: relative;
  flex: none;
  width: 13px;
  height: 13px;
  margin-inline-end: 3px;
  border: 1.6px solid currentColor;
  border-radius: 50%;
}
.course-search__glass::after {
  position: absolute;
  right: -5px;
  bottom: -3px;
  width: 6px;
  height: 1.6px;
  border-radius: 1px;
  background: currentColor;
  transform: rotate(45deg);
  content: '';
}
.course-search__backdrop {
  position: fixed;
  inset: 0;
  background: rgb(18 18 18 / 55%);
  backdrop-filter: blur(2px);
}
.course-search__dialog {
  position: fixed;
  inset: min(14dvh, 108px) auto auto 50%;
  translate: -50% 0;
  width: min(640px, calc(100vw - 24px));
  max-width: none;
  margin: 0;
  padding: 0;
  overflow: hidden;
  color: var(--text);
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 14px;
  box-shadow: 0 24px 70px rgb(18 18 18 / 28%);
  font-family: var(--font);
}
.course-search__title {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.course-search__command {
  display: flex;
  flex-direction: column;
  max-height: min(520px, 72dvh);
}
.course-search__bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 12px;
  padding: 0 14px 0 18px;
  border-bottom: 1px solid var(--line);
  color: var(--muted);
}
.course-search__input {
  flex: 1;
  min-width: 0;
  height: 56px;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font: 600 16px var(--font);
}
.course-search__bar:focus-within {
  border-bottom-color: var(--red);
}
.course-search__close {
  width: 34px;
  height: 34px;
  flex: none;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--raised);
  color: var(--muted);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}
.course-search__close:hover {
  background: var(--hover);
  color: var(--text);
}
.course-search__empty {
  text-align: center;
  color: var(--muted);
}
.course-search__empty:not(:empty) {
  padding: 28px 16px;
}
.course-search__list {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px;
}
.course-search__empty:not(:empty) + .course-search__list {
  padding: 0;
}
.course-search__label {
  padding: 6px 10px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 800;
}
.course-search__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border-radius: 7px;
  cursor: pointer;
}
.course-search__item[data-highlighted] {
  background: var(--raised);
}
.course-search__item-body {
  display: grid;
  min-width: 0;
}
.course-search__item-body > :is(strong, small) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.course-search__item-body > small,
.course-search__excerpt {
  color: var(--muted);
  font-size: 12px;
}
.course-search__excerpt {
  margin-top: 3px;
  overflow-wrap: anywhere;
}
.course-search__item mark {
  border-radius: 2px;
  background: #ffe3e9;
  color: #861735;
  font-weight: 800;
}
.course-search__enter {
  visibility: hidden;
  color: var(--muted);
  font: 14px var(--mono);
}
.course-search__item[data-highlighted] .course-search__enter {
  visibility: visible;
}
@media (max-width: 640px) {
  .course-search__trigger {
    justify-content: center;
    width: 40px;
    min-height: 40px;
    padding: 0;
  }
  .course-search__trigger-text,
  .course-search__key {
    display: none;
  }
  .course-search__dialog {
    top: max(12px, env(safe-area-inset-top));
  }
}
</style>
